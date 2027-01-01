import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'vite';
import {createServer} from '../server.mjs';
import {BrowserFileSystem} from '../src/browser/filesystem.mjs';
import {directoryHandle} from './helpers/directory-handle.mjs';
import {newDocument} from '../lib/model.mjs';

async function temporary(t) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'borg-connections-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}
async function folder(dir,name) {
  const target=path.join(dir,name);
  await fs.mkdir(target,{recursive:true});
  return fs.realpath(target);
}
async function api(request) {
  const config=await (await request('/api/config')).json();
  const call=async(route,body,method='POST')=>{
    const response=await request('/api/'+route,body===undefined?{}:{method,headers:{'X-Borg-Token':config.token},body:JSON.stringify(body)});
    const result=await response.json();
    if(!response.ok)throw Object.assign(new Error(result.error),{status:response.status});
    return result;
  };
  return {config,request,call,roots:body=>call('roots',body)};
}
async function local(t,root,settingsDir) {
  const server=await createServer({root,settingsDir});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const close=async()=>{if(server.listening)await new Promise(resolve=>server.close(resolve));};
  t.after(close);
  const request=(route,options)=>fetch('http://127.0.0.1:'+server.address().port+route,options);
  return {...await api(request),request,close};
}

test('only explicitly granted, separate local folders are remembered per library',async t=>{
  const dir=await temporary(t),settings=path.join(dir,'settings');
  const main=await folder(dir,'Notes'),other=await folder(dir,'projects/Notes'),child=await folder(other,'nested');
  const file=path.join(other,'meeting.org');
  await fs.writeFile(file,'* TODO Prepare meeting\n');
  await fs.writeFile(path.join(main,'.workspace.json'),JSON.stringify({pinned:[],order:[],roots:[{path:other}]}));
  await fs.writeFile(path.join(main,'connections.json'),JSON.stringify([{id:'',path:main},{id:'123456789abcdef0',path:other}]));
  const first=await local(t,main,settings);
  assert.deepEqual(await first.roots(),{canConnect:true,roots:[{id:'',name:'Notes',path:main,format:'borg',agenda:true}]});
  assert.equal((await first.request('/api/roots',{method:'POST',body:'{}'})).status,403);
  for(const target of ['relative',path.join(dir,'missing'),file,main,dir,path.join(main,'assets')]){
    await assert.rejects(first.roots({action:'connect',path:target}),e=>[400,409].includes(e.status));
  }
  const {roots:[,added]}=await first.roots({action:'connect',path:other,name:'Meetings',format:'org',agenda:false});
  assert.match(added.id,/^[a-f0-9]{16}$/);
  assert.deepEqual(added,{id:added.id,name:'Meetings',format:'org',agenda:false,path:other});
  for(const target of [other,child,path.dirname(other)])await assert.rejects(first.roots({action:'connect',path:target}),e=>e.status===409);
  await assert.rejects(first.roots({action:'disconnect',id:''}));
  await assert.rejects(first.roots({action:'update',id:added.id,agenda:'yes'}));
  await first.roots({action:'update',id:'',format:'org'});
  await first.roots({action:'update',id:added.id,name:'New name',path:dir});
  await first.close();
  const different=await local(t,await folder(dir,'private/Notes'),settings);
  assert.notEqual(different.config.libraryId,first.config.libraryId);
  assert.equal((await different.roots()).roots.length,1);
  const moved=path.join(dir,'moved');
  await fs.rename(other,moved);
  const reopened=await local(t,main,settings);
  assert.equal(reopened.config.libraryId,first.config.libraryId);
  const {roots}=await reopened.roots();
  assert.equal(roots[0].format,'org');
  assert.deepEqual(roots[1],{...added,name:'New name',offline:true});
  await assert.rejects(reopened.roots({action:'reconnect',id:added.id}),e=>e.status===403);
  await fs.rename(moved,other);
  assert.deepEqual((await reopened.roots({action:'reconnect',id:added.id})).roots[1],{...added,name:'New name'});
  const list=await reopened.call('documents');
  assert.ok(list.documents.some(item=>item.id==='@'+added.id+'/meeting.org'));
  assert.equal((await reopened.roots({action:'disconnect',id:added.id})).roots.length,1);
  assert.deepEqual((await fs.readdir(other)).sort(),['meeting.org','nested']);
  assert.equal(await fs.readFile(file,'utf8'),'* TODO Prepare meeting\n');
  await reopened.close();
  assert.equal((await (await local(t,main,settings)).roots()).roots.length,1);
});

