import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {section,newDocument,validateDocument} from '../lib/model.mjs';
import {completionDates,makeReview,localDay} from '../lib/review.mjs';
import {nextRepeatDate,repeatTransition,reviewOccurrences} from '../lib/recurrence.mjs';
import {Store} from '../lib/store.mjs';
import {exportArchive,importArchive} from '../lib/archive.mjs';
import {importOrg} from '../lib/org.mjs';
const repeat=(unit='week',from='schedule',every=1)=>({unit,from,every});
const task=extra=>section('Water plants',{status:'TODO',deadline:'2026-12-07',scheduled:'2026-12-05',priority:'B',tags:['home'],repeat:repeat(),...extra});

test('Org repeaters map to their matching calendar behavior and unsupported rules remain visible',()=>{
  const {document,warnings}=importOrg('* TODO Weekly\nDEADLINE: <2026-12-07 Mon +1w>\n* TODO Monthly\nSCHEDULED: <2026-12-07 Mon ++2m>\n* TODO After\nDEADLINE: <2026-12-07 Mon .+1d>\n* TODO Hourly\nDEADLINE: <2026-12-07 Mon +1h>\n* TODO Conflict\nDEADLINE: <2026-12-07 Mon +1w> SCHEDULED: <2026-12-07 Mon +1m>');
  validateDocument(document);assert.deepEqual(document.sections[0].repeat,repeat('week','step'));assert.deepEqual(document.sections[1].repeat,repeat('month','schedule',2));assert.deepEqual(document.sections[2].repeat,repeat('day','completion'));assert.equal(document.sections[3].repeat,undefined);assert.equal(document.sections[4].repeat,undefined);assert.match(warnings.join(' '),/unsupported repeat/);assert.match(JSON.stringify(document.sections[3].body),/\+1h/);
});

test('repeat calendar keeps month-end and leap-day anchors without DST drift',()=>{
  assert.equal(nextRepeatDate('2026-01-31',repeat('month'),'2026-01-31'),'2026-02-28');
  assert.equal(nextRepeatDate('2026-02-28',repeat('month'),'2026-02-28','2026-01-31'),'2026-03-31');
  assert.equal(nextRepeatDate('2024-02-29',repeat('year'),'2024-02-29'),'2025-02-28');
  assert.equal(nextRepeatDate('2027-02-28',repeat('year'),'2027-02-28','2024-02-29'),'2028-02-29');
  assert.equal(nextRepeatDate('2026-03-28',repeat('day'),'2026-03-28'),'2026-03-29');
  assert.equal(nextRepeatDate('2026-12-31',repeat('day'),'2026-12-31'),'2027-01-01');
  assert.throws(()=>nextRepeatDate('9999-12-31',repeat('day'),'9999-12-31'),/beyond/);
});

test('fixed schedule skips missed occurrences, step catches up one at a time, completion counts from today',()=>{
  assert.equal(nextRepeatDate('2026-12-01',repeat('week'),'2026-12-20'),'2026-12-22');
  assert.equal(nextRepeatDate('2026-12-01',repeat('week','step'),'2026-12-20'),'2026-12-08');
  assert.equal(nextRepeatDate('2026-12-01',repeat('week','completion'),'2026-12-20'),'2026-12-27');
  assert.equal(nextRepeatDate('2026-12-01',repeat('week','schedule',2),'2026-12-20'),'2026-12-29');
  assert.equal(nextRepeatDate('2026-12-20',repeat('week'),'2026-12-01'),'2026-12-27');
});

test('completing a repeat snapshots metadata, reopens TODO and advances both dates',()=>{
  const before=task(),after=structuredClone(before);after.status='DONE';
  repeatTransition(after,before,'2026-12-07','2026-12-07T12:34:56.000Z');
  assert.equal(after.status,'TODO');assert.equal(after.deadline,'2026-12-14');assert.equal(after.scheduled,'2026-12-12');assert.equal(after.completedOn,undefined);
  assert.equal(after.completions.length,1);const e=after.completions[0];assert.equal(e.completedOn,'2026-12-07');assert.equal(e.completedAt,'2026-12-07T12:34:56.000Z');assert.equal(e.deadline,'2026-12-07');assert.equal(e.priority,'B');assert.deepEqual(e.tags,['home']);
  const already=structuredClone(after);repeatTransition(after,before,'2026-12-07');assert.deepEqual(after,already);
  after.status='DONE';repeatTransition(after,already,'2026-12-07');assert.equal(after.completions.length,2);assert.notEqual(after.completions[0].id,after.completions[1].id);
});

