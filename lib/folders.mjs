// Workspace folders use stable IDs so reorganising a library never breaks links.
export function validateFolders(value) {
  const fail=()=>{throw Object.assign(new Error('Invalid folders. Use unique names within each parent and nest up to 16 levels.'),{status:400});};
  const folders=value.folders??[], assignments=value.documentFolders??{};
  if(!Array.isArray(folders)||folders.length>2000||!assignments||typeof assignments!=='object'||Array.isArray(assignments)||Object.keys(assignments).length>20000)fail();
  const byId=new Map(),names=new Set();
  for(const f of folders){
    if(!f||typeof f.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(f.id)||byId.has(f.id)||typeof f.name!=='string'||!f.name.trim()||f.name!==f.name.trim()||f.name.length>100||/[\\/\u0000-\u001f]/.test(f.name)||typeof f.parentId!=='string')fail();
    const key=JSON.stringify([f.parentId,f.name.toLowerCase()]);if(names.has(key))fail();names.add(key);byId.set(f.id,f);
  }
  for(const f of folders){let current=f,depth=0;const seen=new Set();while(current){if(++depth>16||seen.has(current.id))fail();seen.add(current.id);if(current.parentId&&!byId.has(current.parentId))fail();current=byId.get(current.parentId);}}
  for(const [id,folder] of Object.entries(assignments))if(!/^[a-zA-Z0-9][a-zA-Z0-9 _./-]*\.borg$/.test(id)||id.split('/').some(p=>!p||p.startsWith('.'))||!byId.has(folder))fail();
  return {folders:folders.map(({id,name,parentId})=>({id,name,parentId})),documentFolders:{...assignments}};
}

export function folderPath(folders,id) {
  const byId=new Map(folders.map(f=>[f.id,f])),parts=[],seen=new Set();
  while(id&&byId.has(id)&&!seen.has(id)){seen.add(id);const f=byId.get(id);parts.unshift(f.name);id=f.parentId;}
  return parts.join(' / ');
}
export function removeWorkspaceFolder(workspace,id) {
  validateFolders(workspace);
  const current=workspace.folders||[],removed=current.find(folder=>folder.id===id);
  if(!removed)throw new Error('This folder no longer exists. Refresh and try again.');
  const names=new Set(current.filter(folder=>folder.parentId===removed.parentId&&folder.id!==id).map(folder=>folder.name.toLowerCase()));
  const folders=current.filter(folder=>folder.id!==id).map(folder=>{
    if(folder.parentId!==id)return {...folder};
    // Preserve both branches if a promoted subfolder has a sibling namesake.
    let name=folder.name,n=2;
    while(names.has(name.toLowerCase())){const suffix=` (${n++})`;name=folder.name.slice(0,100-suffix.length).trimEnd()+suffix;}
    names.add(name.toLowerCase());return {...folder,name,parentId:removed.parentId};
  });
  const documentFolders={...(workspace.documentFolders||{})};
  for(const [documentId,folderId] of Object.entries(documentFolders))if(folderId===id){if(removed.parentId)documentFolders[documentId]=removed.parentId;else delete documentFolders[documentId];}
  const next={...workspace,folders,documentFolders};validateFolders(next);return next;
}
export function folderChoices(folders,excluding='') {
  const result=[];
  function walk(parentId='',depth=0){folders.filter(f=>f.parentId===parentId&&f.id!==excluding).sort((a,b)=>a.name.localeCompare(b.name)).forEach(f=>{result.push({...f,depth,path:folderPath(folders,f.id)});walk(f.id,depth+1);});}
  walk();return result;
}
export function libraryTree(documents,workspace={}) {
  const root={id:'',name:'All documents',folders:[],documents:[]}, byId=new Map([['',root]]);
  for(const folder of workspace.folders||[])byId.set(folder.id,{...folder,folders:[],documents:[]});
  for(const folder of workspace.folders||[])(byId.get(folder.parentId)||root).folders.push(byId.get(folder.id));
  for(const doc of documents)(byId.get(workspace.documentFolders?.[doc.id])||root).documents.push(doc);
  for(const folder of byId.values())folder.folders.sort((a,b)=>a.name.localeCompare(b.name));
  return root;
}

export function mergeFolderWorkspace(current,imported,remapDocument,makeId) {
  const folders=[...(current.folders||[])],documentFolders={...(current.documentFolders||{})},ids=new Map([['','']]);
  for(const folder of folderChoices(imported.folders||[])){
    const parentId=ids.get(folder.parentId),existing=folders.find(f=>f.parentId===parentId&&f.name.toLowerCase()===folder.name.toLowerCase());
    const id=existing?.id||makeId();if(!existing)folders.push({id,name:folder.name,parentId});ids.set(folder.id,id);
  }
  for(const [docId,folderId] of Object.entries(imported.documentFolders||{})){const id=remapDocument(docId);if(id)documentFolders[id]=ids.get(folderId);}
  return {folders,documentFolders};
}
