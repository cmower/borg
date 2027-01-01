import test from 'node:test';
import assert from 'node:assert/strict';
import {orgBody, guardLocalVariables} from '../lib/org-body.mjs';
import {importOrg} from '../lib/org.mjs';

const doc = (...content) => ({type:'doc', content});
const text = (text, ...marks) => ({type:'text', text, marks:marks.map(type => typeof type === 'string' ? {type} : type)});
const para = (...content) => ({type:'paragraph', content});
const link = href => ({type:'link', attrs:{href}});
const read = source => importOrg('* Notes\n' + source).document.sections[0].body;

test('body headings stay inside sections and rich text uses Org syntax', () => {
  const body = doc({type:'heading', content:[text('Details')]},
    para(text('bold ', 'bold'), text('italic ', 'italic'), text('underline ', 'underline'),
      text('old ', 'strike'), text('code', 'code'), {type:'hardBreak'}, text('plain ', 'highlight', 'textStyle'),
      text('site', link('https://example.com')), text(' and '), text('local', link('doc')), text(' '), text('blocked', link('bad'))),
    {type:'horizontalRule'}, para());
  const result = orgBody(body, {link:href => ({doc:'#notes', bad:''})[href] ?? href});
  assert.equal(result, '*Details*\n\n*bold* /italic/ _underline_ +old+ ~code~\\\\\nplain [[https://example.com][site]] and [[#notes][local]] blocked\n\n-----');
  assert.equal(orgBody(doc(para())), '');
});

test('nested lists, checklist states, starting numbers and quotes survive import and export', () => {
  const source = '9. First\n   - [X] Done\n   - [-] Partly\n     - nested\n   - [ ] Next\n10. Last\n\n#+BEGIN_QUOTE\nA note\n\nAnother\n#+END_QUOTE';
  assert.equal(orgBody(read(source)), source);
});

test('renders referenced timestamps, formulas, tables and images with their captions', () => {
  const body = doc(
    {type:'dateHeading', attrs:{value:'2026-12-07', referenceId:'day'}},
    para({type:'timestamp', attrs:{value:'2026-12-07 04:20'}}, text(' '),
      {type:'inlineEquation', attrs:{latex:'x^2', referenceId:'power'}}),
    {type:'equation', attrs:{latex:'E = mc^2', caption:'Energy', referenceId:'eq'}},
    {type:'table', attrs:{caption:'Results'}, content:[
      {type:'tableRow', content:['Name','Value'].map(value => ({type:'tableHeader', content:[para(text(value))]}))},
      {type:'tableRow', content:[
        {type:'tableCell', content:[para(text('A|B'))]},
        {type:'tableCell', content:[para(text('1', 'bold')), para(text('2'))]},
      ]},
    ]},
    {type:'image', attrs:{src:'/assets-local/plot.png', caption:'Plot', referenceId:'plot'}});
  const result = orgBody(body, {anchor:node => node.attrs.referenceId, image:src => src.replace('/assets-local/', 'assets/')});
  assert.equal(result, [
    '<<day>>[2026-12-07 Mon]',
    '[2026-12-07 Mon 04:20] <<power>>\\(x^2\\)',
    '#+NAME: eq\n#+CAPTION: Energy\n\\begin{equation}\nE = mc^2\n\\end{equation}',
    '#+CAPTION: Results\n| Name | Value |\n|---+---|\n| A\\vert{}B | *1* 2 |',
    '#+NAME: plot\n#+CAPTION: Plot\n[[file:assets/plot.png]]',
  ].join('\n\n'));
});

test('escapes code delimiters and keeps machine-specific attributes out of notes', () => {
  const body = doc(
    {type:'codeBlock', attrs:{language:'python', pythonInterpreter:'/private/path'}, content:[text('print(1)\r\n* Heading\n  #+end_src\n,#+END_SRC')]},
    {type:'codeBlock', attrs:{language:'sh :results output\n* Fake'}, content:[text('#+END_EXAMPLE')]});
  assert.equal(orgBody(body), '#+BEGIN_SRC python\nprint(1)\n,* Heading\n  ,#+end_src\n,,#+END_SRC\n#+END_SRC\n\n#+BEGIN_EXAMPLE\n,#+END_EXAMPLE\n#+END_EXAMPLE');
});

test('merged cells retain column positions and math operators remain literal', () => {
  const cell = (value, attrs) => ({type:'tableCell', attrs, content:[para(text(value))]});
  const row = (...content) => ({type:'tableRow', content});
  const table = {type:'table', content:[
    row(cell('A', {rowspan:2}), cell('B', {colspan:2})),
    row(cell('C'), cell('D')),
  ]};
  const equation = {type:'equation', attrs:{latex:'x\n+ y\n- z',numbered:false}};
  assert.equal(orgBody(doc(table, equation)), '| A | B |  |\n|  | C | D |\n\n\\[\nx\n+ y\n- z\n\\]');
});

test('pasted prose cannot create sections, directives, drawers, planning or file variables', () => {
  const body = doc(para(text('** Fake\r#+TITLE: injected\n :PROPERTIES:\n :ID: fake\n :END:\nDEADLINE: <2026-12-07>\nLocal '),
    text('Variables:\neval: something\nEnd:\n-*- mode: something -*-')),
    {type:'blockquote', content:[para(text('  #+end_quote\n* Fake'))]},
    {type:'image', attrs:{caption:'Caption\n* Fake', alt:'Missing'}});
  const source = orgBody(body);
  assert.doesNotMatch(source, /^\s*(?:\*+ |#\+TITLE:|:\w+:|DEADLINE:)|local\s+variables:|-\*-/im);
  assert.equal(source.match(/^\s*#\+END_QUOTE/gim).length, 1);
  assert.match(source, /Caption \* Fake\n\[Image: Missing\]/);
  const {document, anchors} = importOrg('* Original\n' + source);
  assert.equal(document.sections.length, 1);
  assert.equal(document.sections[0].deadline, '');
  assert.deepEqual(anchors, {});
  assert.doesNotMatch(guardLocalVariables('LoCAL\tvariables : -*-*-'), /local\s+variables\s*:|-\*-/i);
});

test('colour changes cannot turn pasted text into live Org links or macros', () => {
  const result = orgBody(doc(para(text('['), text('[file:note.org]] {{', 'highlight'), text('{macro}}} src_python{1}'))));
  assert.doesNotMatch(result, /\[\[|\{\{\{|src_python/);
  assert.equal(result.replaceAll('\u200b', ''), '[[file:note.org]] {{{macro}}} src_python{1}');
});