test('schedule edits reset anchors; body edits and server saves preserve month-end anchors',()=>{
  const doc=newDocument('Monthly');doc.sections=[task({deadline:'2026-01-31',scheduled:'',repeat:repeat('month')})];
  let next=structuredClone(doc);next.sections[0].status='DONE';completionDates(next,doc,'2026-01-31');
  completionDates(next,doc,'2026-01-31');assert.equal(next.sections[0].repeat.anchors.deadline,'2026-01-31');
  const again=structuredClone(next);again.sections[0].status='DONE';completionDates(again,next,'2026-02-28');assert.equal(again.sections[0].deadline,'2026-03-31');
  const edit=structuredClone(again);edit.sections[0].deadline='2026-04-15';completionDates(edit,again,'2026-03-01');assert.equal(edit.sections[0].repeat.anchors.deadline,'2026-04-15');
  const done=structuredClone(edit);done.sections[0].status='DONE';completionDates(done,edit,'2026-04-15');assert.equal(done.sections[0].deadline,'2026-05-15');
});

test('undated repeats gain a scheduled date and imported DONE tasks do not invent history',()=>{
  const doc=newDocument('Undated');doc.sections=[task({deadline:'',scheduled:'',repeat:repeat('day')})];
  const done=structuredClone(doc);done.sections[0].status='DONE';completionDates(done,doc,'2026-12-07');assert.equal(done.sections[0].scheduled,'2026-12-08');assert.equal(done.sections[0].deadline,'');
  const imported=structuredClone(doc);imported.sections[0].status='DONE';completionDates(imported,null,'2026-12-07');assert.equal(imported.sections[0].status,'DONE');assert.equal(imported.sections[0].completions,undefined);assert.equal(imported.sections[0].completedOn,undefined);
});

test('review counts logged occurrences, keeps historical tags and priority, and marks repeated rows',()=>{
  const before=task(),after=structuredClone(before);after.status='DONE';repeatTransition(after,before,'2026-12-07');
  const later=structuredClone(after);later.status='DONE';later.title='Renamed';later.tags=['work'];later.priority='A';repeatTransition(later,after,'2026-12-08');
  later.repeat=null;later.status='';
  const tasks=[{...later,file:'a.borg',fileTitle:'Daily'}];
  let review=makeReview(tasks,{start:'2026-12-07',end:'2026-12-08'});assert.equal(review.total,2);assert.deepEqual(review.days.map(d=>d.count),[1,1]);assert.ok(review.completed.every(t=>t.repeated));assert.equal(new Set(review.completed.map(t=>t.completionId)).size,2);
  review=makeReview(tasks,{start:'2026-12-07',end:'2026-12-08',tags:['home'],priority:'B'});assert.equal(review.total,1);assert.equal(review.completed[0].title,'Water plants');
  assert.equal(makeReview(tasks,{start:'2026-12-07',end:'2026-12-08',type:'once'}).total,0);
  assert.equal(reviewOccurrences(tasks).length,2);
});

test('invalid repeat settings and malformed histories are rejected',()=>{
  const doc=newDocument('Validation');doc.sections=[task()];
  for(const patch of [{every:0},{every:1.5},{unit:'hour'},{from:'bad'},{anchors:{deadline:'2026-02-30'}}]){const bad=structuredClone(doc);Object.assign(bad.sections[0].repeat,patch);assert.throws(()=>validateDocument(bad),/repeat/);}
  const done=structuredClone(doc);done.sections[0].status='DONE';completionDates(done,doc);validateDocument(done);
  done.sections[0].completions.push(structuredClone(done.sections[0].completions[0]));assert.throws(()=>validateDocument(done),/completion history/);
});

test('batch, API-style saves, optimistic conflicts and archive roundtrips preserve one log per occurrence',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-recurring-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const store=new Store(path.join(root,'source'));await store.init();const doc=newDocument('Routine');doc.sections=[task(),section('One-off',{status:'TODO'})];
  let saved=await store.save('routine.borg',doc,null);
  const batch=[{id:'routine.borg',revision:saved.revision,sectionIds:doc.sections.map(s=>s.id)}];
  assert.equal((await store.batchTasks(batch,'DONE')).updated.length,2);
  const read=await store.read('routine.borg');assert.equal(read.document.sections[0].status,'TODO');assert.equal(read.document.sections[0].completions.length,1);assert.equal(read.document.sections[1].status,'DONE');
  assert.equal((await store.batchTasks(batch,'DONE')).errors.length,1);
  const client=structuredClone(read.document);client.sections[0].status='DONE';completionDates(client,read.document);saved=await store.save('routine.borg',client,read.revision);
  assert.equal((await store.read('routine.borg')).document.sections[0].completions.length,2);
  await store.save('routine.borg',client,saved.revision);assert.equal((await store.read('routine.borg')).document.sections[0].completions.length,2);
  const items=(await store.list()).documents.find(d=>d.id==='routine.borg').tasks.map(s=>({...s,file:'routine.borg',fileTitle:'Routine'}));assert.equal(makeReview(items,{start:localDay(),end:localDay()}).total,3);
  const target=new Store(path.join(root,'copy'));await target.init();await importArchive(target,await exportArchive(store));const copy=await target.read('routine.borg');assert.deepEqual(copy.document.sections[0].completions,client.sections[0].completions);
});
