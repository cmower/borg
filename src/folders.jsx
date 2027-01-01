import {LocationTree,pathLabel} from './library-locations';
import {destinations,documentPlace,sameDirectory} from '../lib/destinations.mjs';
import {preferences} from './client.mjs';
import React, {useEffect,useState} from 'react';
import {ChevronRight,ChevronDown,Folder,FolderOpen,FolderPlus,Pencil,Pin,Trash2,X} from 'lucide-react';
import {folderChoices,libraryTree} from '../lib/folders.mjs';

export function FolderLibrary({locations,configure,create,documents,workspace,storageKey,renderFile,createFolder,reveal,showMenu,dropTarget,busy}) {
  const [collapsed,setCollapsed]=useState(new Set()),[pinsFolded,setPinsFolded]=useState(false);
  useEffect(()=>{try{setCollapsed(new Set(JSON.parse(preferences.getItem(storageKey)||'[]')));}catch{setCollapsed(new Set());}},[storageKey]);
  useEffect(()=>{
    if(!reveal)return;
    const {rootId,directory='',folderId}=reveal;
    setCollapsed(old=>{
      const next=new Set(old);
      if(rootId)next.delete('linked');
      let key='path:'+rootId+'/';
      next.delete(key);
      if(directory)for(const part of directory.split('/')){
        next.delete(key+part);key+=part+'/';
      }
      for(let id=folderId;id;id=reveal.folders?.find(f=>f.id===id)?.parentId)next.delete(id);
      if(next.size===old.size)return old;
      try{preferences.setItem(storageKey,JSON.stringify([...next]));}catch{}
      return next;
    });
  },[reveal,storageKey]);
  function toggle(id){setCollapsed(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);try{preferences.setItem(storageKey,JSON.stringify([...next]));}catch{}return next;});}
  const pinned=documents.filter(d=>d.pinned),root=libraryTree(documents.filter(d=>!d.pinned&&!d.rootId&&!d.relative?.includes('/')),workspace);
  function branch(folder){const open=!collapsed.has(folder.id);return <div className="library-folder" key={folder.id}>
    <div data-folder-id={folder.id} className={'folder-row '+(dropTarget?.folderId===folder.id?'folder-drop':'')} onContextMenu={e=>{e.preventDefault();if(!busy)showMenu(e,folder,true);}} onKeyDown={e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();showMenu(e,folder);}}}>
      <button className="folder-toggle" aria-label={(open?'Collapse folder ':'Expand folder ')+folder.name} aria-expanded={open} title={folder.name} onClick={()=>toggle(folder.id)}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>} {open?<FolderOpen size={16}/>:<Folder size={16}/>}<span>{folder.name}</span></button>
      <button className="folder-action" disabled={busy} title="New subfolder" aria-label={'New subfolder in '+folder.name} onClick={()=>createFolder(folder.id)}><FolderPlus size={14}/></button>
      <button className="folder-action" disabled={busy} title="Folder actions" aria-label={'Actions for folder '+folder.name} aria-haspopup="menu" onClick={e=>showMenu(e,folder)}><Pencil size={13}/></button>
    </div>
    {open&&<div className="folder-children">{folder.folders.map(branch)}{folder.documents.map(file=>renderFile(file))}{!folder.folders.length&&!folder.documents.length&&<span className="folder-empty">Drop documents here</span>}</div>}
  </div>;}
  return <>
    {pinned.length>0&&<div className="pinned-files"><button className="file-group-label pin-toggle" aria-expanded={!pinsFolded} onClick={()=>setPinsFolded(v=>!v)}>{pinsFolded?<ChevronRight size={12}/>:<ChevronDown size={12}/>}<Pin size={12}/>Pinned ({pinned.length})</button>{!pinsFolded&&<div className="pinned-list">{pinned.map(file=>renderFile(file,'pin-'))}</div>}</div>}
    <div className="file-list">
    <LocationTree createFolder={createFolder} dropTarget={dropTarget} items={documents} locations={locations} renderFile={renderFile} configure={configure} create={create} busy={busy} collapsed={collapsed} toggle={toggle}>
    {root.folders.map(branch)}{root.documents.filter(d=>!d.pinned).map(file=>renderFile(file))}
    {!root.documents.length&&!root.folders.length&&!locations.directories.some(d=>!d.rootId)&&<span className="folder-empty">No documents yet</span>}
    </LocationTree>
  </div></>;
}