test('an Org-only primary folder keeps Borg state in the user settings directory',async t=>{
  const dir=await temporary(t),main=await folder(dir,'Org'),settings=path.join(dir,'settings');
  await fs.writeFile(path.join(main,'notes.org'),'* Notes\n');
  const opened=await local(t,main,settings);
  assert.equal((await opened.roots()).roots[0].format,'org');
  await opened.roots({action:'update',id:'',format:'borg'});
  await opened.close();
  assert.equal((await (await local(t,main,settings)).roots()).roots[0].format,'borg');
  assert.deepEqual(await fs.readdir(main),['notes.org']);
  assert.ok((await fs.stat(path.join(settings,'libraries',opened.config.libraryId,'connections.json'))).isFile());
});

test('browser filesystem confines lookups to their mount and handles metadata writes',async t=>{
  const dir=await temporary(t),mount='/connected/0123456789abcdef';
  const primary=await folder(dir,'main'),other=await folder(dir,'other'),metadata=await folder(dir,'private');
  const adapter=new BrowserFileSystem(directoryHandle(primary),[[mount,directoryHandle(other)],['/metadata',()=>directoryHandle(metadata)]]);
  await adapter.writeFile(mount+'/notes.org','\uFEFF* Notes\r\n',{flag:'wx'});
  assert.equal((await adapter.readFile(mount+'/notes.org')).toString(),'\uFEFF* Notes\r\n');
  await adapter.mkdir('/metadata/.history',{recursive:true});
  await adapter.writeFile('/metadata/.history/temp','saved',{flag:'wx'});
  await adapter.rename('/metadata/.history/temp','/metadata/.history/version');
  assert.equal(await fs.readFile(path.join(metadata,'.history','version'),'utf8'),'saved');
  for(const route of [mount+'/../notes.org',mount+'extra/notes.org','/connected/1111111111111111/notes.org','/metadata/../private']){
    await assert.rejects(adapter.writeFile(route,'denied'));
  }
  await assert.rejects(adapter.rmdir(mount));
  assert.deepEqual(await fs.readdir(primary),[]);
  assert.deepEqual(await fs.readdir(other),['notes.org']);
});

// The same aliases as the browser distribution. Only the picker, IndexedDB
// transactions and Web Locks are simulated; files are real temporary files.
async function browser(t,dir) {
  const file=name=>fileURLToPath(new URL('../src/browser/'+name+'.mjs',import.meta.url));
  const outDir=path.join(dir,'bundle');
  await build({configFile:false,logLevel:'silent',mode:'web',publicDir:false,
    resolve:{alias:{'node:fs/promises':file('filesystem'),'node:crypto':file('crypto'),'node:path':'path-browserify'}},
    define:{'process.platform':JSON.stringify('browser')},
    build:{outDir,lib:{entry:file('api'),formats:['es'],fileName:()=> 'api.mjs'}}});
  const app=await import(pathToFileURL(path.join(outDir,'api.mjs')));
  const values=new Map();
  const database={close(){},transaction(){
    const tx={objectStore:()=>({
      get:key=>({result:values.get(key)}),
      put:(value,key)=>{values.set(key,value);return {};},
      delete:key=>{values.delete(key);return {};},
    })};
    queueMicrotask(()=>tx.oncomplete());
    return tx;
  }};
  const picked=[];
  globalThis.indexedDB={open(){const request={result:database};queueMicrotask(()=>request.onsuccess());return request;}};
  globalThis.showDirectoryPicker=()=>picked.shift();
  globalThis.showOpenFilePicker=()=>[picked.shift()];
  const privateStorage=await folder(dir,'browser-storage');
  navigator.storage={getDirectory:()=>directoryHandle(privateStorage)};
  t.after(()=>{app.closeLibrary();delete globalThis.indexedDB;delete globalThis.showDirectoryPicker;delete globalThis.showOpenFilePicker;delete navigator.storage;});
  const locks={request:(_,fn)=>fn()};
  const open=async(handle,mode='folder')=>api(await app.openLibrary(handle,{locks,mode}));
  return {...app,open,picked};
}
function pickedDirectory(location) {
  return {...directoryHandle(location),location,permission:'granted',requests:0,
    async isSameEntry(other){return other.location===location;},
    async resolve(other){return other.location.startsWith(location+path.sep)?path.relative(location,other.location).split(path.sep):null;},
    async queryPermission(){return this.permission;},
    async requestPermission(){this.requests++;return this.permission='granted';},
  };
}
async function pickedFile(location) {
  const file=await directoryHandle(path.dirname(location)).getFileHandle(path.basename(location));
  return {...file,location,permission:'prompt',requests:0,
    async isSameEntry(other){return other.location===location;},
    async queryPermission(){return this.permission;},
    async requestPermission({mode}){assert.equal(mode,'readwrite');this.requests++;return this.permission='granted';},
  };
}

