import {randomBytes} from 'node:crypto';
import {isOrg,splitDocumentId} from './locations.mjs';

export const connectionError=(message,status=400)=>Object.assign(new Error(message),{status});
export const overlapMessage='This selection overlaps an existing connection. Choose a separate file or folder.';

export function fileDetails(filename) {
  if(!splitDocumentId(filename)||filename.includes('/'))throw connectionError('Choose a .org or .borg document.');
  return {kind:'file',filename,format:isOrg(filename)?'org':'borg'};
}

// Only these three properties are editable. Paths and browser handles come
// exclusively from the platform-specific connection step.
export function rootSettings({name,format,agenda},defaults) {
  if(name===undefined)name=defaults.name;
  if(format===undefined||defaults.kind==='file')format=defaults.format;
  if(agenda===undefined)agenda=defaults.agenda;
  if(typeof name!=='string'||!name.trim()||name.length>255||/[\x00-\x1f]/.test(name))throw connectionError('Enter a folder name.');
  if(!['borg','org'].includes(format)||typeof agenda!=='boolean')throw connectionError('Invalid folder settings.');
  return {name:name.trim(),format,agenda};
}

export function primaryRoot(root,name,path=name) {
  return {id:'',root,path,name,format:'borg',agenda:true};
}

export function describeRoots(roots,canConnect=true) {
  return {canConnect,roots:roots.map(({id,name,path,format,agenda,offline,kind,filename})=>({
    id,name,path,format,agenda,...(kind==='file'?{kind,filename}:{}),...(offline?{offline:true}:{})
  }))};
}

export function changeRoots(roots,body,connected) {
  if(body?.action==='connect'&&connected){
    const id=randomBytes(8).toString('hex');
    return [...roots,{...connected,id,...rootSettings(body,{format:'borg',agenda:true,...connected})}];
  }
  const current=roots.find(root=>root.id===body?.id);
  if(!current)throw connectionError('This file or folder is no longer connected.',404);
  if(body.action==='disconnect'&&current.id)return roots.filter(root=>root!==current);
  if(body.action==='update'){
    const updated={...current,...rootSettings(body,current)};
    return roots.map(root=>root===current?updated:root);
  }
  if(body.action==='reconnect'&&current.id){
    if(current.offline)throw connectionError('This file or folder is unavailable. Check its location and access permissions.',403);
    return roots;
  }
  throw connectionError('Invalid folder action.');
}
