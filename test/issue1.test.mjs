import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {zipSync,strToU8} from 'fflate';
import {importOrg} from '../lib/org.mjs';
import {Store} from '../lib/store.mjs';
import {newDocument,validateDocument} from '../lib/model.mjs';
import {importArchive,exportArchive} from '../lib/archive.mjs';
import {linkedTarget} from '../lib/links.mjs';
import {captureTask} from '../lib/quick-task.mjs';
import {moveSection} from '../lib/move-section.mjs';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {TaskList,TaskItem,Timestamp} from '../src/note-tools.mjs';
import {timestampNodes,timestampLabel} from '../lib/note-tools.mjs';
import {createServer} from '../server.mjs';
import {searchDocument} from '../lib/search.mjs';
const parse=text=>importOrg(text,{makeId:randomUUID});
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-issue1-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}

test('Org CLOSED and planning metadata become dates and DONE without leaving the planning text',()=>{
  const {document,warnings}=parse('* TODO Report\nCLOSED: [2026-02-04 Wed 16:32] DEADLINE: <2026-02-04 Wed>\nSCHEDULED: <2026-02-03 Tue 10:30>\nNotes [2026-01-02 Fri].\n\n#+BEGIN_SRC text\nCLOSED: [2026-01-01 Thu]\n#+END_SRC');
  validateDocument(document);const s=document.sections[0];assert.equal(s.status,'DONE');assert.equal(s.completedOn,'2026-02-04');assert.equal(s.deadline,'2026-02-04');assert.equal(s.scheduled,'2026-02-03');
  assert.equal(s.body.content[0].content[1].type,'timestamp');assert.equal(s.body.content[0].content[1].attrs.value,'2026-01-02');assert.match(s.body.content[1].content[0].text,/CLOSED:/);assert.doesNotMatch(JSON.stringify(s.body),/2026-02-04|SCHEDULED|DEADLINE/);assert.match(warnings.join(' '),/calendar dates/);
  const invalid=parse('* TODO Invalid\nDEADLINE: <2026-02-31 Tue>');assert.match(JSON.stringify(invalid.document),/DEADLINE:/);
});
test('Org checklists preserve nested, mixed, checked and partial items in the editor schema',()=>{
  const {document}=parse('* List\n- [ ] first\n  - [X] child\n- [-] partly\n- normal\n1. [X] numbered');validateDocument(document);
  const content=document.sections[0].body.content;assert.equal(content[0].type,'taskList');assert.equal(content[0].content[0].attrs.checked,false);assert.equal(content[0].content[0].content[1].content[0].attrs.checked,true);assert.equal(content[0].content[1].attrs.partial,true);assert.equal(content[1].type,'bulletList');assert.equal(content[2].type,'taskList');
  const schema=getSchema([StarterKit,TaskList,TaskItem,Timestamp]);schema.nodeFromJSON(document.sections[0].body).check();
  assert.deepEqual(timestampNodes('on [2026-01-02 Fri 09:12] then [2026-02-31 Tue]').map(n=>n.type),['text','timestamp','text']);assert.equal(timestampLabel('2026-01-02 09:12'),'Fri, 2 Jan 2026 · 09:12');
});
test('batch Org imports resolve relative file, heading, custom ID and global ID links after filename collisions',async t=>{
  const store=await fixture(t);await store.save('target.borg',newDocument('Existing'),null);
  const results=(await importArchive(store,zipSync({
    'notes/start.org':strToU8('* Notes\n[[file:../other/target.org][Document]] [[file:../other/target.org::*Destination][Heading]] [[file:../other/target.org::#custom][Custom]] [[id:global][ID]] [[file:missing.org][Missing]]'),
    'other/target.org':strToU8('* Destination\n:PROPERTIES:\n:CUSTOM_ID: custom\n:ID: global\n:END:\nText')
  }))).results;
  assert.ok(results.every(r=>r.ok));const first=results.find(r=>r.name.includes('start')),target=results.find(r=>r.name.includes('target'));assert.notEqual(target.id,'target.borg');
  const loaded=await store.read(first.id),dest=await store.read(target.id),nodes=loaded.document.sections[0].body.content[0].content,links=nodes.flatMap(n=>(n.marks||[]).map(m=>linkedTarget(m.attrs.href)));
  assert.equal(links.length,4);assert.ok(links.every(l=>l.id===target.id));assert.equal(links[0].sectionId,'');assert.ok(links.slice(1).every(l=>l.sectionId===dest.document.sections[0].id));assert.match(first.warnings.join(' '),/missing.org/);assert.match(JSON.stringify(nodes),/Missing \(file:missing.org\)/);
});
test('archives reject every editing path, survive ZIP export/import and can be restored',async t=>{
  const store=await fixture(t),doc=newDocument('Record');doc.sections[0].status='TODO';const saved=await store.save('record.borg',doc,null),archived=await store.setArchived(saved.id,true,saved.revision);
  assert.equal((await store.list()).documents.find(d=>d.id===saved.id).archived,true);
  const edited=structuredClone(archived.document);edited.title='Change';await assert.rejects(store.save(saved.id,edited,archived.revision),/read-only/);edited.archived=false;await assert.rejects(store.save(saved.id,edited,archived.revision),/read-only/);
  const batch=await store.batchTasks([{id:saved.id,revision:archived.revision,sectionIds:[doc.sections[0].id]}],'DONE');assert.equal(batch.updated.length,0);assert.match(batch.errors[0].message,/read-only/);
  await assert.rejects(captureTask(store,{captureId:randomUUID(),title:'Test',documentId:saved.id}),/read-only/);
  const destination=await store.read('welcome.borg');await assert.rejects(moveSection(store,{sourceId:saved.id,sourceRevision:archived.revision,destinationId:destination.id,destinationRevision:destination.revision,sectionId:doc.sections[0].id,targetId:'',position:'end'}),/read-only/);
  const other=await fixture(t);const imported=await importArchive(other,await exportArchive(store));const copy=imported.results.find(r=>r.name==='record.borg');assert.equal(copy.ok,true);assert.equal((await other.read(copy.id)).document.archived,true);
  const restored=await store.setArchived(saved.id,false,archived.revision);restored.document.title='Editable';await store.save(saved.id,restored.document,restored.revision);
});
test('Trash batch delete validates selection and reports partial failures without deleting unrelated notes',async t=>{
  const store=await fixture(t);const a=await store.save('a.borg',newDocument('A'),null),b=await store.save('b.borg',newDocument('B'),null);const ta=await store.trash(a.id,a.revision),tb=await store.trash(b.id,b.revision);
  await assert.rejects(store.purgeBatch([ta.trashId],false),/Invalid/);assert.equal((await store.listTrash()).entries.length,2);
  const result=await store.purgeBatch([ta.trashId,randomUUID()],true);assert.deepEqual(result.deleted,[ta.trashId]);assert.equal(result.errors.length,1);assert.deepEqual((await store.listTrash()).entries.map(e=>e.trashId),[tb.trashId]);assert.ok(await store.read('welcome.borg'));
});

