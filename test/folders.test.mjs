import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../lib/store.mjs';
import {newDocument,section,validateDocument} from '../lib/model.mjs';
import {validateFolders,folderChoices,folderPath,libraryTree,removeWorkspaceFolder} from '../lib/folders.mjs';
import {referenceOutline,filterReferenceOutline} from '../lib/references.mjs';
import {exportArchive,importArchive} from '../lib/archive.mjs';
const folders=[{id:'work',name:'Work',parentId:''},{id:'research',name:'Research',parentId:'work'},{id:'empty',name:'Empty',parentId:''}];
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-folders-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}

test('folder validation rejects cycles, duplicate siblings, missing parents and invalid assignments',()=>{
  const valid={folders,documentFolders:{'welcome.borg':'research'}};
  assert.deepEqual(validateFolders(valid),valid);
  for(const value of [
    {folders:[{id:'a',name:'A',parentId:'a'}]},
    {folders:[{id:'a',name:'A',parentId:'b'},{id:'b',name:'B',parentId:'a'}]},
    {folders:[{id:'a',name:'A',parentId:'missing'}]},
    {folders:[...folders,{id:'duplicate',name:'WORK',parentId:''}]},
    {...valid,documentFolders:{'../outside.borg':'work'}},
    {...valid,documentFolders:{'welcome.borg':'missing'}},
    {folders:Array.from({length:17},(_,i)=>({id:'f'+i,name:'F'+i,parentId:i?'f'+(i-1):''}))},
  ])assert.throws(()=>validateFolders(value),/Invalid folders/);
  assert.deepEqual(folderChoices(folders,'work').map(f=>f.id),['empty']);
  assert.equal(folderPath(folders,'research'),'Work / Research');
  const tree=libraryTree([{id:'welcome.borg'},{id:'top.borg'}],valid);
  assert.equal(tree.folders.find(f=>f.id==='work').folders[0].documents[0].id,'welcome.borg');assert.equal(tree.documents[0].id,'top.borg');
});

test('moving and renaming folders preserve document bytes, history and workspace conflict detection',async t=>{
  const store=await fixture(t),before=await store.read('welcome.borg');
  let workspace=await store.saveWorkspace({order:[],pinned:['welcome.borg'],folders,documentFolders:{'welcome.borg':'research'}},null);
  const changed={...workspace,folders:folders.map(f=>f.id==='work'?{...f,name:'Projects'}:f),documentFolders:{'welcome.borg':'work'}};
  workspace=await store.saveWorkspace(changed,workspace.revision);
  assert.deepEqual(await store.read('welcome.borg'),before);
  const restarted=new Store(store.root);await restarted.init();assert.deepEqual(await restarted.workspace(),workspace);
  await assert.rejects(()=>store.saveWorkspace(changed,null),{status:409});
  // Older clients that update only order/pins must not erase folders.
  const oldClient=await store.saveWorkspace({order:['welcome.borg'],pinned:[]},workspace.revision);
  assert.equal(oldClient.folders.find(f=>f.id==='work').name,'Projects');assert.equal(oldClient.documentFolders['welcome.borg'],'work');
});

test('ZIP migration preserves nested and empty folders while merging paths and remapping document collisions',async t=>{
  const source=await fixture(t),target=await fixture(t);
  await source.saveWorkspace({order:['welcome.borg'],pinned:[],folders,documentFolders:{'welcome.borg':'research'}},null);
  await target.saveWorkspace({order:[],pinned:[],folders:[{id:'existing',name:'Work',parentId:''}],documentFolders:{'welcome.borg':'existing'}},null);
  const result=await importArchive(target,await exportArchive(source));assert.ok(result.results.every(r=>r.ok));
  const imported=result.results.find(r=>r.name==='welcome.borg');assert.notEqual(imported.id,'welcome.borg');
  const workspace=await target.workspace();assert.equal(workspace.folders.filter(f=>f.name==='Work').length,1);assert.ok(workspace.folders.some(f=>f.name==='Empty'));
  assert.equal(folderPath(workspace.folders,workspace.documentFolders[imported.id]),'Work / Research');assert.equal(workspace.documentFolders['welcome.borg'],'existing');
});

