import {parentFolder,splitDocumentId} from './locations.mjs';
import {folderChoices} from './folders.mjs';

// Only top-level files in the main library can have a virtual Borg folder.
// Keep the three ids separate even if folder names happen to be identical.
export function documentPlace(id,workspace) {
  const {rootId,relative}=splitDocumentId(id);
  const directory=parentFolder(relative);
  return {rootId,directory,folderId:rootId||directory?'':workspace.documentFolders?.[id]||''};
}

export function sameDirectory(a,b){
  return a.rootId===b.rootId&&a.directory===b.directory;
}

export function destinations(locations,workspace){
  const result=[];
  for(const root of locations.roots){
    if(root.offline||root.kind==='file')continue;
    const group=root.id?root.name+' · Linked':root.name+' · Main';
    const add=(directory,folderId,label)=>result.push({group,label,place:{rootId:root.id,directory,folderId}});
    add('','',root.name);
    const directories=locations.directories.filter(d=>d.rootId===root.id).map(d=>d.relative).sort((a,b)=>a.localeCompare(b));
    for(const path of directories)add(path,'',root.name+' / '+path.split('/').join(' / '));
    if(!root.id)for(const folder of folderChoices(workspace.folders||[])){
      add('',folder.id,root.name+' / '+folder.path+' · Borg folder');
    }
  }
  return result;
}