const imageBytes=Buffer.from([137,80,78,71,13,10,26,10,1]);
async function uploadImage(active,id) {
  const route='/api/images'+(id===undefined?'':'?document='+encodeURIComponent(id));
  const response=await active.request(route,{method:'POST',
    headers:{'Content-Type':'image/png','X-Borg-Token':active.config.token},
    body:new Blob([imageBytes],{type:'image/png'})});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error),{status:response.status});
  return result.src;
}

for(const platform of ['installed','browser'])test(platform+': linked images stay in their own folder and reopen without the upload cache',async t=>{
  const dir=await temporary(t),main=await folder(dir,'shared'),outside=await folder(dir,'private');
  const sub=await folder(outside,'project');
  await fs.writeFile(path.join(sub,'Plan α.borg'),JSON.stringify(newDocument('Plan')));
  const app=platform==='browser'?await browser(t,dir):null;
  const open=()=>app?app.open(pickedDirectory(main)):local(t,main,path.join(dir,'settings'));
  let active=await open();
  if(app)app.picked.push(pickedDirectory(outside));
  const {roots:[,linked]}=await active.roots({action:'connect',path:outside});
  const id='@'+linked.id+'/project/Plan α.borg',route='document/'+encodeURIComponent(id);
  const original=await active.call(route);
  await assert.rejects(uploadImage(active),e=>e.status===400);
  const src=await uploadImage(active,id);
  original.document.sections[0].body.content.push({type:'image',attrs:{src}});
  await active.call(route,original,'PUT');
  assert.deepEqual(await fs.readFile(path.join(outside,'assets',path.basename(src))),imageBytes);
  assert.deepEqual(await fs.readdir(path.join(main,'assets')),[]);
  if(app)app.closeLibrary();else await active.close();
  active=await open();
  const create=app&&t.mock.method(URL,'createObjectURL');
  const reloaded=await active.call(route);
  assert.equal(reloaded.document.sections[0].body.content.at(-1).attrs.src,src);
  const image=app?create.mock.calls[0].arguments[0]:await active.request(src);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),imageBytes);
  await active.roots({action:'disconnect',id:linked.id});
  await assert.rejects(uploadImage(active,id),e=>e.status===404);
  assert.deepEqual(await fs.readdir(path.join(main,'assets')),[]);
});

