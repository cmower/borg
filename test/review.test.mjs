import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {localDay,validDay,periodRange,shiftPeriod,completionDates,makeReview,chartMonths} from '../lib/review.mjs';
import {newDocument,section,validateDocument} from '../lib/model.mjs';
import {Store} from '../lib/store.mjs';
import {importOrg} from '../lib/org.mjs';
import {CodeRunner} from '../lib/code-runner.mjs';

test('calendar ranges handle leap years, year-crossing weeks, month navigation and DST',()=>{
  assert.deepEqual(periodRange('week','2027-01-01'),{start:'2026-12-28',end:'2027-01-03'});
  assert.deepEqual(periodRange('month','2024-02-20'),{start:'2024-02-01',end:'2024-02-29'});
  assert.deepEqual(periodRange('year','2026-12-07'),{start:'2026-01-01',end:'2026-12-31'});
  assert.equal(shiftPeriod('month','2026-03-31',-1),'2026-02-01');
  const report=makeReview([],{start:'2026-03-28',end:'2026-03-30'});assert.deepEqual(report.days.map(d=>d.date),['2026-03-28','2026-03-29','2026-03-30']);
  assert.equal(validDay('2026-02-29'),false);assert.equal(validDay('2024-02-29'),true);
  assert.throws(()=>makeReview([],{start:'2026-03-02',end:'2026-03-01'}),/valid date range/);
  assert.throws(()=>makeReview([],{start:'2000-01-01',end:'2026-01-01'}),/ten years/);
});

test('review counts inclusive days, zeroes, unknowns, filters, ties and monthly print chunks',()=>{
  const item=(id,completedOn,extra={})=>({id,title:'Task '+id,status:'DONE',completedOn,file:'a.borg',fileTitle:'Project',priority:'A',tags:['work'],...extra});
  const tasks=[item('1','2026-12-01'),item('2','2026-12-03'),item('3','2026-12-04'),item('4',''),item('5','2026-12-02',{status:'TODO'}),item('6','2026-12-02',{file:'b.borg',tags:['home'],priority:'B'})];
  let report=makeReview(tasks,{start:'2026-12-01',end:'2026-12-03',document:'a.borg',tags:['work'],priority:'A'});
  assert.equal(report.total,2);assert.equal(report.unknown.length,1);assert.equal(report.active,2);assert.equal(report.average,2/3);assert.equal(report.best.length,2);assert.deepEqual(report.days.map(d=>d.count),[1,0,1]);
  report=makeReview(tasks,{start:'2026-12-01',end:'2026-12-03',query:'task 6'});assert.equal(report.total,1);assert.equal(report.unknown.length,0);
  const year=makeReview([],{...periodRange('year','2024-01-01')});assert.equal(year.days.length,366);assert.equal(chartMonths(year.days).length,12);assert.equal(chartMonths(year.days)[1].days.length,29);
});

test('completion dates survive edits, clear on reopening, and never invent dates for legacy imports',()=>{
  const before=newDocument('Notes');before.sections=[section('Work',{status:'TODO'}),section('Legacy',{status:'DONE'})];
  let doc=structuredClone(before);doc.sections[0].status='DONE';completionDates(doc,before,'2026-12-07');assert.equal(doc.sections[0].completedOn,'2026-12-07');assert.equal(doc.sections[1].completedOn,undefined);
  let next=structuredClone(doc);next.sections[0].title='Renamed';completionDates(next,doc,'2026-12-08');assert.equal(next.sections[0].completedOn,'2026-12-07');
  next.sections[0].status='TODO';completionDates(next,doc);assert.equal(next.sections[0].completedOn,undefined);
  const again=structuredClone(next);again.sections[0].status='DONE';completionDates(again,next,'2026-12-09');assert.equal(again.sections[0].completedOn,'2026-12-09');
  const corrected=structuredClone(again);corrected.sections[0].completedOn='2026-11-30';completionDates(corrected,again);assert.equal(corrected.sections[0].completedOn,'2026-11-30');
  corrected.sections[0].completedOn='';completionDates(corrected,again);assert.equal(corrected.sections[0].completedOn,'');
  completionDates(before,null);assert.equal(before.sections[1].completedOn,undefined);
  corrected.sections[0].completedOn='2026-02-30';assert.throws(()=>validateDocument(corrected),/completion date/);
});