export function FolderDialog({folder,parentId='',folders,close,save,remove,initialDeleting=false}) {
  const [name,setName]=useState(folder?.name||''),[parent,setParent]=useState(folder?.parentId||parentId),[saving,setSaving]=useState(false),[error,setError]=useState(''),[deleting,setDeleting]=useState(initialDeleting);
  async function submit(e){e.preventDefault();setSaving(true);setError('');try{if(deleting)await remove(folder.id);else await save({id:folder?.id||crypto.randomUUID(),name:name.trim(),parentId:parent});close();}catch(e){setError(e.message);}finally{setSaving(false);}}
  function cancel(){if(deleting){setDeleting(false);setError('');}else close();}
  const destination=folder?.parentId?folderChoices(folders).find(f=>f.id===folder.parentId)?.path||'its parent folder':'All documents';
  const nameCollision=folder&&folders.some(child=>child.parentId===folder.id&&folders.some(peer=>peer.parentId===folder.parentId&&peer.id!==folder.id&&peer.name.toLowerCase()===child.name.toLowerCase()));
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!saving)cancel();}}><form className="modal" role="dialog" aria-modal="true" aria-labelledby="folder-dialog-title" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!saving)cancel();}}>
    <button className="modal-close" type="button" aria-label="Close folder dialog" disabled={saving} onClick={close}><X/></button><h2 id="folder-dialog-title">{deleting?'Delete folder?':folder?'Edit folder':'New folder'}</h2>
    {deleting?<><p>Delete “{folder.name}”?</p><p>Its documents and subfolders will move to <strong>{destination}</strong>. All document contents are kept.</p>{nameCollision&&<p className="small muted">Subfolders with matching names are kept separately with a number added.</p>}<p className="small muted">You can undo this until the next change to your folder layout, document order, or pins.</p></>:<>
    <label>Folder name<input autoFocus required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>Inside<select aria-label="Parent folder" value={parent} onChange={e=>setParent(e.target.value)}><option value="">All documents</option>{folderChoices(folders,folder?.id).map(f=><option value={f.id} key={f.id}>{f.path}</option>)}</select></label>
    </>}
    {error&&<p role="alert" className="dialog-error">{error}</p>}<div className="dialog-actions">{folder&&!deleting&&<button className="folder-delete" type="button" disabled={saving} onClick={()=>{setError('');setDeleting(true);}}><Trash2 size={15}/> Delete folder…</button>}<button type="button" disabled={saving} onClick={cancel}>Cancel</button><button className={deleting?'danger-primary':'primary'} disabled={saving||(!deleting&&!name.trim())}>{saving?'Saving…':deleting?'Delete folder':folder?'Save folder':'Create folder'}</button></div>
  </form></div>;
}

export function MoveDocumentDialog({file,initial,locations,workspace,close,save}) {
  const from=documentPlace(file.id,workspace);
  const copy=locations.roots.some(r=>r.id===from.rootId&&r.kind==='file');
  const choices=destinations(locations,workspace);
  const choicesByRoot=new Map();
  for(const choice of choices){
    const {rootId}=choice.place;
    if(!choicesByRoot.has(rootId))choicesByRoot.set(rootId,[]);
    choicesByRoot.get(rootId).push(choice);
  }
  const key=place=>JSON.stringify([place.rootId,place.directory,place.folderId]);
  const [selection,setSelection]=useState(key(initial||(copy?choices[0].place:from)));
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const destination=choices.find(c=>key(c.place)===selection)?.place;
  const physical=destination&&!sameDirectory(from,destination);
  const unchanged=!destination||selection===key(from);
  async function submit(event){
    event.preventDefault();
    if(saving||unchanged)return;
    setSaving(true);setError('');
    try{await save(file,destination,copy);close();}
    catch(e){setError(e.message);}finally{setSaving(false);}
  }
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!saving)close();}}>
    <form className="modal location-modal" role="dialog" aria-modal="true" aria-labelledby="move-document-title" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!saving)close();}}>
      <button type="button" className="modal-close" aria-label="Close move dialog" disabled={saving} onClick={close}><X/></button>
      <h2 id="move-document-title">{copy?'Copy document':'Move document'}</h2>
      <p>{pathLabel(file.id,locations.roots)}</p>
      <label>Destination folder<select autoFocus value={selection} disabled={saving} onChange={e=>{setSelection(e.target.value);setError('');}}>
        {[...choicesByRoot].map(([id,group])=><optgroup key={id} label={group[0].group}>{group.map(c=><option key={key(c.place)} value={key(c.place)}>{c.label}</option>)}</optgroup>)}
      </select></label>
      {physical&&<p className="small muted">{copy?'The linked file will stay in its original location.':'This moves the file on disk. Links using its old path may need updating.'} {destination.folderId?'Borg folders organise files in the main folder.':''}</p>}
      {!physical&&!unchanged&&<p className="small muted">This changes where the document appears in Borg. Its file stays in the main folder.</p>}
      {error&&<p role="alert" className="dialog-error">{error}</p>}
      <div className="dialog-actions"><button type="button" disabled={saving} onClick={close}>Cancel</button>
        <button className="primary" disabled={saving||unchanged}>{copy?saving?'Copying…':'Copy document':saving?'Moving…':'Move document'}</button>
      </div>
    </form>
  </div>;
}
