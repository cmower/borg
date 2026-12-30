import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument, section, validateDocument} from '../lib/model.mjs';
import {documentHref} from '../lib/links.mjs';
import {importOrg} from '../lib/org.mjs';
import {exportOrg, orgFilename} from '../lib/org-export.mjs';

const paragraph = (...content) => ({type:'paragraph',content});
const link = (text,href) => ({type:'text',text,marks:[{type:'link',attrs:{href}}]});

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