test('tag and priority summaries use filtered tasks, deduplicate tags and include missing metadata',()=>{
  const task=(id,tags,priority='')=>({id,title:id,file:'a.borg',fileTitle:'Notes',status:'DONE',completedOn:'2026-12-07',tags,priority});
  const tasks=[task('one',['work','code','work'],'A'),task('two',['work'],'B'),task('three',[])];
  let result=makeReview(tasks,{start:'2026-12-07',end:'2026-12-07'});
  assert.deepEqual(result.tagCounts,[{label:'work',count:2},{label:'code',count:1}]);assert.equal(result.untagged,1);assert.deepEqual(result.priorityCounts.map(p=>p.count),[1,1,0,1]);assert.equal(result.priorityCounts.reduce((n,p)=>n+p.count,0),result.total);
  result=makeReview(tasks,{start:'2026-12-07',end:'2026-12-07',tags:['code']});assert.equal(result.total,1);assert.deepEqual(result.tagCounts,[{label:'code',count:1},{label:'work',count:1}]);assert.deepEqual(result.priorityCounts.map(p=>p.count),[1,0,0,0]);
});

test('store records direct and batch completion once, preserves dates through reload and conflicts',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-review-test-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const store=new Store(root);await store.init();const doc=newDocument('Review');doc.sections=[section('One',{status:'TODO'}),section('Two',{status:'TODO'}),section('Legacy',{status:'DONE'})];
  let saved=await store.save('review.borg',doc,null);doc.sections[0].status='DONE';saved=await store.save('review.borg',doc,saved.revision);
  assert.equal(doc.sections[0].completedOn,localDay());
  await store.batchTasks([{id:'review.borg',revision:saved.revision,sectionIds:[doc.sections[1].id]}],'DONE');
  const read=await store.read('review.borg');assert.equal(read.document.sections[1].completedOn,localDay());assert.equal(read.document.sections[2].completedOn,undefined);
  const listed=(await store.list()).documents.find(d=>d.id==='review.borg');assert.equal(listed.tasks[0].completedOn,localDay());
  const changed=structuredClone(read.document);changed.sections[0].completedOn='2026-11-29';const update=await store.save('review.borg',changed,read.revision);
  await assert.rejects(()=>store.save('review.borg',read.document,read.revision),{status:409});assert.equal((await store.read('review.borg')).document.sections[0].completedOn,'2026-11-29');
  await store.batchTasks([{id:'review.borg',revision:update.revision,sectionIds:[doc.sections[0].id]}],'TODO');assert.equal((await store.read('review.borg')).document.sections[0].completedOn,undefined);
});

test('Org CLOSED dates mark headings completed and remove converted planning text',()=>{
  const {document}=importOrg('* DONE Shipped\nCLOSED: [2026-11-30 Mon 14:30] DEADLINE: <2026-12-01 Tue>\n* TODO Open\nCLOSED: [2026-11-29 Sun]\n* DONE Undated\n* DONE Bad date\nCLOSED: [2026-02-30 Mon]');
  validateDocument(document);assert.equal(document.sections[0].completedOn,'2026-11-30');assert.equal(document.sections[0].deadline,'2026-12-01');assert.doesNotMatch(JSON.stringify(document.sections[0].body),/CLOSED/);assert.equal(document.sections[1].status,'DONE');assert.equal(document.sections[1].completedOn,'2026-11-29');assert.equal(document.sections[2].completedOn,undefined);assert.equal(document.sections[3].completedOn,undefined);assert.match(JSON.stringify(document.sections[3].body),/CLOSED/);
});

test('successful and failed runs display their actual exit codes',async t=>{
  const runner=new CodeRunner();t.after(()=>runner.close());
  for(const code of [0,7]){const job=await runner.start({language:'javascript',action:'run',code:`console.log('review'); process.exit(${code})`});await runner.get(job.id).promise;const result=runner.view(runner.get(job.id));assert.equal(result.exitCode,code);assert.equal(result.message,`Exited with code ${code}.`);}
});
