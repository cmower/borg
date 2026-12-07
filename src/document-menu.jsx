import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FileText, Pencil, Copy, Download, Trash2, RotateCcw, X } from 'lucide-react';

export function DocumentMenu({ menu, close, action }) {
  const ref = useRef();
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });
  useLayoutEffect(() => {
    const box = ref.current.getBoundingClientRect();
    setPosition({ left: Math.max(8, Math.min(menu.x, innerWidth - box.width - 8)), top: Math.max(8, Math.min(menu.y, innerHeight - box.height - 8)) });
    ref.current.querySelector('button')?.focus();
  }, [menu]);
  useEffect(() => {
    const outside = event => { if (!ref.current?.contains(event.target)) close(false); };
    const dismiss = () => close(false);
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
    {[["open","Open",FileText],["rename","Rename…",Pencil],["duplicate","Duplicate",Copy],["export","Export .borg",Download],["trash","Move to Trash",Trash2]].map(([id,label,Icon])=><button role="menuitem" className={id==='trash'?'menu-danger':''} key={id} onClick={()=>action(id,menu.file)}><Icon size={17}/>{label}</button>)}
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

export function TrashView({ entries, errors, restore, busy, loading, query }) {
  const visible=entries.filter(e=>(e.title+' '+e.originalId).toLowerCase().includes(query.toLowerCase()));
  return <main className="agenda trash-view"><div className="agenda-heading"><div><div className="eyebrow">ROOM TO CHANGE YOUR MIND</div><h1>Trash<span>.</span></h1><p>Deleted documents stay here until you restore them.</p></div></div>
    {errors.length>0&&<p className="dialog-error" role="alert">Some entries could not be read. Their files are untouched.</p>}
    {loading?<p role="status">Loading Trash…</p>:visible.length?visible.map(entry=><div className="trash-row" key={entry.trashId}><FileText size={22}/><div><strong>{entry.title}</strong><span>{entry.originalId}</span><small>Moved to Trash {new Date(entry.deletedAt).toLocaleString()}</small></div><button className="primary" disabled={busy} onClick={()=>restore(entry.trashId)}><RotateCcw size={16}/>Restore</button></div>):<div className="empty"><Trash2 size={36}/><h2>{query?'No matching documents.':'Nothing in Trash.'}</h2><p>Use a document’s menu to move it here.</p></div>}
  </main>;
}
