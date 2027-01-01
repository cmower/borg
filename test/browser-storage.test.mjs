import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {build} from 'vite';
import {Store} from '../lib/store.mjs';
import {unpackArchive} from '../lib/archive.mjs';
import {newDocument,section} from '../lib/model.mjs';
import {directoryHandle} from './helpers/directory-handle.mjs';
import {BrowserFileSystem} from '../src/browser/filesystem.mjs';
import {browserDirectory,storageMode} from '../src/browser/connection.mjs';
import {procurementTemplate} from '../lib/templates.mjs';

let temp,openLibrary,closeLibrary;
before(async()=>{
  temp=await fs.mkdtemp(path.join(os.tmpdir(),'borg-browser-test-'));
  // Bundle exactly the production storage adapter and its shared Store dependencies.
  await build({configFile:false,logLevel:'silent',mode:'web',publicDir:false,
    resolve:{alias:{'node:fs/promises':fileURLToPath(new URL('../src/browser/filesystem.mjs',import.meta.url)),'node:crypto':fileURLToPath(new URL('../src/browser/crypto.mjs',import.meta.url)),'node:path':'path-browserify'}},
    define:{'process.platform':JSON.stringify('browser')},
    build:{outDir:path.join(temp,'bundle'),minify:false,lib:{entry:fileURLToPath(new URL('../src/browser/api.mjs',import.meta.url)),formats:['es'],fileName:()=> 'api.mjs'}}});
  ({openLibrary,closeLibrary}=await import(pathToFileURL(path.join(temp,'bundle/api.mjs'))));
});
after(async()=>{await fs.rm(temp,{recursive:true,force:true});});
async function library(t){
  const root=await fs.mkdtemp(path.join(temp,'library-')),faults={};
  // Simulate origin-wide Web Locks, including simultaneous requests.
  let queue=Promise.resolve();const locks={request(name,fn){const result=queue.then(fn);queue=result.catch(()=>{});return result;}};
  const handle=directoryHandle(root,faults),request=await openLibrary(handle,{locks});
  const api=async(url,method='GET',body)=>{const res=await request(url,{method,body:body instanceof Blob?body:body===undefined?undefined:JSON.stringify(body)});const data=await res.json();if(!res.ok)throw Object.assign(new Error(data.error),{status:res.status});return data;};
  return {root,faults,handle,request,api,locks};
}
test('browser storage is capability-based and folder access takes precedence',()=>{
  const env={isSecureContext:true,navigator:{locks:{request(){}},storage:{getDirectory(){}}},
    FileSystemFileHandle:class {createWritable(){}},indexedDB:{}};
  assert.equal(storageMode(env),'browser');
  assert.equal(storageMode({...env,showDirectoryPicker(){}}),'folder');
  assert.equal(storageMode({...env,isSecureContext:false}),'unsupported');
  assert.equal(storageMode({...env,FileSystemFileHandle:class {}}),'unsupported');
  assert.equal(storageMode({...env,navigator:{storage:env.navigator.storage}}),'unsupported');
});

