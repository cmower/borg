import test from 'node:test';
import assert from 'node:assert/strict';
import {inAgendaScope,sortCompletedTasks} from '../lib/agenda.mjs';

test('Done sorting uses completion dates instead of deadlines, with unknown dates last in both directions',()=>{
  const tasks=[{id:'old',title:'Zulu',completedOn:'2025-12-31',deadline:'2027-01-01'}, {id:'unknown',title:'Alpha'}, {id:'new',title:'Bravo',completedOn:'2026-01-01',deadline:'2025-01-01'}];
  const before=structuredClone(tasks),ids=mode=>sortCompletedTasks(tasks,mode).map(t=>t.id);
  assert.deepEqual(ids(),['new','old','unknown']);
  assert.deepEqual(ids('completed-oldest'),['old','new','unknown']);
  assert.deepEqual(ids('title'),['unknown','new','old']);
  assert.deepEqual(tasks,before);
});
test('Done tasks can sort by priority, deadline or document, with absent values last and stable ties',()=>{
  const tasks=[{id:'c',title:'Same',priority:'C',deadline:'2026-01-02',fileTitle:'Beta'}, {id:'a',title:'Same',priority:'A',deadline:'2026-02-02',fileTitle:'Alpha'}, {id:'none',title:'Same',priority:'',deadline:'',fileTitle:'Gamma'}, {id:'b',title:'Same',priority:'B',deadline:'2026-01-02',fileTitle:'Beta'}];
  assert.deepEqual(sortCompletedTasks(tasks,'priority').map(t=>t.id),['a','b','c','none']);
  assert.deepEqual(sortCompletedTasks(tasks,'deadline').map(t=>t.id),['b','c','a','none']);
  assert.deepEqual(sortCompletedTasks(tasks,'document').map(t=>t.id),['a','b','c','none']);
});
test('fortnight includes fourteen calendar days and overdue tasks across month and year boundaries',()=>{
  const task=deadline=>({status:'TODO',deadline});
  assert.equal(inAgendaScope(task('2026-11-01'),'fortnight','2026-12-25'),true);
  assert.equal(inAgendaScope(task('2027-01-07'),'fortnight','2026-12-25'),true);
  assert.equal(inAgendaScope(task('2027-01-08'),'fortnight','2026-12-25'),false);
  assert.equal(inAgendaScope({status:'WAITING',scheduled:'2027-01-07'},'fortnight','2026-12-25'),true);
  assert.equal(inAgendaScope(task(''),'fortnight','2026-12-25'),false);
  assert.equal(inAgendaScope({...task('2027-01-07'),status:'DONE'},'fortnight','2026-12-25'),false);
});
test('this month ends on the actual final day, including leap years, and retains overdue tasks',()=>{
  for(const [today,end,next] of [['2024-02-20','2024-02-29','2024-03-01'],['2025-02-20','2025-02-28','2025-03-01'],['2026-12-31','2026-12-31','2027-01-01']]){
    assert.equal(inAgendaScope({status:'TODO',deadline:end},'month',today),true);
    assert.equal(inAgendaScope({status:'TODO',deadline:next},'month',today),false);
    assert.equal(inAgendaScope({status:'TODO',deadline:'2023-01-01'},'month',today),true);
  }
  assert.equal(inAgendaScope({status:'TODO'},'month','2026-12-08'),false);
  assert.equal(inAgendaScope({status:'DONE',deadline:'2026-12-08'},'month','2026-12-08'),false);
});
