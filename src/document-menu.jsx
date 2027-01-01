import {isOrg} from '../lib/locations.mjs';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FileText, Pencil, Copy, Download, Trash2, RotateCcw, X, Pin, PinOff, ArrowUp, ArrowDown, FolderInput, Archive, ArchiveRestore, FolderPlus, Plus, Settings2 } from 'lucide-react';

export function DocumentMenu({ menu, close, action, folderActions }) {
  const ref = useRef();
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });
  useLayoutEffect(() => {
    const box = ref.current.getBoundingClientRect();
    setPosition({ left: Math.max(8, Math.min(menu.x, innerWidth - box.width - 8)), top: Math.max(8, Math.min(menu.y, innerHeight - box.height - 8)) });
    ref.current.querySelector('button')?.focus();
  }, [menu]);
  useEffect(() => {
    const outside = event => { if (!ref.current?.contains(event.target)) close(false); };
    const dismiss = event => { if (event.target !== ref.current) close(false); };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', dismiss); window.removeEventListener('scroll', dismiss, true); };
  }, [close]);
  function key(event) {
    const buttons = [...ref.current.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'Tab') close(false);
    else if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  }
  return <div ref={ref} className="document-menu" role="menu" aria-label={`Actions for ${menu.file.title}`} style={position} onKeyDown={key} onContextMenu={e=>e.preventDefault()}>
    <div className="menu-document-title">{menu.file.title}</div>
    {(folderActions?[["new","New document here",Plus],["subfolder","New subfolder",FolderPlus],["edit","Rename or move folder…",Pencil],["delete","Delete folder…",Trash2]]:[
      ["open","Open",FileText],["pin",menu.file.pinned?'Unpin':'Pin document',menu.file.pinned?PinOff:Pin],
      ["up","Move up",ArrowUp],["down","Move down",ArrowDown],
      ["folder",menu.single?'Copy to folder…':'Move to folder…',FolderInput],
      ["rename","Rename…",Pencil],menu.single?["configure","Link settings…",Settings2]:["duplicate","Duplicate",Copy],
      ["export","Export .borg",Download],["org","Export .org",Download],["pdf","Export PDF…",Download],
      ["archive",menu.file.archived?"Restore from Archive":"Archive document",menu.file.archived?ArchiveRestore:Archive],["trash","Move to Trash",Trash2]
    ].filter(([id])=>{
      if((isOrg(menu.file.id)||menu.file.rootId)&&["trash","archive"].includes(id))return false;
      if(menu.single&&!menu.file.pinned&&["up","down"].includes(id))return false;
      return !menu.file.archived||!["pin","up","down","folder","rename"].includes(id);
    })).map(([id,label,Icon])=><button role="menuitem" className={id==='trash'?'menu-danger':''} key={id} onClick={()=>action(id,menu.file)}><Icon size={17}/>{label}</button>)}
  </div>;
}

export function RenameDialog({ file, close, save }) {
  const [title,setTitle]=useState(file.title), [saving,setSaving]=useState(false), [error,setError]=useState('');
  const input=useRef();
  useEffect(()=>{input.current?.select();},[]);
  async function submit(event) {
    event.preventDefault(); if(!title.trim())return;
    setSaving(true);setError('');
    try { await save(file.id,title.trim()); close(); }
    catch(e) { setError(e.message); }
    finally { setSaving(false); }
  }
  return <div className="modal-backdrop" onClick={()=>{if(!saving)close();}}><form className="modal" role="dialog" aria-modal="true" aria-labelledby="rename-title" onClick={e=>e.stopPropagation()} onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!saving)close();}}>
    <button type="button" className="modal-close" aria-label="Cancel rename" disabled={saving} onClick={close}><X/></button>
    <h2 id="rename-title">Rename document</h2>
    <label>Document name<input ref={input} autoFocus value={title} maxLength={300} disabled={saving} onChange={e=>setTitle(e.target.value)}/></label>
    {error&&<p className="dialog-error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" disabled={saving} onClick={close}>Cancel</button><button className="primary" disabled={saving||!title.trim()}>{saving?'Saving…':'Rename'}</button></div>
  </form></div>;
}

