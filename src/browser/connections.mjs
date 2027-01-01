import {changeRoots,connectionError,describeRoots,fileDetails,overlapMessage,primaryRoot} from '../../lib/connections.mjs';
import {connection} from './connection.mjs';
import {mountDirectory} from './filesystem.mjs';

const readLibraries=async()=>await connection('get',undefined,'libraries')||[];
const writeLibraries=items=>connection('set',items,'libraries');
const permission={mode:'readwrite'};

// A name is not a directory identity: two projects can both be called Notes.
async function findLibrary(items,handle) {
  for(const item of items)if(await handle.isSameEntry(item.handle))return item;
}
export async function forgetLibrary(handle) {
  await navigator.locks.request('borg-local-library',async()=>{
    const items=await readLibraries(),forgotten=await findLibrary(items,handle);
    if(forgotten)await writeLibraries(items.filter(item=>item!==forgotten));
    const saved=await connection('get');
    if(saved&&await handle.isSameEntry(saved))await connection('delete');
  });
}
async function metadataDirectory(id) {
  const root=await navigator.storage.getDirectory();
  const metadata=await root.getDirectoryHandle('borg-metadata-v1',{create:true});
  return metadata.getDirectoryHandle(id,{create:true});
}
async function available(handle) {
  try {
    if(await handle.queryPermission(permission)!=='granted')return false;
    // Permission may still be granted for a file or folder that was removed.
    if(handle.kind==='file')await handle.getFile();
    else await handle.entries().next();
    return true;
  } catch {return false;}
}

// The caller owns the origin-wide Web Lock during initialization and updates.
// Never mount paths supplied in a workspace, an archive, or a JSON request.
export async function browserConnections(store,handle,mode) {
  const canConnect=mode==='folder';
  const primary=primaryRoot('/library',handle.name||'Library');
  let items,library,metadata,firstRun=false;
  if(canConnect){
    items=await readLibraries();
    library=await findLibrary(items,handle);
    if(!library) {
      library={id:crypto.randomUUID().replaceAll('-',''),handle,roots:[primary]};
      items.push(library);
      firstRun=true;
    }
    store.metadataRoot='/metadata';
  } else {
    const saved=mode==='browser'&&globalThis.indexedDB?await connection('get',undefined,'browser-settings'):null;
    library={id:mode,roots:[{...primary,...saved}]};
  }
  store.libraryId=library.id;

  async function mount() {
    const mounts=[];
    if(canConnect)mounts.push(['/metadata',()=>metadata??=metadataDirectory(library.id)]);
    const roots=[{...library.roots[0],path:primary.path,root:primary.root}];
    for(const {id,name,format,agenda,handle:entry,kind,filename} of library.roots.slice(1)){
      const mount='/connected/'+id,file=kind==='file';
      const offline=(file?entry.kind!=='file'||entry.name!==filename:entry.kind!=='directory')||!(await available(entry));
      if(!offline)mounts.push([mount,entry]);
      roots.push({id,name,path:entry.name,format,agenda,root:file?mount+'/'+filename:mount,offline,...(file?{kind,filename}:{})});
    }
    store.roots=roots;
    mountDirectory(handle,mounts);
  }
  await mount();
  await store.init();
  if(firstRun){
    primary.format=store.roots[0].format;
    await writeLibraries(items);
  }else store.roots[0].format=library.roots[0].format;

  async function refresh() {
    if(!canConnect)return;
    items=await readLibraries();
    const latest=items.find(item=>item.id===store.libraryId);
    if(!latest)throw connectionError('This library was forgotten in another tab. Reopen the folder.',409);
    library=latest;
    await mount();
  }

  // Invoke directly from the click, before waiting for a Web Lock or storage.
  async function pick(id,kind) {
    if(!canConnect)throw connectionError('Connections require a local folder library.');
    if(!id&&kind==='file'){
      if(!globalThis.showOpenFilePicker)throw connectionError('This browser cannot link individual files.');
      const [file]=await globalThis.showOpenFilePicker({
        id:'borg-file',multiple:false,startIn:'documents',excludeAcceptAllOption:true,
        types:[{description:'Org and Borg documents',accept:{'text/plain':['.org','.borg']}}]
      });
      fileDetails(file.name);
      if(await file.requestPermission(permission)!=='granted')throw connectionError('Allow read and write access to link this file.',403);
      return file;
    }
    if(!id)return globalThis.showDirectoryPicker({id:'borg-connected',mode:'readwrite',startIn:'documents'});
    const found=library.roots.find(item=>item.id===id);
    if(!found)throw connectionError('This file or folder is no longer connected.',404);
    if(await found.handle.requestPermission(permission)!=='granted')throw connectionError('Allow read and write access to reconnect.',403);
    return found.handle;
  }
  async function rootsAPI(method,body,entry) {
    if(method==='GET')return describeRoots(store.roots,canConnect);
    if(!canConnect&&body?.action!=='update')throw connectionError('Folder connections require a local folder library.');
    let connected;
    if(body?.action==='connect'){
      const file=body.kind==='file';
      if(entry?.kind!==(file?'file':'directory')||!(await available(entry)))throw connectionError('Choose a file or folder with read and write access.',403);
      for(const other of [handle,...library.roots.slice(1).map(item=>item.handle)]){
        if(await entry.isSameEntry(other)||(entry.kind==='directory'&&await entry.resolve(other))||
            (other.kind==='directory'&&await other.resolve(entry)))throw connectionError(overlapMessage,409);
      }
      connected={handle:entry,name:entry.name,...(file?fileDetails(entry.name):{})};
    }
    if(body?.action==='reconnect'&&store.roots.find(root=>root.id===body.id)?.offline)throw connectionError('This file or folder is unavailable. Check its location and access permissions.',403);
    const roots=changeRoots(library.roots,body,connected);
    if(roots!==library.roots){
      const next={...library,roots};
      if(canConnect)await writeLibraries(items.map(item=>item===library?next:item));
      else if(mode==='browser'&&globalThis.indexedDB)await connection('set',roots[0],'browser-settings');
      library=next;
      await mount();
    }
    return describeRoots(store.roots,canConnect);
  }
  return {refresh,pick,rootsAPI};
}