test('browser library only creates files on opt-in, reopens and exports a portable ZIP',async()=>{
  const profile=await fs.mkdtemp(path.join(temp,'browser-profile-'));
  const storage={getDirectory:async()=>directoryHandle(profile)};
  const locks={request:(_,fn)=>fn()};
  assert.equal(await browserDirectory(storage),null);
  assert.deepEqual(await fs.readdir(profile),[]);
  const create=await openLibrary(await browserDirectory(storage,true),{locks});
  const response=await create('/api/documents',{method:'POST',body:JSON.stringify({title:'Saved in Firefox'})});
  assert.equal(response.ok,true);
  const {id}=await response.json();
  closeLibrary();
  const reopen=await openLibrary(await browserDirectory(storage),{locks});
  assert.equal((await (await reopen('/api/document/'+id)).json()).document.title,'Saved in Firefox');
  const zip=await (await reopen('/api/library.zip')).blob();
  const orgZip=unpackArchive(new Uint8Array(await (await reopen('/api/library.org.zip')).arrayBuffer()));
  assert.match(Buffer.from(orgZip[id.replace(/\.borg$/,'.org')]).toString(),/^#\+TITLE: Saved in Firefox/);
  closeLibrary();
  const {request,api}=await library();
  const imported=await request('/api/import/zip',{method:'POST',body:zip});
  assert.equal(imported.ok,true);
  assert.ok((await api('/api/documents')).documents.some(d=>d.title==='Saved in Firefox'));
});

test('blocked storage is never treated as an empty browser library',async()=>{
  const denied=new DOMException('Denied','NotAllowedError');
  const storage={getDirectory:async()=>({getDirectoryHandle:async()=>{throw denied;}})};
  await assert.rejects(browserDirectory(storage),e=>e===denied);
});

test('browser and desktop share documents, images, folders, history, archive, Trash and ZIP',async t=>{
  const {root,api,request}=await library(t),desktop=new Store(root);
  await desktop.init();
  const created=await api('/api/documents','POST',{title:'Cross edition α'});
  assert.deepEqual((await desktop.read(created.id)).document,created.document);
  const image=await api('/api/images','POST',new Blob([Buffer.from([137,80,78,71,13,10,26,10,1])],{type:'image/png'}));
  created.document.sections[0].body.content.push({type:'image',attrs:{src:image.src,caption:'Example'}});
  const saved=await api('/api/document/'+created.id,'PUT',{document:created.document,revision:created.revision});
  assert.equal((await desktop.read(created.id)).revision,saved.revision);
  assert.equal((await fs.readdir(path.join(root,'.history'))).length,1);
  const ws=(await api('/api/documents')).workspace;
  await api('/api/workspace','PUT',{workspace:{...ws,order:[created.id],pinned:[created.id],folders:[{id:'folder',name:'Work',parentId:''}],documentFolders:{[created.id]:'folder'}},revision:ws.revision});
  assert.equal((await desktop.workspace()).pinned[0],created.id);
  const template=procurementTemplate(),beforeTemplates=await desktop.workspace();
  await api('/api/workspace','PUT',{workspace:{...beforeTemplates,templates:[template]},revision:beforeTemplates.revision});
  assert.deepEqual((await desktop.workspace()).templates,[template]);
  assert.deepEqual((await api('/api/documents')).workspace.templates,[template]);
  const archived=await api('/api/archive/'+created.id,'POST',{archived:true,revision:saved.revision});
  await assert.rejects(api('/api/document/'+created.id,'PUT',{document:archived.document,revision:archived.revision}),/read-only/);
  const restored=await api('/api/archive/'+created.id,'POST',{archived:false,revision:archived.revision});
  const zip=await (await request('/api/library.zip')).blob();
  const imported=await api('/api/import/zip','POST',zip);assert.ok(imported.results.some(r=>r.ok));
  const trashed=await api('/api/document/'+created.id,'DELETE',{revision:restored.revision});
  assert.equal((await api('/api/trash')).entries[0].trashId,trashed.trashId);
  const back=await api('/api/trash/'+trashed.trashId,'POST');assert.equal(back.id,created.id);
  const second=await api('/api/document/'+created.id,'DELETE',{revision:back.revision});
  await api('/api/trash/'+second.trashId,'DELETE',{confirm:true});
  assert.equal((await api('/api/trash')).entries.length,0);
});
test('the browser prepares images above the first heading when opening a local document', async t => {
  closeLibrary(); // Start with an empty object URL cache.
  t.after(closeLibrary);
  const {root, api} = await library(t), desktop = new Store(root);
  await desktop.init();
  const image = Buffer.from([137,80,78,71,13,10,26,10,1]);
  const {src} = await desktop.image(image, 'image/png');
  const doc = newDocument('Cover');
  doc.body = {type:'doc', content:[{type:'image', attrs:{src}}]};
  await desktop.save('cover.borg', doc, null);
  const create = t.mock.method(URL, 'createObjectURL');
  const loaded = await api('/api/document/cover.borg');
  assert.equal(loaded.document.body.content[0].attrs.src, src);
  assert.equal(create.mock.callCount(), 1);
  const [blob] = create.mock.calls[0].arguments;
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), image);
});
test('stale and simultaneous saves conflict; failed commits and permissions preserve disk contents',async t=>{
  const {root,api,faults}=await library(t);
  const created=await api('/api/documents','POST',{title:'Safe'}),file=path.join(root,created.id);
  created.document.title='Changed';
  const body={document:created.document,revision:created.revision};
  const results=await Promise.allSettled([api('/api/document/'+created.id,'PUT',body),api('/api/document/'+created.id,'PUT',body)]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);assert.equal(results[1].reason.status,409);
  const before=await fs.readFile(file,'utf8');body.revision=results[0].value.revision;body.document.title='Not committed';
  faults.close=filename=>filename===file;
  await assert.rejects(api('/api/document/'+created.id,'PUT',body),/Commit failed/);
  assert.equal(await fs.readFile(file,'utf8'),before);assert.ok(faults.aborts);
  faults.close=null;faults.denied=true;
  await assert.rejects(api('/api/document/'+created.id,'PUT',body),e=>e.status===403);
  faults.denied=false;assert.equal(await fs.readFile(file,'utf8'),before);
  await api('/api/document/'+created.id,'PUT',body);assert.equal(JSON.parse(await fs.readFile(file,'utf8')).title,'Not committed');
});
test('browser tasks repeat and cross-document moves can be undone',async t=>{
  const {api}=await library(t),doc=newDocument('Tasks');
  doc.sections=[section('Weekly',{status:'TODO',deadline:'2026-12-07',repeat:{unit:'week',every:1,from:'step'}})];
  const a=await api('/api/documents','POST',{document:doc}),b=await api('/api/documents','POST',{title:'Destination'});
  const batch=await api('/api/tasks/batch','POST',{groups:[{id:a.id,revision:a.revision,sectionIds:[doc.sections[0].id]}],status:'DONE'});assert.equal(batch.errors.length,0);
  const completed=await api('/api/document/'+a.id);assert.equal(completed.document.sections[0].status,'TODO');assert.equal(completed.document.sections[0].completions.length,1);assert.equal(completed.document.sections[0].deadline,'2026-12-14');
  const move=await api('/api/sections/move','POST',{sourceId:a.id,sourceRevision:completed.revision,destinationId:b.id,destinationRevision:b.revision,sectionId:doc.sections[0].id,targetId:'',position:'end'});
  assert.ok(move.destination.document.sections.some(s=>s.title==='Weekly'));
  const undo=await api('/api/sections/undo','POST',{token:move.undoToken});assert.equal(undo.source.document.sections[0].title,'Weekly');
  assert.equal((await api('/api/code/capabilities')).browser,true);
  await assert.rejects(api('/api/code/jobs','POST',{}),/installed version/);
});
test('switching libraries prevents stale requests from writing into the new folder',async t=>{
  const first=await library(t),second=await library(t);
  await assert.rejects(first.api('/api/documents','POST',{title:'Wrong folder'}),e=>e.status===409);
  const created=await second.api('/api/documents','POST',{title:'Correct folder'});
  assert.ok((await fs.readdir(second.root)).includes(created.id));
  assert.ok(!(await fs.readdir(first.root)).includes(created.id));
});

