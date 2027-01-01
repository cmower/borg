import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument, section, validateDocument} from '../lib/model.mjs';
import {documentHref} from '../lib/links.mjs';
import {importOrg} from '../lib/org.mjs';
import {resolveOrgLinks} from '../lib/org-links.mjs';
import {exportOrg, orgFilename} from '../lib/org-export.mjs';

const paragraph = (...content) => ({type:'paragraph',content});
const link = (text,href) => ({type:'text',text,marks:[{type:'link',attrs:{href}}]});

test('Org introductions round-trip above real sections and in documents with no heading', () => {
  const intro = 'I can write *here*.\n\n- [ ] Check draft\n- [X] Review plan';
  for (const outline of ['', '\n\n* First section\nNotes\n** Second section']) {
    const doc = validateDocument(importOrg('#+TITLE: mytitle\n\n' + intro + outline).document);
    const result = exportOrg(doc);
    assert.ok(result.includes('\n\n' + intro + (outline ? '\n\n* First section\n' : '\n')));
    assert.doesNotMatch(result, /^\* Notes$/m);
    const copy = importOrg(result).document;
    assert.deepEqual(copy.body, doc.body);
    assert.equal(copy.sections.length, outline ? 1 : 0);
    if (outline) assert.equal(copy.sections[0].children[0].title, 'Second section');
  }
});

test('Org links resolve in introductions and back to a named block above the first heading', () => {
  const doc = newDocument('Report'), id = 'report.borg';
  const first = doc.sections[0];
  doc.body = {type:'doc',content:[
    paragraph(link('Notes', documentHref(id,first.id))),
    {type:'equation',attrs:{referenceId:'area',latex:'A=xy',caption:'Area'}}
  ]};
  first.body.content = [paragraph(link('Area',documentHref(id,'','area')))];
  const {document,anchors,warnings} = importOrg(exportOrg(validateDocument(doc),{id}));
  const name = 'report.org';
  resolveOrgLinks([{name,doc:document,anchors,result:{warnings}}],new Map([[name,id]]));
  assert.deepEqual(warnings,[]);
  assert.deepEqual(document.body.content[0],paragraph(link('Notes',documentHref(id,document.sections[0].id))));
  assert.deepEqual(document.sections[0].body,first.body);
});

test('Org exports escape pasted syntax and omit an empty document body', () => {
  const doc = newDocument('Title'), original = exportOrg(doc);
  doc.body = {type:'doc',content:[paragraph()]};
  assert.equal(exportOrg(doc), original);
  doc.body.content = [paragraph({type:'text',text:'* Extra\n#+INCLUDE: file\nLocal Variables: bad'})];
  const result = exportOrg(validateDocument(doc));
  assert.doesNotMatch(result,/^\* Extra|^#\+INCLUDE:|Local Variables:/m);
  assert.equal(importOrg(result).document.sections.length,1);
});

test('Org download preserves a folded outline, tags, priorities and dates without editing the original', () => {
  const source = [
    '#+TITLE: Project notes', '#+TODO: TODO | DONE CANCELLED',
    '* TODO [#A] Purchase :café:work:',
    'SCHEDULED: <2026-12-28 Mon ++2w> DEADLINE: <2026-12-31 Thu ++2w>',
    '- [X] Quote', '- [ ] Order',
    '** DONE Confirm', 'CLOSED: [2026-12-30 Wed]',
    '*** CANCELLED Reorder', 'CLOSED: [2026-12-29 Tue]'
  ].join('\n');
  const doc = validateDocument(importOrg(source).document);
  doc.sections[0].collapsed = true;
  const original = structuredClone(doc);
  const result = exportOrg(doc);
  assert.deepEqual(doc, original);
  for (const line of source.split('\n')) assert.ok(result.split('\n').includes(line), line);
  const {document, warnings} = importOrg(result);
  assert.deepEqual(warnings, []);
  assert.deepEqual(document.sections[0].repeat, {every:2,unit:'week',from:'schedule'});
  assert.equal(document.sections[0].children[0].children[0].cancelledOn,'2026-12-29');
  assert.deepEqual(document.sections[0].body, doc.sections[0].body);
  assert.equal(document.sections[0].children[0].completedOn,'2026-12-30');
});

test('repeat rules survive with or without a planning date and log entries are newest first', () => {
  const doc = newDocument('Work'), task = doc.sections[0];
  task.status = 'TODO';
  task.repeat = {every:1,unit:'month',from:'completion'};
  let result = exportOrg(doc);
  assert.match(result, /:BORG_REPEAT: \.\+1m/);
  assert.doesNotMatch(result, /DEADLINE:|SCHEDULED:/);
  assert.deepEqual(importOrg(result).document.sections[0].repeat,task.repeat);
  task.deadline = '2027-01-01';
  task.completions = ['2026-11-01','2026-12-01'].map((completedOn,i) => ({
    id:String(i), completedOn, repeat:task.repeat, title:task.title, priority:'', tags:[], scheduled:'', deadline:completedOn
  }));
  result = exportOrg(validateDocument(doc));
  assert.match(result, /DEADLINE: <2027-01-01 Fri \.\+1m>/);
  assert.match(result, /:LOGBOOK:\n- State "DONE".*2026-12-01 Tue\]\n- State "DONE".*2026-11-01 Sun\]\n:END:/);
  task.repeat.from='step';
  assert.match(exportOrg(doc),/DEADLINE: <2027-01-01 Fri \+1m>/);
});