for(const platform of ['installed','browser'])test(platform+': a file link grants only the chosen document, with private history and copy support',async t=>{
  const dir=await temporary(t),main=await folder(dir,'main'),outside=await folder(dir,'elsewhere');
  const org=path.join(outside,'Plan.org'),borg=path.join(outside,'Rich.borg'),hidden=path.join(outside,'Other.org');
  const source='\uFEFF* TODO Plan\r\n',changed=source.replace('Plan','Revised');
  await fs.writeFile(org,source);
  await fs.writeFile(borg,JSON.stringify(newDocument('Original')));
  await fs.writeFile(hidden,'* Private\n');
  await fs.writeFile(path.join(outside,'file.txt'),'Not a document');
  const asset='a'.repeat(64)+'.png';
  await fs.writeFile(path.join(await folder(outside,'assets'),asset),'Private image');
  const app=platform==='browser'?await browser(t,dir):null;
  const open=async()=>app?app.open(pickedDirectory(main)):local(t,main,path.join(dir,'settings'));
  let active=await open();
  const handles=[];
  async function link(target) {
    if(!app)return active.roots({action:'connect',kind:'file',path:target});
    const file=await pickedFile(target);
    handles.push(file);
    app.picked.push(file);
    const result=app.pickRoot('',{kind:'file'});
    assert.equal(app.picked.length,0);
    return result;
  }
  const {roots:[,linked]}=await link(org);
  assert.deepEqual(linked,{id:linked.id,path:app?'Plan.org':org,name:'Plan.org',kind:'file',filename:'Plan.org',format:'org',agenda:true});
  await assert.rejects(link(org),e=>e.status===409);
  await assert.rejects(link(path.join(outside,'file.txt')),e=>e.status===400);
  if(app)app.picked.push(pickedDirectory(outside));
  await assert.rejects(active.roots({action:'connect',path:outside}),e=>e.status===409);
  const id='@'+linked.id+'/Plan.org',doc='document/'+encodeURIComponent(id);
  const sibling=encodeURIComponent('@'+linked.id+'/Other.org');
  const listing=await active.call('documents');
  assert.deepEqual(listing.documents.filter(item=>item.rootId).map(item=>item.id),[id]);
  assert.ok(listing.directories.every(item=>!item.rootId));
  assert.equal((await active.call(doc)).source,source);
  await assert.rejects(active.call('document/'+sibling),e=>e.status===403);
  await assert.rejects(active.call('history/'+sibling),e=>e.status===403);
  await assert.rejects(active.call('create',{rootId:linked.id,title:'Sibling',format:'org'}));
  if(!app)assert.equal((await active.request('/assets-local/'+asset)).status,404);
  const {revision}=await active.call(doc);
  if(!app) {
    const lock=path.join(outside,'.#Plan.org');
    await fs.writeFile(lock,'Emacs');
    await assert.rejects(active.call(doc,{revision,source:changed},'PUT'),e=>e.status===409);
    await fs.unlink(lock);
  }
  const saved=await active.call(doc,{revision,source:changed},'PUT');
  assert.equal(await fs.readFile(org,'utf8'),changed);
  await assert.rejects(active.call(doc,{revision,source},'PUT'),e=>e.status===409);
  const move={id,revision:saved.revision,rootId:''};
  await assert.rejects(active.call('move-document',move));
  const copy=await active.call('move-document',{...move,copyOnly:true});
  assert.equal(copy.source,changed);
  assert.equal(await fs.readFile(path.join(main,'Plan.org'),'utf8'),changed);
  const rich=(await link(borg)).roots[2];
  assert.equal(rich.format,'borg');
  const richPath='document/'+encodeURIComponent('@'+rich.id+'/Rich.borg');
  const original=await active.call(richPath);
  await assert.rejects(uploadImage(active,original.id),/connect its containing folder/);
  assert.deepEqual(await fs.readdir(path.join(main,'assets')),[]);
  assert.deepEqual(await fs.readdir(path.join(outside,'assets')),[asset]);
  original.document.title='Edited';
  await active.call(richPath,original,'PUT');
  assert.equal(JSON.parse(await fs.readFile(borg,'utf8')).title,'Edited');
  if(app){
    app.closeLibrary();
    handles[0].permission='prompt';
  }else await active.close();
  active=await open();
  if(app){
    assert.equal((await active.roots()).roots[1].offline,true);
    assert.equal(handles[0].requests,1);
    await app.pickRoot(linked.id);
    assert.equal(handles[0].requests,2);
  }
  assert.deepEqual((await active.roots()).roots[1],linked);
  const history='history/'+encodeURIComponent(id),{versions}=await active.call(history);
  assert.equal((await active.call(history,{key:versions[0].key})).source,source);
  await active.roots({action:'disconnect',id:linked.id});
  await assert.rejects(active.call(doc),e=>e.status===404);
  assert.equal(await fs.readFile(org,'utf8'),changed);
  assert.equal(await fs.readFile(hidden,'utf8'),'* Private\n');
  assert.deepEqual((await fs.readdir(outside)).sort(),['Other.org','Plan.org','Rich.borg','assets','file.txt']);
});
test('browser connections restore silently by directory identity and regrant from a click',async t=>{
  const dir=await temporary(t),app=await browser(t,dir);
  const main=pickedDirectory(await folder(dir,'Notes')),project=pickedDirectory(await folder(dir,'work/Notes'));
  const child=pickedDirectory(await folder(project.location,'child'));
  await fs.writeFile(path.join(main.location,'own.org'),'* Main\n');
  await fs.writeFile(path.join(project.location,'own.org'),'* Secondary\n');
  const initial=await app.open(main);
  assert.equal((await initial.roots()).roots[0].format,'org');
  await initial.roots({action:'update',id:'',format:'borg'});
  app.picked.push(project);
  const result=app.pickRoot('',{format:'org',agenda:false});
  assert.equal(app.picked.length,0,'picker invoked before yielding user activation');
  const added=(await result).roots[1];
  assert.deepEqual(added,{id:added.id,path:'Notes',name:'Notes',format:'org',agenda:false});
  app.picked.push(project,child,main);
  for(let index=0;index<3;index++)await assert.rejects(app.pickRoot(),e=>e.status===409);
  const list=await initial.call('documents');
  assert.ok(list.documents.some(item=>item.id==='@'+added.id+'/own.org'));
  assert.ok(list.documents.some(item=>item.id==='own.org'));
  const encoded=encodeURIComponent('@'+added.id+'/own.org');
  const original=await initial.call('document/'+encoded);
  const edited='\uFEFF* Revised\r\n';
  await initial.call('document/'+encoded,{revision:original.revision,source:edited},'PUT');
  assert.equal(await fs.readFile(path.join(project.location,'own.org'),'utf8'),edited);
  assert.equal(await fs.readFile(path.join(main.location,'own.org'),'utf8'),'* Main\n');
  await initial.roots({action:'update',id:added.id,name:'Work'});
  app.closeLibrary();
  const separate=await app.open(pickedDirectory(await folder(dir,'personal/Notes')));
  assert.notEqual(separate.config.libraryId,initial.config.libraryId);
  assert.equal((await separate.roots()).roots.length,1);
  project.permission='prompt';
  const reopened=await app.open(pickedDirectory(main.location));
  assert.equal(reopened.config.libraryId,initial.config.libraryId);
  assert.equal((await reopened.roots()).roots[0].format,'borg');
  assert.deepEqual((await reopened.roots()).roots[1],{...added,name:'Work',offline:true});
  await assert.rejects(reopened.call('document/'+encoded),e=>e.status===404);
  assert.equal(project.requests,0);
  const granting=app.pickRoot(added.id);
  assert.equal(project.requests,1,'access requested directly in the click');
  assert.deepEqual((await granting).roots[1],{...added,name:'Work'});
  const history='history/'+encoded;
  const {versions}=await reopened.call(history);
  assert.equal((await reopened.call(history,{key:versions[0].key})).source,original.source);
  const copy=await reopened.call('create',{rootId:added.id,format:'org',directory:'child',title:'Recovered',source:original.source});
  assert.equal(copy.id,'@'+added.id+'/child/Recovered.org');
  assert.equal(await fs.readFile(path.join(child.location,'Recovered.org'),'utf8'),original.source);
  await reopened.roots({action:'disconnect',id:added.id});
  await assert.rejects(reopened.call('document/'+encoded),e=>e.status===404);
  assert.equal((await (await app.open(main)).roots()).roots.length,1);
  assert.deepEqual(await fs.readdir(main.location),['own.org']);
  assert.deepEqual((await fs.readdir(project.location)).sort(),['child','own.org']);
  for(const mode of ['browser','memory']){
    const opened=await app.open(directoryHandle(await folder(dir,mode)),mode);
    assert.equal((await opened.roots()).canConnect,false);
    await assert.rejects(app.pickRoot(),/local folder library/);
    if(mode==='browser'){
      await opened.roots({action:'update',id:'',format:'org'});
      const restored=await app.open(directoryHandle(path.join(dir,mode)),mode);
      assert.equal((await restored.roots()).roots[0].format,'org');
    }
  }
});
