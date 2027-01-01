import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNativeOrg, patchNativeOrg} from '../lib/native-org.mjs';
import {validateDocument} from '../lib/model.mjs';
import {documentHref, linkedTarget} from '../lib/links.mjs';

const options = {id:'notes/math.org'};
const parse = source => validateDocument(parseNativeOrg(source,options).document);
const empty = {type:'paragraph', attrs:{textAlign:'left'}};
const eq = (latex, numbered = true, referenceId = 'energy') =>
  ({type:'equation',attrs:{latex, numbered, caption:'', referenceId}});
const para = (text, href) => ({type:'paragraph', content:[{
  type:'text', text, ...(href ? {marks:[{type:'link',attrs:{href}}]} : {})
}]});
function patch(source, edit) {
  const before = parse(source), after = structuredClone(before);
  edit(after);
  return patchNativeOrg(source,before,validateDocument(after),options);
}

test('native display math keeps its exact delimiters, syntax and source whitespace', () => {
  for (const [open,close,numbered] of [
    ['\\[','\\]',false], ['$$','$$',false],
    ['\\begin{equation}','\\end{equation}',true],
    ['\\begin{equation*}','\\end{equation*}',false]
  ]) {
    for (const expression of [open + '  x  ' + close, open + '\r\n  x\n  ' + close]) {
      const source = '\ufeff#+TITLE: Equations\r\n\r\n  #+name:   borg-ref-energy   \n  #+caption:   Find x   \r\n' +
        '  #+ATTR_LATEX: :width 100\r\n  ' + expression + '  \r\n\r\n* Next\n';
      const equation = parse(source).body.content[0];
      assert.deepEqual(equation, {type:'equation',attrs:{latex:'x',numbered,referenceId:'energy',caption:'Find x'}});
      assert.equal(patch(source,() => {}),source);
      assert.equal(patch(source,doc => {
        const attrs = doc.body.content[0].attrs;
        attrs.latex = 'y';
        attrs.caption = 'Find y';
        doc.body.content.push(empty);
      }),source.replaceAll(' x',' y'));
    }
  }
});

test('new numbered and unnumbered displays save through successive edits without accumulating blank lines', () => {
  let text = '* Equations\r\n', saved = parse(text);
  for (const value of ['', 'x', 'x^2', '\\begin{aligned}\nx&=1\\\\\ny&=2\n\\end{aligned}']) {
    const next = structuredClone(saved);
    next.sections[0].body.content = [eq(value),eq(value,false,'other'),empty];
    text = patchNativeOrg(text,saved,next,options);
    const latex = value.replaceAll('\n','\r\n');
    assert.equal(text,'* Equations\r\n#+NAME: borg-ref-energy\r\n\\begin{equation}\r\n' + latex +
      '\r\n\\end{equation}\r\n\\[\r\n' + latex + '\r\n\\]\r\n');
    const parsed = parse(text).sections[0].body.content;
    assert.deepEqual(parsed.map(n => [n.attrs.latex,n.attrs.numbered]), [[value,true],[value,false]]);
    saved = next;
  }
});

