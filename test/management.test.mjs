import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Store } from '../lib/store.mjs';
import { newDocument,section } from '../lib/model.mjs';
import { figureOffsets } from '../lib/figures.mjs';
import { taskTone,groupTasks } from '../lib/agenda.mjs';
import { createServer } from '../server.mjs';
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-management-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}
test('Trash removes tasks, survives restart, and restores the exact document',async t=>{
  const store=await fixture(t),before=await store.read('welcome.borg');
  await assert.rejects(()=>store.trash(before.id,'stale'),{status:409});
  const entry=await store.trash(before.id,before.revision);assert.equal((await store.list()).documents.length,0);
  const restarted=new Store(store.root);await restarted.init();assert.equal((await restarted.list()).documents.length,0);assert.equal((await restarted.listTrash()).entries[0].trashId,entry.trashId);
  await assert.rejects(()=>store.save(before.id,before.document,before.revision),{status:409});
  const restored=await restarted.restore(entry.trashId);assert.equal(restored.id,before.id);assert.equal(restored.revision,before.revision);assert.deepEqual(restored.document,before.document);assert.equal((await store.listTrash()).entries.length,0);
});
test('restore does not overwrite an occupied filename and retains image references',async t=>{
  const store=await fixture(t);const doc=newDocument('With picture');const src='/assets-local/'+'a'.repeat(64)+'.png';doc.sections[0].body.content=[{type:'image',attrs:{src,caption:'My picture',align:'center',width:250}}];
  const saved=await store.save('picture.borg',doc,null),entry=await store.trash(saved.id,saved.revision);await store.save('picture.borg',newDocument('Replacement'),null);
  const restored=await store.restore(entry.trashId);assert.notEqual(restored.id,'picture.borg');assert.equal((await store.read('picture.borg')).document.title,'Replacement');assert.deepEqual(restored.document,doc);
});
test('restores a nested document whose old parent folder no longer exists',async t=>{
  const store=await fixture(t);await fs.mkdir(path.join(store.root,'nested'));const saved=await store.save('nested/note.borg',newDocument(),null);const entry=await store.trash(saved.id,saved.revision);await fs.rmdir(path.join(store.root,'nested'));const restored=await store.restore(entry.trashId);assert.match(restored.id,/^restored-/);assert.equal((await store.read(restored.id)).document.title,'Untitled');
});
test('Trash IDs and metadata cannot escape the library',async t=>{
  const store=await fixture(t);await assert.rejects(()=>store.restore('../outside'),{status:400});const before=await store.read('welcome.borg'),entry=await store.trash(before.id,before.revision);const metadata=path.join(store.root,'.trash',entry.trashId,'metadata.json');await fs.writeFile(metadata,JSON.stringify({originalId:'../outside.borg'}));await assert.rejects(()=>store.restore(entry.trashId),{status:400});assert.equal((await store.listTrash()).entries.length,1);
});
test('batch completion saves all selected tasks per file and reports conflicts separately',async t=>{
  const store=await fixture(t),a=newDocument('A'),b=newDocument('B');a.sections[0].status='TODO';a.sections[0].children=[section('Child',{status:'NEXT'})];b.sections[0].status='TODO';const aa=await store.save('a.borg',a,null),bb=await store.save('b.borg',b,null);
  const result=await store.batchTasks([{...aa,sectionIds:[a.sections[0].id,a.sections[0].children[0].id]},{...bb,revision:'stale',sectionIds:[b.sections[0].id]}],'DONE');assert.equal(result.updated.length,2);assert.equal(result.errors.length,1);assert.equal((await store.read('a.borg')).document.sections[0].children[0].status,'DONE');assert.equal((await store.read('b.borg')).document.sections[0].status,'TODO');
  const after=await store.read('a.borg');await store.batchTasks([{id:after.id,revision:after.revision,sectionIds:[a.sections[0].id]}],'TODO');assert.equal((await store.read('a.borg')).document.sections[0].status,'TODO');
});
test('batch rejects deleted/non-task selections without changing sibling tasks',async t=>{
  const store=await fixture(t),before=await store.read('welcome.borg');const ids=[before.document.sections[1].id,'missing'];const result=await store.batchTasks([{id:before.id,revision:before.revision,sectionIds:ids}],'DONE');assert.equal(result.updated.length,0);assert.equal((await store.read(before.id)).revision,before.revision);await assert.rejects(()=>store.batchTasks([], 'DONE'),{status:400});
});
test('figure numbers include folded sections and follow nested document order',()=>{
  const image=caption=>({type:'image',attrs:{caption}});const a=section('A',{collapsed:true,body:{type:'doc',content:[image('First'),image('')]} }),b=section('B',{body:{type:'doc',content:[image('Second'),image('Third')]}}),child=section('Child',{body:{type:'doc',content:[image('Nested')]}});a.children=[child];
  assert.deepEqual(figureOffsets([a,b]),{[a.id]:0,[child.id]:1,[b.id]:2});assert.deepEqual(figureOffsets([b,a]),{[b.id]:0,[a.id]:2,[child.id]:3});
});
test('agenda distinguishes missed deadlines, today, upcoming, and missed schedules',()=>{
  const today='2026-12-07',soon='2026-12-13';const overdue={status:'TODO',deadline:'2026-12-06',scheduled:'2026-12-09'},dueToday={status:'TODO',deadline:today,scheduled:'2026-12-01'},future={status:'TODO',deadline:'2026-12-09',scheduled:''},missedSchedule={status:'TODO',deadline:'',scheduled:'2026-12-02'},undated={status:'TODO',deadline:'',scheduled:''};
  assert.equal(taskTone(overdue,today,soon),'overdue');assert.equal(taskTone(dueToday,today,soon),'today');assert.equal(taskTone(future,today,soon),'soon');assert.equal(taskTone({...overdue,status:'DONE'},today,soon),'');
  assert.deepEqual(groupTasks([undated,future,missedSchedule,dueToday,overdue],today).map(([name])=>name),['Missed deadlines','Today','Scheduled earlier','2026-12-09','No date']);
});
test('HTTP endpoints support authenticated batch updates and recoverable deletion',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-actions-http-'));const server=await createServer({root});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true});});const base='http://127.0.0.1:'+server.address().port;
  const config=await(await fetch(base+'/api/config')).json(),headers={'Content-Type':'application/json','X-Borg-Token':config.token};let doc=await(await fetch(base+'/api/document/welcome.borg')).json();
  assert.equal((await fetch(base+'/api/document/welcome.borg',{method:'DELETE',body:'{}'})).status,403);
  const batch=await(await fetch(base+'/api/tasks/batch',{method:'POST',headers,body:JSON.stringify({groups:[{id:doc.id,revision:doc.revision,sectionIds:[doc.document.sections[1].id]}],status:'DONE'})})).json();assert.equal(batch.updated.length,1);
  doc=await(await fetch(base+'/api/document/welcome.borg')).json();const entry=await(await fetch(base+'/api/document/welcome.borg',{method:'DELETE',headers,body:JSON.stringify({revision:doc.revision})})).json();assert.ok(entry.trashId);assert.equal((await(await fetch(base+'/api/trash')).json()).entries.length,1);
  assert.equal((await fetch(base+'/api/trash/'+entry.trashId,{method:'POST',headers})).status,200);assert.equal((await fetch(base+'/api/document/welcome.borg')).status,200);
});

import {documentHref,linkedDocument,websiteHref} from '../lib/links.mjs';
test('links accept ordinary websites and stable document IDs, rejecting unsafe schemes',()=>{assert.equal(websiteHref('google.com'),'https://google.com/');assert.equal(websiteHref('https://example.com/a?q=1'),'https://example.com/a?q=1');assert.equal(linkedDocument(documentHref('folder/my file.borg')),'folder/my file.borg');assert.throws(()=>websiteHref('javascript:alert(1)'));assert.throws(()=>websiteHref('file:///etc/passwd'));assert.equal(linkedDocument('https://example.com'),null);});
