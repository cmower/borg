import React,{useEffect,useId,useRef,useState} from 'react';
import {Archive,ChevronDown,FileText,MoreHorizontal,Search} from 'lucide-react';

export function ArchiveNavigation({documents,currentId,active,busy,onView,onOpen,onActions}) {
  const [expanded,setExpanded]=useState(false),[query,setQuery]=useState('');
  const root=useRef(),toggle=useRef(),search=useRef(),listId=useId();
  const archived=documents.filter(file=>file.archived);
  const visible=archived.filter(file=>(file.title+' '+file.id).toLowerCase().includes(query.trim().toLowerCase()));
  function close(focus=false){setExpanded(false);if(focus)toggle.current?.focus();}
  useEffect(()=>{
    if(!expanded)return;
    const outside=e=>{if(!root.current?.contains(e.target))setExpanded(false);};
    const key=e=>{if(e.key==='Escape'){e.preventDefault();setExpanded(false);toggle.current?.focus();}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('focusin',outside);document.addEventListener('keydown',key);
    search.current?.focus();
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',key);};
  },[expanded]);
  function actions(event,file,atPointer=false){close();onActions(event,file,atPointer);}
  return <div className="archive-navigation" ref={root}>
    <div className="archive-navigation-header">
      <button className={'archive-view-button '+(active?'active':'')} disabled={busy} onClick={()=>{close();onView();}}><Archive size={19}/>Archive{archived.length>0&&<span>{archived.length}</span>}</button>
      <button ref={toggle} className={'archive-list-toggle '+(expanded?'active':'')} aria-label="Archived documents" title={expanded?'Hide archived documents':'Show archived documents'} aria-expanded={expanded} aria-controls={listId} disabled={busy} onClick={()=>{setQuery('');setExpanded(value=>!value);}}><ChevronDown size={16}/></button>
    </div>
    {expanded&&<section id={listId} className="archive-dropdown" role="region" aria-label="Archived documents">
      <div className="archive-dropdown-heading">Archived documents <span>{archived.length}</span></div>
      {archived.length>0&&<label className="archive-filter"><Search size={15}/><input ref={search} aria-label="Find archived document" placeholder="Find an archive…" value={query} onChange={e=>setQuery(e.target.value)}/></label>}
      <div className="archive-dropdown-list">
        {visible.map(file=><div className={'archive-dropdown-row '+(currentId===file.id?'selected':'')} key={file.id} onContextMenu={e=>actions(e,file,true)} onKeyDown={e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))actions(e,file);}}>
          <button className="archive-open" disabled={busy} aria-current={currentId===file.id?'page':undefined} onClick={()=>{close();onOpen(file.id);}}><FileText size={16}/><span><strong>{file.title}</strong><small>{file.id}</small></span></button>
          <button className="archive-actions" disabled={busy} aria-label={'Actions for archived '+file.title} aria-haspopup="menu" onClick={e=>actions(e,file)}><MoreHorizontal size={17}/></button>
        </div>)}
        {!visible.length&&<p>{archived.length?'No matching archives.':'No archived documents yet.'}</p>}
      </div>
    </section>}
  </div>;
}
