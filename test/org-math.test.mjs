import test from 'node:test';
import assert from 'node:assert/strict';
import {importOrg, orgInline} from '../lib/org.mjs';
import {orgBody} from '../lib/org-body.mjs';
import {exportOrg} from '../lib/org-export.mjs';
import {orgInlineMathMatches, readDisplayMath} from '../lib/org-math.mjs';
import {validateDocument} from '../lib/model.mjs';

test('standalone display delimiters accept single and multiline LaTeX with the correct numbering', () => {
  for (const [open,close,numbered] of [
    ['\\[','\\]',false], ['$$','$$',false],
    ['\\begin{equation}','\\end{equation}',true],
    ['\\begin{equation*}','\\end{equation*}',false]
  ]) {
    for (const latex of ['E=mc^2','x + y\n+ z','\\begin{aligned}\na &= b\\\\[3pt]\nc &= d\n\\end{aligned}','']) {
      const lines = ['Before', ...('  '+open+' '+latex+' '+close+'  ').split('\n'), 'After'];
      const value = {open,close,latex,numbered,end:lines.length-1};
      assert.deepEqual(readDisplayMath(lines,1),value);
      assert.deepEqual(readDisplayMath(lines.map(text=>({text})),1),value);
      const blocks=importOrg(lines.join('\n')).document.body.content;
      assert.deepEqual(blocks.map(node=>node.type),['paragraph','equation','paragraph']);
      assert.deepEqual(blocks[1].attrs,{latex,numbered,caption:''});
    }
  }
});

test('math parsing stops at malformed delimiters and protects source units', () => {
  for (const source of ['\\[x$$','$$x\\]','\\[x\\] then text','a $$x$$','$$one$$ $$two$$',
    '\\[x\\]\\[y\\]', '\\\\[x\\]', '\\[a\\\\]', '\\[\n\\[\nx\n\\]', '\\begin{equation}a\\end{equation*}']) {
    assert.equal(readDisplayMath(source.split('\n'),0),null,source);
  }
  for (const kind of ['drawer','comment','directive','block']) {
    assert.equal(readDisplayMath([{text:'$$'},{kind,text:'Hidden'},{text:'$$'}],0),null);
  }
  for (const source of ['\\[\na + b', '$$\n'+'x'.repeat(20001)+'\n$$']) {
    const {document,warnings}=importOrg(source+'\n* Next');
    assert.ok(warnings.length);
    assert.equal(document.body.content[0].type,'paragraph');
    assert.equal(document.sections[0].title,'Next');
    validateDocument(document);
  }
});

test('inline math recognises delimiters without reading links, currency or code as LaTeX', () => {
  const text = 'Pay $5 or $10. ~$z$~ =\\(v\\)= [[https://example.org/$p$][$q$]] ' +
    '\\$r$ \\\\(z\\) $x + y + z$ and \\( x = y = z \\) then $\\text{cost: \\$5}$.';
  const matches = orgInlineMathMatches(text);
  const expected = ['x + y + z',' x = y = z ','\\text{cost: \\$5}'];
  assert.deepEqual(matches.map(m=>m.data.latex),expected);
  for (const m of matches) assert.equal(text.slice(m.index,m.index+m.text.length),m.text);
  const inline = orgInline(text);
  assert.deepEqual(inline.filter(n=>n.type==='inlineEquation').map(n=>n.attrs.latex),expected);
  assert.equal(inline.find(n=>n.marks?.[0].type==='link').text,'$q$');
  assert.deepEqual(inline.filter(n=>n.marks?.[0].type==='code').map(n=>n.text),['$z$','\\(v\\)']);
  const source = 'A $formula\nacross lines$ and $$display$$ in prose.\n\n#+BEGIN_SRC text\n$y$ \\(x\\)\n#+END_SRC';
  const {document} = importOrg(source);
  assert.doesNotMatch(JSON.stringify(document),/inlineEquation/);
});

test('Org conversion preserves equation names, numbering, captions and inline references', () => {
  const source = [
    '#+TITLE: Research',
    'A <<borg-ref-a>>\\( a^2 \\) and $b$.',
    '#+NAME: borg-ref-energy', '#+CAPTION: Energy', '\\begin{equation}', 'E=mc^2', '\\end{equation}',
    '* Details', '$$x+y$$', '\\[', 'a+b', '\\]'
  ].join('\n');
  const doc = validateDocument(importOrg(source).document);
  const inline = doc.body.content[0].content[1];
  assert.deepEqual(inline,{type:'inlineEquation',attrs:{latex:' a^2 ',referenceId:'a'}});
  const output = exportOrg(doc);
  assert.ok(output.includes('<<borg-ref-a>>\\( a^2 \\)'));
  assert.ok(output.includes('#+NAME: borg-ref-energy\n#+CAPTION: Energy\n\\begin{equation}\nE=mc^2\n\\end{equation}'));
  assert.ok(output.includes('\\[\nx+y\n\\]'));
  const copy = importOrg(output);
  assert.deepEqual(copy.warnings,[]);
  assert.deepEqual(copy.document.body,doc.body);
  assert.deepEqual(copy.document.sections[0].body,doc.sections[0].body);
  assert.equal(orgBody(inline,{inlineMath:n=>'$'+n.attrs.latex.trim()+'$'}),'$a^2$');
  assert.equal(orgBody(inline,{inlineMath:()=>undefined}),'\\( a^2 \\)');
});