test('Org links resolve within and between files with stable anchors and relative image paths', () => {
  const doc = newDocument('A'), id = 'folder/book.borg';
  const img = 'c'.repeat(64) + '.jpg';
  doc.sections.push(section('Other',{id:'end'}));
  doc.sections[0].body.content = [
    paragraph(link('Here',documentHref(id,'end')), link('There',documentHref('notes/Second file.borg','next')),
      link('Figure',documentHref(id,'end','chart')),link('Web','https://example.org/a?q=1')),
    {type:'image',attrs:{src:'/assets-local/'+img,referenceId:'chart',caption:'Plot'}}
  ];
  const result = exportOrg(validateDocument(doc),{id,library:true});
  assert.ok(result.includes('[[#borg-s-end][Here]]'));
  assert.ok(result.includes(':CUSTOM_ID: borg-s-end'));
  assert.ok(result.includes('[[file:../notes/Second file.org::#borg-s-next][There]]'));
  assert.ok(result.includes('[[https://example.org/a?q=1][Web]]'));
  assert.ok(result.includes('[[borg-ref-chart][Figure]]'));
  assert.ok(result.includes('#+NAME: borg-ref-chart\n#+CAPTION: Plot\n[[file:../assets/'+img+']]'));
  const single = exportOrg(doc,{id});
  assert.ok(single.includes('[[file:Second file.org::#borg-s-next][There]]'));
  assert.ok(single.includes('[[file:assets/'+img+']]'));
  assert.equal(orgFilename(id),'folder/book.org');
});

test('titles, tags, IDs and invalid links cannot inject extra headings or unsafe destinations', () => {
  const doc = newDocument('Work\n#+INCLUDE: file\n-*- test -*-');
  const task = doc.sections[0];
  task.id = 'one\n:END:\n* Extra';
  task.title = 'TODO list\n* Heading';
  task.tags = ['a b', 'a-b','a:b', 'work'];
  task.body.content = [paragraph(link('visible','elisp:bad'),link('safe',documentHref('../escape.borg')),
    {type:'text',text:'no attrs',marks:[{type:'link'}]})];
  const result = exportOrg(validateDocument(doc));
  assert.equal(result.match(/^\* /gm).length,1);
  assert.match(result, /:a_b:work:/);
  assert.match(result,/visiblesafeno attrs/);
  assert.doesNotMatch(result,/elisp:|escape\.org|^#\+INCLUDE:|-\*-/m);
  assert.equal(importOrg(result).document.sections[0].status,'');
  assert.equal(orgFilename('dir/../evil.borg'),'');
  const {document} = importOrg('* Note\n:PROPERTIES:\n:CUSTOM_ID: borg-s-note\n:OTHER: retain\n:END:');
  assert.ok(JSON.stringify(document).includes(':OTHER: retain'));
});