test('browser filesystem rejects paths outside the selected directory and exclusive collisions',async()=>{
  const root=await fs.mkdtemp(path.join(temp,'paths-')),adapter=new BrowserFileSystem(directoryHandle(root));
  for(const value of ['/elsewhere','/library/../secret','/library/a\\b','/library/c:d'])await assert.rejects(adapter.readFile(value));
  await adapter.writeFile('/library/test','original',{flag:'wx'});
  await assert.rejects(adapter.writeFile('/library/test','overwrite',{flag:'wx'}),e=>e.code==='EEXIST');
  assert.equal(await adapter.readFile('/library/test','utf8'),'original');
});

test('browser cancellation persists a separate date and shares closed task data with desktop',async t=>{
  const {api,root}=await library(t),desktop=new Store(root),created=await api('/api/documents','POST',{title:'Cancelled in browser'});
  await desktop.init();created.document.sections[0].status='TODO';const saved=await api('/api/document/'+created.id,'PUT',{document:created.document,revision:created.revision});
  const result=await api('/api/tasks/batch','POST',{groups:[{id:created.id,revision:saved.revision,sectionIds:[created.document.sections[0].id]}],status:'CANCELLED'});
  assert.equal(result.errors.length,0);const task=(await api('/api/documents')).documents.find(d=>d.id===created.id).tasks[0];assert.equal(task.status,'CANCELLED');assert.match(task.cancelledOn,/^\d{4}-\d{2}-\d{2}$/);assert.equal(task.completedOn,undefined);
  assert.equal((await desktop.read(created.id)).document.sections[0].cancelledOn,task.cancelledOn);
});


test('disconnect invalidates requests to the previously opened folder',async t=>{
  const {api} = await library(t);
  closeLibrary();
  await assert.rejects(api('/api/documents'),e=>e.status===409);
});

test('the demo edits in memory, exercises the same Store and starts fresh on reload', async () => {
  const {demoLibrary} = await import('../src/browser/demo.mjs');
  const open = async () => {
    const {root,locks} = demoLibrary('2026-12-31');
    const request = await openLibrary(root, {locks});
    return async (url,method='GET',data) => {
      const response = await request('/api/'+url, {method, body:JSON.stringify(data)});
      const result = await response.json();
      assert.equal(response.ok,true,result.error);
      return result;
    };
  };
  const api = await open();
  const {documents,errors} = await api('documents');
  assert.deepEqual(errors, []);
  assert.equal(documents[0].id,'lunch.borg');
  assert.ok(documents.some(file=>file.archived));
  assert.ok(documents.flatMap(file=>file.tasks).some(t=>t.deadline==='2027-01-01'));
  const initial = await api('document/lunch.borg');
  initial.document.title = 'Temporary edits';
  await api('document/lunch.borg','PUT',initial);
  assert.equal((await api('document/lunch.borg')).document.title, 'Temporary edits');
  const fresh = await open();
  assert.equal((await fresh('document/lunch.borg')).document.title, 'A collective lunch');
  assert.deepEqual(await fresh('code/capabilities'),{browser:true});
});