test('numbering can be toggled without losing the name, caption or inline notation', () => {
  const source = '* Math\n#+NAME: eq:mine\n#+CAPTION: Energy\n$$ E=mc^2 $$\n';
  const toggle = doc => { const attrs = doc.sections[0].body.content[0].attrs; attrs.numbered = !attrs.numbered; };
  const numbered = patch(source,toggle);
  assert.equal(numbered, source.replace('$$ E=mc^2 $$','\\begin{equation} E=mc^2 \\end{equation}'));
  assert.equal(patch(numbered,toggle),source.replace('$$ E=mc^2 $$','\\[ E=mc^2 \\]'));
  assert.match(patch('* Math\n\\[x\\]',toggle), /#\+NAME: borg-ref-[\w-]+\n\\begin\{equation\}x\\end\{equation\}/);
});

test('adding links to new or existing equations names only those without a name', () => {
  const source = '* Links\n* Existing\n\\[x\\]\n* Named\n#+NAME: eq:custom\n$$y$$';
  const result = patch(source,doc => {
    const [links,existing,named] = doc.sections;
    const href = s => documentHref(options.id,s.id,s.body.content[0].attrs.referenceId);
    links.body.content = [para('x',href(existing)), para('y',href(named)),
      para('z',documentHref(options.id,links.id,'energy')),eq('z'),empty];
  });
  const [links,existing,named] = parse(result).sections;
  const ref = existing.body.content[0].attrs.referenceId;
  assert.equal(result,'* Links\n[[borg-ref-' + ref + '][x]]\n[[eq:custom][y]]\n[[borg-ref-energy][z]]\n' +
    '#+NAME: borg-ref-energy\n\\begin{equation}\nz\n\\end{equation}\n* Existing\n#+NAME: borg-ref-' + ref +
    '\n\\[x\\]\n* Named\n#+NAME: eq:custom\n$$y$$');
  for (const [index,section] of [existing,named,links].entries()) {
    const link = linkedTarget(links.body.content[index].content[0].marks[0].attrs.href);
    assert.equal(link.sectionId, section.id);
    assert.equal(link.targetId, section.body.content.find(n => n.type === 'equation').attrs.referenceId);
  }
  assert.equal(patch(result,doc => { doc.sections[0].body.content[1].content[0].text = 'new'; }),
    result.replace('[y]]','[new]]'));
});

test('Borg display names in cross-file links resolve without opening the other document', () => {
  const source = '* Link\n';
  const result = patch(source,doc => {
    doc.sections[0].body.content = [para('Equation',documentHref('other.org','location','id42'))];
  });
  assert.equal(result,source + '[[file:../other.org::borg-ref-id42][Equation]]\n');
  assert.deepEqual(linkedTarget(parse(result).sections[0].body.content[0].content[0].marks[0].attrs.href),
    {id:'other.org',sectionId:'',targetId:'id42'});
});

test('a partial command cannot escape the last delimiter while typing into a compact equation', () => {
  const first = patch('\\[x\\]',doc => { doc.body.content[0].attrs.latex = 'x\\'; });
  assert.equal(parse(first).body.content[0].attrs.latex, 'x\\');
  const next = patch(first,doc => { doc.body.content[0].attrs.latex += 'pi'; });
  assert.equal(parse(next).body.content[0].attrs.latex, 'x\\pi');
});

test('a source name resembling an executable link is never emitted as an equation reference', () => {
  const source = '#+NAME: shell:example\n$$x$$';
  assert.equal(patch(source,() => {}),source);
  assert.throws(() => patch(source,doc => {
    doc.body.content.push(para('target',documentHref(options.id,'',doc.body.content[0].attrs.referenceId)));
  }), /source view/);
});

test('moving or inserting text beside an edited display keeps its affiliated directives together', () => {
  const first = '#+NAME: my-name\n#+ATTR_LATEX: :options x\n\\[a\\]';
  const second = '#+NAME: borg-ref-xy\n$$b$$';
  const source = first + '\n' + second;
  const result = patch(source,doc => {
    const [a,b] = doc.body.content;
    a.attrs.latex = 'a+1';
    doc.body.content = [b,para('text'),a,empty];
  });
  assert.equal(result,second + '\ntext\n' + first.replace('[a','[a+1'));
  assert.throws(() => patch(source,doc => { doc.body.content.shift(); }), /associated declarations/);
  assert.equal(patch(source,doc => { doc.body.content.pop(); }),first);
});

test('unfinished, oversize and literal displays preserve their source and edits cannot introduce Org metadata', () => {
  const source = '#+BEGIN_EXAMPLE\n\\[x\\]\n#+END_EXAMPLE\n\\[\nunfinished\n* Section\n$$' + 'x'.repeat(20001) + '$$';
  assert.ok(!parse(source).body.content.some(n => n.type === 'equation'));
  assert.equal(parse(source).sections[0].body.content[0].type,'codeBlock');
  assert.equal(patch(source, doc => { doc.title = 'Math'; }), '#+TITLE: Math\n' + source);
  for (const latex of ['x\n* Hidden', 'x\n#+BEGIN_SRC js', 'x\n:PROPERTIES:', 'x\n# Local Variables:',
    'x\n\\end{equation}\nsecond block', 'x\n-*- mode: org -*-']) {
    assert.throws(() => patch('* Heading',doc => { doc.sections[0].body.content = [eq(latex)]; }), /source view/);
  }
});