export function TrashView({ entries, errors, restore, remove, busy, loading, query }) {
  const [selected,setSelected]=useState([]);
  useEffect(()=>setSelected(old=>old.filter(id=>entries.some(e=>e.trashId===id))),[entries]);
  useEffect(()=>setSelected([]),[query]);
  const visible=entries.filter(e=>(e.title+' '+e.originalId).toLowerCase().includes(query.toLowerCase()));
  return <main className="agenda trash-view"><div className="agenda-heading"><div><div className="eyebrow">ROOM TO CHANGE YOUR MIND</div><h1>Trash<span>.</span></h1><p>Restore a document, or delete it permanently.</p></div></div>
    {errors.length>0&&<p className="dialog-error" role="alert">Some entries could not be read. Their files are untouched.</p>}
    {visible.length>0&&!loading&&<div className="batch-toolbar"><label><input type="checkbox" aria-label="Select all visible trash" disabled={busy} checked={visible.every(e=>selected.includes(e.trashId))} ref={el=>{if(el)el.indeterminate=visible.some(e=>selected.includes(e.trashId))&&!visible.every(e=>selected.includes(e.trashId));}} onChange={e=>setSelected(e.target.checked?visible.map(e=>e.trashId):[])}/>Select all</label><span>{selected.length} selected</span>{selected.length>0&&<><button disabled={busy} onClick={()=>setSelected([])}>Clear</button><button className="danger-primary" disabled={busy} onClick={()=>remove(entries.filter(e=>selected.includes(e.trashId)))}>Delete selected permanently</button></>}</div>}
    {loading?<p role="status">Loading Trash…</p>:visible.length?visible.map(entry=><div className="trash-row" key={entry.trashId}><input type="checkbox" aria-label={"Select trash "+entry.title} disabled={busy} checked={selected.includes(entry.trashId)} onChange={e=>setSelected(old=>e.target.checked?[...old,entry.trashId]:old.filter(id=>id!==entry.trashId))}/><FileText size={22}/><div><strong>{entry.title}</strong><span>{entry.originalId}</span><small>Moved to Trash {new Date(entry.deletedAt).toLocaleString()}</small></div><button className="primary" disabled={busy} onClick={()=>restore(entry.trashId)}><RotateCcw size={16}/>Restore</button><button className="delete-permanently" disabled={busy} onClick={()=>remove(entry)}><Trash2 size={16}/>Delete permanently</button></div>):<div className="empty"><Trash2 size={36}/><h2>{query?'No matching documents.':'Nothing in Trash.'}</h2><p>Use a document’s menu to move it here.</p></div>}
  </main>;
}

export function DeleteDocumentDialog({entry,close,remove}) {
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const entries=Array.isArray(entry)?entry:[entry];
  async function submit(event){event.preventDefault();setSaving(true);try{await remove(entry);close();}catch(e){setError(e.message);}finally{setSaving(false);}}
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!saving)close();}}><form className="modal delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-document-title" aria-describedby="delete-document-description" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!saving)close();}}>
    <h2 id="delete-document-title">Delete permanently?</h2><p id="delete-document-description">{entries.length===1?'“'+entries[0].title+'”':entries.length+' selected documents'} and {entries.length===1?'its':'their'} saved history will be deleted. This cannot be undone. Shared images are kept.</p>
    {error&&<p role="alert" className="dialog-error">{error}</p>}<div className="dialog-actions"><button autoFocus type="button" disabled={saving} onClick={close}>Cancel</button><button className="danger-primary" disabled={saving}>{saving?'Deleting…':'Delete permanently'}</button></div>
  </form></div>;
}
