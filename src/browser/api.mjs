import {Buffer} from 'buffer';
import {Store} from '../../lib/store.mjs';
import {newDocument,flatten} from '../../lib/model.mjs';
import {captureTask} from '../../lib/quick-task.mjs';
import {moveSection,undoSectionMove} from '../../lib/move-section.mjs';
import {exportArchive,importArchive,archiveLimits} from '../../lib/archive.mjs';
import {searchStore} from '../../lib/search.mjs';
import {visitBody} from '../../lib/references.mjs';
import fs,{mountDirectory} from './filesystem.mjs';
import {assetURL,rememberImage,resetLibrary,setLocalHandler} from '../client.mjs';
import packageInfo from '../../package.json';

let session=0;
export function closeLibrary() {
  session++;
  mountDirectory(null);
  resetLibrary();
}
export async function openLibrary(handle, {locks=globalThis.navigator.locks}={}) {
  const openedSession=++session;
  const store=new Store('/library');
  // Serialize all access across this origin's tabs, including initialization.
  const locked=fn=>locks.request('borg-local-library',fn);
  await locked(async()=>{mountDirectory(handle);await store.init();});
  async function withImages(value) {
    if(value?.document) for(const section of flatten(value.document.sections)) {
      const pending=[]; visitBody(section.body,node=>{
        if(node.type==='image'&&!assetURL(node.attrs.src))pending.push((async()=>{
          const src=node.attrs.src,name=src.slice('/assets-local/'.length);
          if(!/^\/assets-local\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(src))return;
          try {const data=await fs.readFile('/library/assets/'+name);rememberImage(src,new Blob([data],{type:{png:'image/png',jpg:'image/jpeg',gif:'image/gif',webp:'image/webp'}[name.split('.').at(-1)]}));}catch{/* A missing image never prevents editing its document. */}
        })());
      }); await Promise.all(pending);
    }
    return value;
  }
  async function route(url,options={}) {
    const parsed=new URL(url,'https://borg.invalid'),path=parsed.pathname,method=options.method||'GET';
    const body=typeof options.body==='string'?JSON.parse(options.body):{};
    if(path==='/api/config')return {root:handle.name,token:'local-files',version:packageInfo.version+' · browser edition',browser:true};
    if(path==='/api/documents'&&method==='GET')return store.serial(()=>store.list());
    if(path==='/api/documents'&&method==='POST') {
      const document=body.document||newDocument(body.title||'Untitled');
      const slug=String(document.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,60).replace(/^-|-$/g,'')||'document';
      const id=slug+'-'+crypto.randomUUID().slice(0,8)+'.borg';return withImages({...await store.save(id,document,null),document});
    }
    if(path.startsWith('/api/document/')) {
      const id=decodeURIComponent(path.slice('/api/document/'.length));
      if(method==='GET')return withImages(await store.serial(()=>store.read(id)));
      if(method==='PUT')return store.save(id,body.document,body.revision);
      if(method==='DELETE')return store.trash(id,body.revision);
    }
    if(path==='/api/workspace'&&method==='PUT')return store.saveWorkspace(body.workspace,body.revision);
    if(path==='/api/search')return store.serial(()=>searchStore(store,parsed.searchParams.get('q')||''));
    if((path==='/api/library.zip'||path==='/api/library.org.zip')&&method==='GET'){
      const org=path==='/api/library.org.zip';
      return new Response(await store.serial(()=>exportArchive(store,{org})),{headers:{'Content-Type':'application/zip'}});
    }
    if(path==='/api/import/zip'&&method==='POST') {
      if(!(options.body instanceof Blob)||options.body.size>archiveLimits.upload)throw new Error('ZIP files must be smaller than 64 MB.');
      return importArchive(store,new Uint8Array(await options.body.arrayBuffer()));
    }
    if(path==='/api/images'&&method==='POST') {
      const file=options.body;if(!(file instanceof Blob)||file.size>12*1024*1024)throw new Error('Images must be smaller than 12 MB.');
      const result=await store.image(Buffer.from(await file.arrayBuffer()),file.type);rememberImage(result.src,file);return result;
    }
    if(path==='/api/tasks/quick'&&method==='POST')return withImages(await captureTask(store,body));
    if(path==='/api/tasks/batch'&&method==='POST')return store.batchTasks(body.groups,body.status);
    if(path==='/api/sections/move'&&method==='POST'){const result=await moveSection(store,body);await withImages(result.destination);return result;}
    if(path==='/api/sections/undo'&&method==='POST'){const result=await undoSectionMove(store,body.token);await withImages(result.source);return result;}
    if(path.startsWith('/api/archive/')&&method==='POST')return withImages(await store.setArchived(decodeURIComponent(path.slice('/api/archive/'.length)),body.archived,body.revision));
    if(path==='/api/trash'&&method==='GET')return store.listTrash();
    if(path==='/api/trash/batch'&&method==='DELETE')return store.purgeBatch(body.ids,body.confirm);
    if(path.startsWith('/api/trash/')) {
      const id=decodeURIComponent(path.slice('/api/trash/'.length));
      if(method==='POST')return withImages(await store.restore(id));
      if(method==='DELETE')return store.purge(id,body.confirm);
    }
    if(path==='/api/code/capabilities'||path==='/api/code/refresh')return {browser:true};
    throw Object.assign(new Error('This action requires the installed version of Borg.'),{status:400});
  }
  const handler=(url,options)=>locked(async()=>{
    try {if(openedSession!==session)throw Object.assign(new Error('This folder connection has been replaced. Reopen your document.'),{status:409});const value=await route(url,options);return value instanceof Response?value:Response.json(value);}
    catch(e){return Response.json({error:e.message||'Could not access this folder.'},{status:e.status||500});}
  });
  setLocalHandler(handler);
  return handler;
}
