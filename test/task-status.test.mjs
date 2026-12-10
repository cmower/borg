import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {newDocument,section,validateDocument} from '../lib/model.mjs';
import {Store} from '../lib/store.mjs';
import {completionDates,makeReview,localDay} from '../lib/review.mjs';
import {importOrg} from '../lib/org.mjs';
import {inAgendaScope,taskTone,groupTasks,sortCompletedTasks,agendaTimeline,agendaDateTarget,agendaDateLabel} from '../lib/agenda.mjs';

const today='2026-12-10',repeat={every:1,unit:'week',from:'schedule'};
const task=(title,extra={})=>({...section(title,{status:'TODO'}),file:'test.borg',fileTitle:'Test',...extra});
test('legacy task states migrate on read without rewriting files; batch cancellation persists its own date',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-status-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const store=new Store(root);await store.init();const doc=newDocument('Legacy');doc.sections=[section('First',{status:'NEXT'}),section('Second',{status:'WAITING'})];
  const filename=path.join(root,'legacy.borg'),raw=JSON.stringify(doc);await fs.writeFile(filename,raw);
  const read=await store.read('legacy.borg');assert.deepEqual(read.document.sections.map(s=>s.status),['TODO','TODO']);assert.equal(await fs.readFile(filename,'utf8'),raw);
  const result=await store.batchTasks([{id:read.id,revision:read.revision,sectionIds:doc.sections.map(s=>s.id)}],'CANCELLED');
  assert.equal(result.errors.length,0);assert.equal(result.updated.length,2);
  const listed=(await store.list()).documents.find(d=>d.id===read.id);
  assert.ok(listed.tasks.every(t=>t.status==='CANCELLED'&&t.cancelledOn===localDay()&&!t.completedOn));
  const saved=await store.read(read.id);await store.batchTasks([{id:read.id,revision:saved.revision,sectionIds:doc.sections.map(s=>s.id)}],'TODO');
  assert.ok((await store.read(read.id)).document.sections.every(t=>!t.cancelledOn&&!t.completedOn));
});
test('cancelling, reopening, editing dates and completing keep distinct closure dates',()=>{
  const before=newDocument('Transitions');before.sections=[section('Task',{status:'DONE',completedOn:'2026-12-09'})];
  const cancelled=structuredClone(before);cancelled.sections[0].status='CANCELLED';completionDates(cancelled,before,today);
  assert.equal(cancelled.sections[0].cancelledOn,today);assert.equal(cancelled.sections[0].completedOn,undefined);
  const edited=structuredClone(cancelled);edited.sections[0].cancelledOn='2026-12-08';completionDates(edited,cancelled,today);assert.equal(edited.sections[0].cancelledOn,'2026-12-08');
  const done=structuredClone(edited);done.sections[0].status='DONE';completionDates(done,edited,today);assert.equal(done.sections[0].completedOn,today);assert.equal(done.sections[0].cancelledOn,undefined);
  const imported=newDocument('Unknown');imported.sections=[section('Cancelled',{status:'CANCELLED'})];completionDates(imported,null,today);assert.equal(imported.sections[0].cancelledOn,undefined);
  imported.sections[0].cancelledOn='2026-02-30';assert.throws(()=>validateDocument(imported),/cancellation date/);
});
test('cancelling a repeating task leaves dates and completion history intact and does not reopen it',()=>{
  const before=newDocument('Repeats');before.sections=[section('Weekly',{status:'TODO',deadline:'2026-12-14',repeat,completions:[{id:'history',title:'Weekly',completedOn:'2026-12-07',deadline:'2026-12-07',scheduled:'',tags:['work'],priority:'A',repeat}]})];
  const after=structuredClone(before);after.sections[0].status='CANCELLED';completionDates(after,before,today);validateDocument(after);
  const s=after.sections[0];assert.equal(s.status,'CANCELLED');assert.equal(s.deadline,'2026-12-14');assert.equal(s.cancelledOn,today);assert.deepEqual(s.completions,before.sections[0].completions);
  const review=makeReview([{...s,file:'test.borg',fileTitle:'Test'}],{start:'2026-12-01',end:'2026-12-31'});
  assert.equal(review.total,1);assert.equal(review.cancelledTotal,1);assert.equal(review.completed[0].completedOn,'2026-12-07');assert.equal(review.cancelled[0].repeated,true);
});
test('review excludes cancellations from productivity totals, supports filters and retains unknown dates',()=>{
  const tasks=[task('Finished',{status:'DONE',completedOn:today,tags:['work'],priority:'A'}),task('Cancelled',{status:'CANCELLED',cancelledOn:today,tags:['home'],priority:'B'}),task('Unknown',{status:'CANCELLED'}),task('Outside',{status:'CANCELLED',cancelledOn:'2026-11-01'})];
  const range={start:today,end:'2026-12-11'},r=makeReview(tasks,range);
  assert.equal(r.total,1);assert.equal(r.cancelledTotal,1);assert.equal(r.average,.5);assert.equal(r.days[0].count,1);assert.equal(r.unknown.length,1);
  assert.deepEqual(r.tagCounts,[{label:'work',count:1}]);assert.deepEqual(r.cancelledBreakdowns.tagCounts,[{label:'home',count:1}]);
  const filtered=makeReview(tasks,{...range,tags:['home'],priority:'B'});assert.equal(filtered.total,0);assert.equal(filtered.cancelledTotal,1);
});
test('Org cancelled spellings and CLOSED metadata are preserved as cancellation, and old open states become TODO',()=>{
  const {document}=importOrg('* CANCELLED Dropped\nCLOSED: [2026-12-09 Wed] DEADLINE: <2026-12-14 Mon>\n* CANCELED Other\n* NEXT Next\n* WAITING Waiting');
  validateDocument(document);assert.deepEqual(document.sections.map(t=>t.status),['CANCELLED','CANCELLED','TODO','TODO']);assert.equal(document.sections[0].cancelledOn,'2026-12-09');assert.equal(document.sections[0].completedOn,undefined);assert.doesNotMatch(JSON.stringify(document.sections[0].body),/CLOSED|DEADLINE/);
});
test('closed agenda includes cancellations, sorts across outcomes, and never treats them as overdue',()=>{
  const cancelled=task('Cancelled',{status:'CANCELLED',cancelledOn:today,deadline:'2025-01-01'}),done=task('Done',{status:'DONE',completedOn:'2026-12-09'});
  for(const scope of ['week','fortnight','month','all','unscheduled','today'])assert.equal(inAgendaScope(cancelled,scope,today),false);
  assert.equal(inAgendaScope(cancelled,'done',today),true);assert.equal(taskTone(cancelled,today,'2026-12-16'),'');
  const sorted=sortCompletedTasks([done,cancelled]);assert.equal(sorted[0],cancelled);assert.deepEqual(groupTasks(sorted,today).map(([label,list])=>[label,list.length]),[['Closed',2]]);
});
test('compact agenda timeline displays the gap to the next deadline, weekends and unique counts',()=>{
  const r=agendaTimeline([task('Monday',{deadline:'2026-12-14',scheduled:'2026-12-14'}),task('Closed',{status:'CANCELLED',deadline:today})],'week',today);
  assert.equal(r.days.length,7);assert.equal(r.nextDeadline,'2026-12-14');assert.equal(r.daysUntilNext,4);assert.equal(r.days[0].today,true);assert.equal(r.days[0].tasks,0);
  assert.deepEqual(r.days.filter(d=>d.weekend).map(d=>d.date),['2026-12-12','2026-12-13']);assert.equal(r.days[4].tasks,1);assert.equal(r.days[4].due,1);assert.equal(r.days[4].scheduled,1);
  assert.match(agendaDateLabel('2026-12-14',today),/In 4 days/);assert.match(agendaDateLabel('2026-12-11',today),/Tomorrow/);
});
test('timeline stays bounded for all tasks, month/leap/year boundaries, and omits undated and closed views',()=>{
  assert.equal(agendaTimeline([],'month','2024-02-20').days.length,29);
  assert.equal(agendaTimeline([],'fortnight','2026-12-25').end,'2027-01-07');
  const r=agendaTimeline([task('Later',{deadline:'2035-01-01'})],'all',today);assert.equal(r.days.length,31);assert.equal(r.later,1);
  assert.equal(agendaTimeline([],'done',today),null);assert.equal(agendaTimeline([],'unscheduled',today),null);
});

test('timeline date navigation reaches the date group or a task grouped under a different date',()=>{
  const monday=task('Monday',{deadline:'2026-12-14'}),scheduled=task('Scheduled earlier',{deadline:'2026-12-14',scheduled:today});
  assert.deepEqual(agendaDateTarget([monday,scheduled],'2026-12-14',today),{date:'2026-12-14'});
  assert.deepEqual(agendaDateTarget([scheduled],'2026-12-14',today),{file:scheduled.file,id:scheduled.id});
  assert.deepEqual(agendaDateTarget([scheduled],today,today),{date:today});
  const overdue=task('Overdue',{deadline:'2026-12-09'});
  assert.deepEqual(agendaDateTarget([overdue],'2026-12-09',today),{file:overdue.file,id:overdue.id});
  assert.equal(agendaDateTarget([monday],'2026-12-12',today),null);
  assert.equal(agendaDateTarget([{...monday,status:'CANCELLED'}],'2026-12-14',today),null);
});