test('reference outline nests subsections and figures under their owners, retaining parents when searched',()=>{
  const doc=newDocument('Research');doc.sections[0].title='Parent';doc.sections[0].collapsed=true;
  doc.sections[0].children=[section('Child',{body:{type:'doc',content:[{type:'equation',attrs:{latex:'needle = 42'}}]}})];validateDocument(doc);
  const outline=referenceOutline(doc);assert.equal(outline[0].children[0].label,'Child');assert.equal(outline[0].children[0].children[0].label,'Equation 1: needle = 42');
  const filtered=filterReferenceOutline(outline,'needle');assert.equal(filtered[0].label,'Parent');assert.equal(filtered[0].children[0].label,'Child');assert.equal(filterReferenceOutline(outline,'missing').length,0);
});

test('deleting a populated root folder promotes its contents without merging or changing IDs',()=>{
  const workspace={folders:[...folders,{id:'sibling',name:'RESEARCH',parentId:''},{id:'grandchild',name:'Deeper',parentId:'research'}],documentFolders:{'direct.borg':'work','nested.borg':'research','trashed.borg':'work'},order:['direct.borg','nested.borg'],pinned:['nested.borg']},original=structuredClone(workspace);
  const next=removeWorkspaceFolder(workspace,'work');
  assert.ok(!next.folders.some(f=>f.id==='work'));
  assert.deepEqual(next.folders.find(f=>f.id==='research'),{id:'research',name:'Research (2)',parentId:''});
  assert.equal(next.folders.find(f=>f.id==='grandchild').parentId,'research');
  assert.deepEqual(next.documentFolders,{'nested.borg':'research'});
  assert.deepEqual(next.order,workspace.order);assert.deepEqual(next.pinned,workspace.pinned);assert.deepEqual(workspace,original);
  validateFolders(next);assert.throws(()=>removeWorkspaceFolder(next,'work'),/no longer exists/);
});

test('deleting nested or apparently empty folders moves all assignments to the parent',()=>{
  const workspace={folders:[...folders,{id:'leaf',name:'Leaf',parentId:'research'}],documentFolders:{'welcome.borg':'research','trashed.borg':'research','nested.borg':'leaf'}};
  const next=removeWorkspaceFolder(workspace,'research');
  assert.deepEqual(next.documentFolders,{'welcome.borg':'work','trashed.borg':'work','nested.borg':'leaf'});
  assert.equal(next.folders.find(f=>f.id==='leaf').parentId,'work');
  assert.equal(removeWorkspaceFolder(next,'empty').folders.length,next.folders.length-1);
  const long='X'.repeat(100),names={folders:[{id:'parent',name:'Parent',parentId:''},{id:'one',name:long,parentId:''},{id:'two',name:long,parentId:'parent'}]};
  const promoted=removeWorkspaceFolder(names,'parent');assert.equal(promoted.folders.find(f=>f.id==='two').name.length,100);validateFolders(promoted);
});

test('folder deletion persists without changing documents and can be undone with conflict protection',async t=>{
  const store=await fixture(t),before=await store.read('welcome.borg');
  const original=await store.saveWorkspace({order:['welcome.borg'],pinned:['welcome.borg'],folders,documentFolders:{'welcome.borg':'work'}},null);
  const removed=await store.saveWorkspace(removeWorkspaceFolder(original,'work'),original.revision);
  assert.equal((await store.workspace()).folders.some(f=>f.id==='work'),false);assert.deepEqual(await store.read('welcome.borg'),before);
  const restored=await store.saveWorkspace(original,removed.revision);assert.deepEqual(restored,original);
  const deletedAgain=await store.saveWorkspace(removeWorkspaceFolder(restored,'work'),restored.revision);
  const changed=await store.saveWorkspace({...deletedAgain,pinned:[]},deletedAgain.revision);
  await assert.rejects(()=>store.saveWorkspace(original,deletedAgain.revision),{status:409});assert.deepEqual(await store.workspace(),changed);
});