test('restoring an unknown-date DONE section does not invent completion dates, and timestamps remain searchable',async t=>{
  const store=await fixture(t),doc=newDocument('Historical note');doc.sections[0].status='DONE';doc.sections[0].body={type:'doc',content:[{type:'paragraph',content:timestampNodes('[2026-01-02 Fri]')}]};
  const saved=await store.save('historical.borg',doc,null),removed=await store.save(saved.id,{...doc,sections:[]},saved.revision);await store.save(saved.id,doc,removed.revision);
  const restored=await store.read(saved.id);assert.equal(restored.document.sections[0].completedOn,undefined);assert.equal(searchDocument(saved.id,restored.document,'2026-01-02').length,1);
});
test('archive and batch purge APIs enforce authentication, revisions and explicit deletion confirmation',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-archive-http-')),server=await createServer({root});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port,config=await(await fetch(base+'/api/config')).json(),headers={'Content-Type':'application/json','X-Borg-Token':config.token};let loaded=await(await fetch(base+'/api/document/welcome.borg')).json();
  assert.equal((await fetch(base+'/api/archive/welcome.borg',{method:'POST',body:'{}'})).status,403);
  assert.equal((await fetch(base+'/api/archive/welcome.borg',{method:'POST',headers,body:JSON.stringify({archived:true,revision:'stale'})})).status,409);
  const archived=await fetch(base+'/api/archive/welcome.borg',{method:'POST',headers,body:JSON.stringify({archived:true,revision:loaded.revision})});assert.equal(archived.status,200);loaded=await archived.json();assert.equal(loaded.document.archived,true);
  assert.equal((await fetch(base+'/api/document/welcome.borg',{method:'PUT',headers,body:JSON.stringify(loaded)})).status,409);
  const trashed=await(await fetch(base+'/api/document/welcome.borg',{method:'DELETE',headers,body:JSON.stringify({revision:loaded.revision})})).json();
  assert.equal((await fetch(base+'/api/trash/batch',{method:'DELETE',body:'{}'})).status,403);assert.equal((await fetch(base+'/api/trash/batch',{method:'DELETE',headers,body:JSON.stringify({ids:[trashed.trashId],confirm:false})})).status,400);
  const result=await(await fetch(base+'/api/trash/batch',{method:'DELETE',headers,body:JSON.stringify({ids:[trashed.trashId],confirm:true})})).json();assert.deepEqual(result.deleted,[trashed.trashId]);assert.deepEqual(result.errors,[]);
});
