import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Store,hash} from '../lib/store.mjs';
import {section,newDocument,validateDocument,flatten} from '../lib/model.mjs';
import {checkPlacement,findSection,relocateSection,structureOptions} from '../lib/section-tree.mjs';
import {moveSection,undoSectionMove} from '../lib/move-section.mjs';
import {commitDocuments,recoverDocumentTransaction} from '../lib/document-transaction.mjs';
import {documentHref,linkedTarget} from '../lib/links.mjs';
import {referenceTargets} from '../lib/references.mjs';
import {createServer} from '../server.mjs';

async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-move-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}
const link=(href,text='Reference')=>({type:'paragraph',content:[{type:'text',text,marks:[{type:'link',attrs:{href}}]}]});
const doc=(title,sections)=>({format:'borg',version:1,title,sections});
async function saved(store,id,document){await store.save(id,document,null);return store.read(id);}
const request=(source,destination,sectionId,targetId='',position='end')=>({sourceId:source.id,sourceRevision:source.revision,destinationId:destination.id,destinationRevision:destination.revision,sectionId,targetId,position});

test('section placement reorders siblings, nests under any branch and moves to top level',()=>{
  const a=section('A'),b=section('B',{children:[section('B child')]}),c=section('C'),tree=doc('Tree',[a,b,c]);
  relocateSection(tree,a.id,tree,c.id,'after');assert.deepEqual(tree.sections.map(s=>s.title),['B','C','A']);
  relocateSection(tree,a.id,tree,b.children[0].id,'inside');assert.equal(b.children[0].children[0],a);
  relocateSection(tree,a.id,tree,'','start');assert.equal(tree.sections[0],a);assert.equal(b.children[0].children.length,0);
  assert.equal(structureOptions(tree,a.id).up,false);assert.equal(structureOptions(tree,a.id).indent,false);assert.equal(structureOptions(tree,c.id).down,false);
  validateDocument(tree);
});
test('movement refuses descendant cycles and accounts for full subtree height',()=>{
  let deep=section('Leaf');for(let i=0;i<14;i++)deep=section('Level '+i,{children:[deep]});
  const leaf=flatten([deep]).at(-1),moving=section('Moving',{children:[section('Child')]}),tree=doc('Tree',[deep,moving]);
  assert.throws(()=>checkPlacement(tree,moving.id,tree,moving.children[0].id,'inside'),/itself/);
  assert.throws(()=>checkPlacement(tree,moving.id,tree,leaf.id,'inside'),/nesting/);
  assert.throws(()=>checkPlacement(tree,moving.id,tree,'missing','inside'),/no longer/);
  assert.throws(()=>checkPlacement(tree,moving.id,tree,'','inside'),/valid position/);
  checkPlacement(tree,moving.id,tree,deep.id,'before');
});
test('cross-document moves retain rich content, completion histories and links, and Undo restores all files',async t=>{
  const store=await fixture(t),child=section('Nested child',{status:'DONE',priority:'A',tags:['work'],completedOn:'2026-11-30'});
  const moving=section('Moving',{children:[child],status:'TODO',deadline:'2026-12-14',repeat:{every:1,unit:'week',from:'schedule'},completions:[{id:'event-1',completedOn:'2026-12-07',completedAt:'2026-12-07T09:00:00.000Z',title:'Moving',priority:'',tags:[],deadline:'2026-12-07',scheduled:'',repeat:{every:1,unit:'week',from:'schedule'}}],body:{type:'doc',content:[{type:'equation',attrs:{latex:'E=mc^2',referenceId:'equation-test'}},link(documentHref('source.borg',child.id))]}});
  const source=await saved(store,'source.borg',doc('Source',[moving,section('Keep')]));
  const destination=await saved(store,'destination.borg',doc('Destination',[section('Parent',{collapsed:true})]));
  const ref=await saved(store,'links.borg',doc('Links',[section('Links',{body:{type:'doc',content:[link(documentHref(source.id,moving.id)),link(documentHref(source.id,moving.id,'equation-test')),link(documentHref(source.id)),link('https://example.com')]}})]));
  const result=await moveSection(store,request(source,destination,moving.id,destination.document.sections[0].id,'inside'));
  assert.equal(result.source.document.sections.length,1);assert.equal(result.destination.document.sections[0].collapsed,false);
  const moved=findSection(result.destination.document.sections,moving.id).section;
  assert.equal(moved.children[0].completedOn,'2026-11-30');assert.equal(moved.completions.length,1);assert.equal(moved.deadline,'2026-12-14');
  assert.equal(linkedTarget(moved.body.content[1].content[0].marks[0].attrs.href).id,destination.id);
  const links=(await store.read(ref.id)).document.sections[0].body.content.map(p=>p.content[0].marks[0].attrs.href);
  assert.equal(linkedTarget(links[0]).id,destination.id);assert.equal(linkedTarget(links[1]).targetId,'equation-test');assert.equal(linkedTarget(links[1]).id,destination.id);assert.equal(linkedTarget(links[2]).id,source.id);assert.equal(links[3],'https://example.com');
  await assert.rejects(()=>fs.access(path.join(store.root,'.pending-move.json')));
  await undoSectionMove(store,result.undoToken);
  for(const original of [source,destination,ref])assert.deepEqual((await store.read(original.id)).document,original.document);
});
test('links before the first heading follow moved sections and Undo', async t => {
  const store = await fixture(t), moving = section('To move');
  const original = doc('From', [moving]);
  original.body = {type:'doc', content:[link(documentHref('from.borg', moving.id))]};
  const source = await saved(store, 'from.borg', original);
  const destination = await saved(store, 'to.borg', doc('To', []));
  const result = await moveSection(store, request(source, destination, moving.id));
  const {document} = await store.read(source.id);
  assert.equal(document.sections.length, 0);
  assert.deepEqual(document.body.content, [link(documentHref(destination.id, moving.id))]);
  await undoSectionMove(store, result.undoToken);
  assert.deepEqual((await store.read(source.id)).document, source.document);
});
test('moving unknown-date DONE tasks never invents a completion date and remaps colliding IDs',async t=>{
  const store=await fixture(t),moving=section('Copied task',{status:'DONE',body:{type:'doc',content:[{type:'equation',attrs:{latex:'x=1',referenceId:'shared-equation'}}]}});
  const source=await saved(store,'from.borg',doc('From',[moving]));
  const destination=await saved(store,'to.borg',doc('To',[structuredClone(moving)]));
  const refs=await saved(store,'refs.borg',doc('Refs',[section('Ref',{body:{type:'doc',content:[link(documentHref(source.id,moving.id,'shared-equation')),link(documentHref(destination.id,moving.id,'shared-equation'))]}})]));
  const result=await moveSection(store,request(source,destination,moving.id));
  const moved=result.destination.document.sections[1];assert.notEqual(moved.id,moving.id);assert.equal(moved.completedOn,undefined);
  const target=referenceTargets({sections:[moved]}).find(t=>t.targetId);assert.notEqual(target.targetId,'shared-equation');
  const links=(await store.read(refs.id)).document.sections[0].body.content.map(p=>linkedTarget(p.content[0].marks[0].attrs.href));
  assert.equal(links[0].sectionId,moved.id);assert.equal(links[0].targetId,target.targetId);assert.equal(links[1].sectionId,moving.id);assert.equal(links[1].targetId,'shared-equation');
});
test('stale moves and Undo after later edits leave both documents untouched',async t=>{
  const store=await fixture(t),source=await saved(store,'from.borg',newDocument('From')),destination=await saved(store,'to.borg',newDocument('To'));
  const result=await moveSection(store,request(source,destination,source.document.sections[0].id));
  await assert.rejects(()=>moveSection(store,request(source,destination,source.document.sections[0].id)),e=>e.status===409);
  const edited=await store.read(destination.id);edited.document.title='Newer title';await store.save(edited.id,edited.document,edited.revision);
  await assert.rejects(()=>undoSectionMove(store,result.undoToken),e=>e.status===409);
  assert.equal((await store.read(destination.id)).document.title,'Newer title');assert.equal((await store.read(source.id)).document.sections.length,0);
});
test('a failed preparation leaves originals intact; an interrupted commit resumes without losing a section',async t=>{
  const store=await fixture(t),source=await saved(store,'source.borg',newDocument('Source')),destination=await saved(store,'dest.borg',newDocument('Dest'));
  const afterSource=structuredClone(source.document),afterDest=structuredClone(destination.document);afterDest.sections.push(afterSource.sections.pop());
  const backup=store.backupDocument;store.backupDocument=async()=>{throw new Error('Disk full');};
  await assert.rejects(()=>store.serial(()=>commitDocuments(store,[{...destination,document:afterDest},{...source,document:afterSource}])) ,/Disk full/);
  assert.equal((await store.read(source.id)).revision,source.revision);assert.equal((await store.read(destination.id)).revision,destination.revision);store.backupDocument=backup;
  const entries=[{id:destination.id,before:destination.revision,after:JSON.stringify(afterDest)},{id:source.id,before:source.revision,after:JSON.stringify(afterSource)}];
  await fs.writeFile(path.join(store.root,'.pending-move.json'),JSON.stringify({version:1,entries}));await fs.writeFile(path.join(store.root,destination.id),entries[0].after);
  const restarted=new Store(store.root);await restarted.init();assert.equal((await restarted.read(source.id)).document.sections.length,0);assert.equal((await restarted.read(destination.id)).document.sections.length,2);
  await assert.rejects(()=>fs.access(path.join(store.root,'.pending-move.json')));
});
test('recovery detects external edits before replacing any file',async t=>{
  const store=await fixture(t),source=await saved(store,'source.borg',newDocument('Source')),destination=await saved(store,'dest.borg',newDocument('Dest'));
  const after=structuredClone(source.document);after.title='Moved';
  await fs.writeFile(path.join(store.root,'.pending-move.json'),JSON.stringify({version:1,entries:[{id:source.id,before:source.revision,after:JSON.stringify(after)},{id:destination.id,before:hash('different original'),after:JSON.stringify({...destination.document,title:'New destination'})}]}));
  await assert.rejects(()=>recoverDocumentTransaction(store),/outside Borg/);assert.equal((await store.read(source.id)).revision,source.revision);await fs.access(path.join(store.root,'.pending-move.json'));
});
test('section movement HTTP routes require the token and support Undo',async t=>{
  const store=await fixture(t),source=await store.read('welcome.borg'),destination=await saved(store,'dest.borg',newDocument('Dest'));
  const server=await createServer({root:store.root});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
  const base='http://127.0.0.1:'+server.address().port,body=JSON.stringify(request(source,destination,source.document.sections[0].id));
  assert.equal((await fetch(base+'/api/sections/move',{method:'POST',body})).status,403);
  const config=await(await fetch(base+'/api/config')).json(),headers={'X-Borg-Token':config.token,'Content-Type':'application/json'};
  const response=await fetch(base+'/api/sections/move',{method:'POST',headers,body});assert.equal(response.status,200);const result=await response.json();
  const undo=await fetch(base+'/api/sections/undo',{method:'POST',headers,body:JSON.stringify({token:result.undoToken})});assert.equal(undo.status,200);
  assert.equal((await store.read(source.id)).document.sections.length,source.document.sections.length);
});
test('Windows rejects filename aliases that refer to the same file', {skip:process.platform!=='win32'},async t=>{
  const store=await fixture(t),source=await saved(store,'case.borg',newDocument('Case'));
  await assert.rejects(()=>moveSection(store,request(source,{...source,id:'CASE.borg'},source.document.sections[0].id)),/original filename/);
  assert.equal((await store.read(source.id)).revision,source.revision);
});
