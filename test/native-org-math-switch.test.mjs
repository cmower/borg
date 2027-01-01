import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNativeOrg,patchNativeOrg} from '../lib/native-org.mjs';
import {validateDocument} from '../lib/model.mjs';
import {documentHref, linkedTarget} from '../lib/links.mjs';

const options = {id:'math.org'};
const parse = text => validateDocument(parseNativeOrg(text,options).document);
const para = (...content) => ({type:'paragraph',content});
const inline = ({attrs:{referenceId,latex}}) => ({type:'inlineEquation',attrs:{latex,referenceId}});
const display = ({attrs:{referenceId,latex}}) => ({type:'equation',attrs:{latex,referenceId,numbered:false,caption:''}});
const link = target => ({type:'text',text:'formula',marks:[{type:'link',attrs:{href:documentHref(options.id,'',target)}}]});
function patch(source, edit) {
  const before = parse(source), after = structuredClone(before);
  edit(after);
  return patchNativeOrg(source,before,validateDocument(after),options);
}

test('named displays stay link targets as inline maths, including forward links and cross-file references', () => {
  const heading = '[[borg-ref-energy][E]]\n* Theory\n';
  const raw = heading + '#+NAME: borg-ref-energy\n\\begin{equation}E=mc^2\\end{equation}';
  const switched = patch(raw,doc => {
    const body = doc.sections[0].body;
    body.content = [para(inline(body.content[0]))];
  });
  assert.equal(switched,heading + '<<borg-ref-energy>>\\(E=mc^2\\)');
  const doc = parse(switched);
  const target = linkedTarget(doc.body.content[0].content[0].marks[0].attrs.href);
  assert.deepEqual(target,{id:options.id,sectionId:doc.sections[0].id,targetId:'energy'});
  assert.equal(doc.sections[0].body.content[0].content[0].attrs.referenceId,'energy');
  assert.equal(patch(switched,next => { next.body.content[0].content[0].text = 'Energy'; }),
    switched.replace('[E]','[Energy]'));
  const titled = patch(switched,next => {
    const body = next.sections[0].body;
    body.content = [display(body.content[0].content[0])];
  });
  assert.equal(titled,heading + '#+NAME: borg-ref-energy\n\\[\nE=mc^2\n\\]');
  const ref = parse('[[file:other.org::borg-ref-energy][E]]');
  assert.deepEqual(linkedTarget(ref.body.content[0].content[0].marks[0].attrs.href),
    {id:'other.org',sectionId:'',targetId:'energy'});
});

test('unnamed displays and inline maths stay clean unless a reference is added', () => {
  const raw = '\\[a\\]';
  const switched = patch(raw,doc => { doc.body.content = [para(inline(doc.body.content[0]))]; });
  assert.equal(switched,'\\(a\\)');
  assert.equal(patch(switched,doc => { doc.body.content = [display(doc.body.content[0].content[0])]; }), '\\[\na\n\\]');
  const source = 'See =code= $a$ next.\n* Links';
  const ref = parse(source).body.content[0].content.find(node => node.type === 'inlineEquation').attrs.referenceId;
  const linked = patch(source,doc => { doc.sections[0].body.content = [para(link(ref))]; });
  assert.equal(linked,source.replace('$a$', '<<borg-ref-' + ref + '>>$a$') + '\n[[borg-ref-' + ref + '][formula]]');
  assert.equal(patch(linked,doc => { doc.body.content[0].content.at(-1).text = ' again.'; }),linked.replace(' next.', ' again.'));
});

test('switching a formula in the middle splits and rejoins the original Org paragraph without rewriting other syntax', () => {
  for (const anchor of ['','<<borg-ref-formula>>']) {
    const first = 'See [[file:./notes.org][notes]] and $z$ where ';
    const last = ' and =verbatim=, with \\(b\\).';
    const tail = '\r\n# keep\r\n\r\nAnother line\r\n';
    const source = first + anchor + '\\(a\\)' + last + tail;
    const switched = patch(source,doc => {
      const content = doc.body.content[0].content;
      const at = content.findIndex(node => node.attrs?.latex === 'a');
      doc.body.content.splice(0,1,para(...content.slice(0,at)), display(content[at]), para(...content.slice(at+1)));
    });
    const name = anchor ? '#+NAME: borg-ref-formula\r\n' : '';
    assert.equal(switched,first + '\r\n' + name + '\\[\r\na\r\n\\]\r\n' + last + tail);
    assert.equal(patch(switched,doc => {
      const [left, math, right] = doc.body.content;
      doc.body.content.splice(0,3,para(...left.content,inline(math),...right.content));
    }),source);
  }
});

test('inline conversion cannot erase native display declarations', () => {
  for (const header of ['#+NAME: project-id','#+CAPTION: My formula','#+ATTR_LATEX: :width 100']) {
    const raw = header + '\n\\[x\\]';
    const attrs = parse(raw).body.content[0].attrs;
    assert.ok(attrs.orgBlockOnly || attrs.caption);
    assert.throws(() => patch(raw,doc => { doc.body.content = [para(inline(doc.body.content[0]))]; }), /source view/);
  }
});

test('splitting beside a literal asterisk must not invent an Org heading', () => {
  const raw = '*\\(x\\)\n* Existing';
  const switched = patch(raw,doc => {
    const [literal, maths] = doc.body.content[0].content;
    doc.body.content = [para(literal),display(maths)];
  });
  assert.equal(switched,',*\n\\[\nx\n\\]\n* Existing');
});

test('the trailing cursor paragraph never accumulates when switching back or editing an inline formula', () => {
  const source = '#+TITLE: Math\n\nBefore\n#+NAME: borg-ref-last\n\\[x\\]\n\n* First';
  let before = parse(source), text = source;
  for (const latex of ['x','x + y','x']) {
    const after = structuredClone(before);
    after.body.content = [before.body.content[0],para({type:'inlineEquation',attrs:{latex,referenceId:'last'}}),
      {type:'paragraph',attrs:{textAlign:'left'}}];
    text = patchNativeOrg(text,before,after,options);
    assert.equal(text,source.replace('#+NAME: borg-ref-last\n\\[x\\]','<<borg-ref-last>>\\(' + latex + '\\)'));
    before = after;
  }
  const final = structuredClone(before);
  final.body.content[1] = display(final.body.content[1].content[0]);
  assert.equal(patchNativeOrg(text,before,final,options),source.replace('\\[x\\]','\\[\nx\n\\]'));
});
