import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { importOrg, orgImagePaths } from '../lib/org.mjs';
import { validateDocument } from '../lib/model.mjs';
const parse=source=>importOrg(source,{makeId:randomUUID});
test('imports nested Org headings, tasks, priorities, tags and dates',()=>{
  const {document}=parse('#+TITLE: Work\n* TODO [#A] Finish project :work:urgent:\nSCHEDULED: <2026-12-07 Mon> DEADLINE: <2026-12-09 Wed>\nNotes\n** DONE Subtask\nComplete.\n* Next project');
  validateDocument(document);assert.equal(document.title,'Work');assert.equal(document.sections.length,2);
  const s=document.sections[0];assert.equal(s.status,'TODO');assert.equal(s.priority,'A');assert.deepEqual(s.tags,['work','urgent']);assert.equal(s.deadline,'2026-12-09');assert.equal(s.scheduled,'2026-12-07');assert.equal(s.children[0].status,'DONE');
});
test('converts formatting, links, nested lists, checkbox text and source blocks',()=>{
  const {document}=parse('* Notes\nThis is *bold* and /italic/ with [[https://example.com][a link]].\n\n- [ ] first\n  - nested\n- [X] second\n\n#+BEGIN_SRC python\n* this is source, not a heading\nprint(1)\n#+END_SRC');
  validateDocument(document);const content=document.sections[0].body.content;
  assert.equal(document.sections.length,1);assert.ok(content[0].content.some(n=>n.marks?.[0]?.type==='bold'));assert.ok(content[0].content.some(n=>n.marks?.[0]?.type==='link'));
  assert.equal(content[1].type,'taskList');assert.equal(content[1].content[0].content[1].type,'bulletList');assert.equal(content[2].type,'codeBlock');assert.match(content[2].content[0].text,/not a heading/);
});
test('preserves drawers and recurrence while converting tables',()=>{
  const {document,warnings}=parse('* TODO Repeat\nDEADLINE: <2026-12-09 Wed +1w>\n:PROPERTIES:\n:ID: abc\n:END:\n| A | B |\n| 1 | 2 |');
  assert.equal(document.sections[0].deadline,'2026-12-09');assert.deepEqual(document.sections[0].repeat,{every:1,unit:'week',from:'step'});assert.doesNotMatch(JSON.stringify(document),/\+1w/);assert.match(JSON.stringify(document),/:ID: abc/);assert.ok(warnings.length>=1);assert.ok(document.sections[0].body.content.some(n=>n.type==='table'));validateDocument(document);
});
test('imports supplied images and reports missing ones',()=>{
  const source='* Pictures\n[[file:images/one.png]]\n[[two.jpg]]';const src='/assets-local/'+'a'.repeat(64)+'.png';
  assert.deepEqual(orgImagePaths(source),['images/one.png','two.jpg']);
  const {document,warnings}=importOrg(source,{images:{'images/one.png':src},makeId:randomUUID});validateDocument(document);assert.equal(document.sections[0].body.content[0].attrs.src,src);assert.match(warnings.join(' '),/images were not supplied/);
});
test('imports custom task workflows and heading-free files',()=>{
  const {document}=parse('#+TODO: IDEA(i) ACTIVE(a) | FINISHED(f)\n* FINISHED Item');assert.equal(document.sections[0].status,'DONE');
  const plain=parse('Just plain notes.').document;
  validateDocument(plain);
  assert.deepEqual(plain.sections,[]);
  assert.equal(plain.body.content[0].content[0].text,'Just plain notes.');
});
test('Org introductions are optional and never inherit heading metadata',()=>{
  for(const source of ['','#+TITLE: Empty\n\n','#+TITLE: Work\n\n* First section']) {
    assert.equal(parse(source).document.body,undefined);
  }
  const {document}=parse('#+TITLE:\n\nDEADLINE: <2026-12-09 Wed>\n\n#+BEGIN_SRC text\n* example\n#+END_SRC\n\n* First section');
  validateDocument(document);
  assert.equal(document.title,'Imported');
  assert.equal(document.body.content[0].content[0].text,'DEADLINE: <2026-12-09 Wed>');
  assert.equal(document.body.content[1].type,'codeBlock');
  assert.equal(document.body.content[1].content[0].text,'* example');
  assert.deepEqual(document.sections.map(s=>s.title),['First section']);
  assert.equal(document.sections[0].deadline,'');
});
test('empty, unicode, skipped levels, invalid dates and CRLF remain valid',()=>{
  for(const text of ['', '#+TITLE: Ελληνικά\r\n*** TODO 测试\r\nDEADLINE: <2026-02-31 Tue>\r\n***** Nested'])validateDocument(parse(text).document);
});

test('supplied image references do not report an unsupported file link',()=>{const result=importOrg('* Images\n[[file:one.png]]',{images:{'one.png':'/assets-local/'+'a'.repeat(64)+'.png'},makeId:randomUUID});assert.deepEqual(result.warnings,[]);validateDocument(result.document);});
