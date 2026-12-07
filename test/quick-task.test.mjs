import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {Store} from '../lib/store.mjs';
import {captureTask} from '../lib/quick-task.mjs';
import {newDocument} from '../lib/model.mjs';
import {createServer} from '../server.mjs';

async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-quick-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}
const task = (title='Call Alex',extra={}) => ({captureId:randomUUID(),title,...extra});

test('unassigned captures share one Quick inbox, preserving notes and retrying without duplicates',async t=>{
  const store=await fixture(t);
  await store.save('quick.borg',newDocument('Existing personal notes'),null);
  const input=task('  Call Alex  ',{notes:'About the project\nTomorrow',priority:'A',tags:['work'],deadline:'2026-12-09',repeat:{every:1,unit:'week',from:'schedule'}});
  const first=await captureTask(store,input);
  assert.equal(first.document.title,'Quick');assert.equal(first.document.quickInbox,true);assert.equal(first.document.sections.length,1);
  assert.equal(first.document.sections[0].title,'Call Alex');assert.equal(first.document.sections[0].status,'TODO');assert.equal(first.document.sections[0].body.content.length,2);
  assert.equal(first.document.sections[0].priority,'A');assert.deepEqual(first.document.sections[0].tags,['work']);assert.equal(first.document.sections[0].repeat.unit,'week');
  const retry=await captureTask(store,input);assert.equal(retry.revision,first.revision);
  await Promise.all(Array.from({length:4},(_,i)=>captureTask(store,task('Task '+i))));
  assert.equal((await store.read(first.id)).document.sections.length,5);
  const list=await store.list();assert.equal(list.documents.filter(d=>d.quickInbox).length,1);assert.equal(list.documents.find(d=>d.id===first.id).tasks.length,5);
  assert.equal((await store.read('quick.borg')).document.title,'Existing personal notes');
});

test('assigned captures append to the latest document, retain existing edits, and invalidate stale saves',async t=>{
  const store=await fixture(t),before=await store.read('welcome.borg');
  before.document.title='Edited document';await store.save(before.id,before.document,before.revision);
  const captured=await captureTask(store,task('In my document',{documentId:before.id,scheduled:'2026-12-10'}));
  assert.equal(captured.id,before.id);assert.equal(captured.document.title,'Edited document');assert.equal(captured.document.sections.length,before.document.sections.length+1);assert.equal(captured.document.sections.at(-1).scheduled,'2026-12-10');
  assert.equal((await store.list()).documents.some(d=>d.quickInbox),false);
  await assert.rejects(()=>store.save(before.id,before.document,before.revision),e=>e.status===409);
});

test('Quick inbox survives rename and creates a fresh inbox after trashing without changing trashed notes',async t=>{
  const store=await fixture(t),first=await captureTask(store,task());
  first.document.title='My inbox';await store.save(first.id,first.document,first.revision);
  const next=await captureTask(store,task('Second'));assert.equal(next.id,first.id);assert.equal(next.document.title,'My inbox');
  const deleted=await store.trash(next.id,next.revision);
  const replacement=await captureTask(store,task('Third'));assert.notEqual(replacement.id,first.id);assert.equal(replacement.document.sections.length,1);
  const restored=await store.restore(deleted.trashId);assert.equal(restored.document.sections.length,2);
});

test('malformed captures and missing destinations leave the library unchanged',async t=>{
  const store=await fixture(t),before=await store.list();
  for(const extra of [{title:' '},{captureId:'bad'},{deadline:'2026-02-31'},{priority:'urgent'},{tags:'work'},{notes:4},{repeat:{every:0,unit:'day',from:'schedule'}},{documentId:'../escape.borg'},{documentId:'missing.borg'}]) await assert.rejects(()=>captureTask(store,task('Task',extra)));
  assert.deepEqual(await store.list(),before);
});

test('Quick capture HTTP API requires the local token and persists idempotent TODOs',async t=>{
  const store=await fixture(t),server=await createServer({root:store.root});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
  const base='http://127.0.0.1:'+server.address().port,input=task(),body=JSON.stringify(input);
  assert.equal((await fetch(base+'/api/tasks/quick',{method:'POST',body})).status,403);
  const config=await(await fetch(base+'/api/config')).json(),headers={'Content-Type':'application/json','X-Borg-Token':config.token};
  const response=await fetch(base+'/api/tasks/quick',{method:'POST',headers,body});assert.equal(response.status,201);const created=await response.json();
  assert.equal(created.sectionId,input.captureId);
  const retry=await(await fetch(base+'/api/tasks/quick',{method:'POST',headers,body})).json();assert.equal(retry.revision,created.revision);
  assert.equal((await store.read(created.id)).document.sections.length,1);
});
