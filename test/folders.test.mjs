import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../lib/store.mjs';
import {newDocument,section,validateDocument} from '../lib/model.mjs';
import {validateFolders,folderChoices,folderPath,libraryTree} from '../lib/folders.mjs';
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
