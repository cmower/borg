import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen, CalendarDays, Search, Plus, ChevronRight, ChevronDown, FileText, PanelLeftClose, PanelLeftOpen, Settings2, Check, CheckCheck, Circle, X, Download, Upload, FolderOpen, ArrowUp, ArrowDown, IndentIncrease, IndentDecrease, Trash2, HelpCircle, ChevronsUpDown, Undo2 } from 'lucide-react';
import { RichEditor, Toolbar } from './editor';
import { ImportDialog } from './importer';
import './styles.css';

const emptyBody = () => ({ type:'doc', content:[{type:'paragraph'}] });
const makeSection = () => ({ id:crypto.randomUUID(), title:'Untitled section', status:'', priority:'', deadline:'', scheduled:'', tags:[], collapsed:false, body:emptyBody(), children:[] });
const flatten = (items, depth=0, parent=null) => items.flatMap(s=>[{...s,depth,parent},...flatten(s.children,depth+1,s.id)]);
function mapSections(items,id,fn) { return items.flatMap(s => s.id === id ? fn(s) : [{...s,children:mapSections(s.children,id,fn)}]); }
function locate(items,id,parent=null) { for (let i=0;i<items.length;i++) { if(items[i].id===id) return {items,index:i,parent}; const found=locate(items[i].children,id,items[i]); if(found) return found; } }
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const prettyDate = d => d ? new Date(d+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short'}) : '';
const taskDate = t => [t.deadline,t.scheduled].filter(Boolean).sort()[0] || '';
function download(name, value) { const url = URL.createObjectURL(new Blob([JSON.stringify(value)],{type:'application/json'})); const a = document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); }

function App() {
  const [config,setConfig] = useState(null), [library,setLibrary] = useState([]), [fileErrors,setFileErrors] = useState([]), [current,setCurrent] = useState(null);
  const [view,setView] = useState('documents'), [query,setQuery] = useState(''), [status,setStatus] = useState('Loading…'), [error,setError] = useState('');
  const [editor,setEditor] = useState(null), [sidebar,setSidebar] = useState(true), [help,setHelp] = useState(false), [epoch,setEpoch] = useState(0), [scope,setScope] = useState('week');
  const [taskFilter,setTaskFilter] = useState('all'), [undo,setUndo] = useState(null), [busy,setBusy] = useState(false), [newTitle,setNewTitle] = useState(null), [importing,setImporting] = useState(false);
  const state = useRef(null), dirty = useRef(false), generation = useRef(0), pending = useRef(null), timer = useRef(), configRef = useRef(), importPicker = useRef();
  configRef.current = config;
  const draftKey = id => "borg-draft:" + (configRef.current?.root || "") + ":" + id;
  const api = async (url, options = {}) => {
    const res = await fetch(url,{...options,headers:{'Content-Type':'application/json','X-Borg-Token':configRef.current?.token || '',...options.headers}});
    const value = await res.json(); if(!res.ok) throw Object.assign(new Error(value.error),{status:res.status}); return value;
  };
  async function refresh() { const result = await api('/api/documents'); setLibrary(result.documents); setFileErrors(result.errors); }
  function apply(value) { state.current=value; setCurrent(value); }
  async function flush() {
    clearTimeout(timer.current);
    if(pending.current) { await pending.current; if(dirty.current) return flush(); return; }
    if(!dirty.current || !state.current) return;
    pending.current=(async()=>{
      while(dirty.current) {
        const snapshot=state.current, gen=generation.current; setStatus('Saving…');
        try {
          const result=await api('/api/document/'+encodeURIComponent(snapshot.id),{method:'PUT',body:JSON.stringify({document:snapshot.document,revision:snapshot.revision})});
          apply({...state.current,revision:result.revision});
          if(gen===generation.current) { dirty.current=false; localStorage.removeItem(draftKey(snapshot.id)); }
          if(dirty.current) { try { localStorage.setItem(draftKey(snapshot.id),JSON.stringify(state.current)); } catch {} }
          setStatus(dirty.current?'Saving…':'Saved locally');
        } catch(e) { setStatus(e.status===409?'Conflict — edits kept':'Not saved'); setError(e.message); throw e; }
      }
      await refresh();
    })();
    try { await pending.current; } finally { pending.current=null; }
    if(dirty.current) return flush();
  }
  function change(fn) {
    if(!state.current) return;
    const next={...state.current,document:fn(structuredClone(state.current.document))}; apply(next); dirty.current=true; generation.current++; setStatus('Unsaved changes');
    try { localStorage.setItem(draftKey(next.id),JSON.stringify(next)); } catch { setError('Browser recovery storage is full. Keep Borg open until “Saved locally” appears.'); }
    clearTimeout(timer.current); timer.current=setTimeout(()=>flush().catch(()=>{}),650);
  }
  const updateSection = (id,patch) => change(doc=>({...doc,sections:mapSections(doc.sections,id,s=>[{...s,...patch}])}));
  async function openDocument(id,sectionId) {
    setBusy(true);
    try {
      await flush(); const next=await api('/api/document/'+encodeURIComponent(id));
      const cached=localStorage.getItem(draftKey(id));
      if(cached) { try { const draft=JSON.parse(cached); if(window.confirm('Recover unsaved edits for this document? Cancel opens the saved disk version.')) { next.document=draft.document; next.revision=draft.revision; dirty.current=true; setStatus('Recovered edits'); } else { localStorage.removeItem(draftKey(id)); } } catch {} }
      apply(next); setEpoch(n=>n+1); setEditor(null); setView('documents'); setStatus(dirty.current?'Recovered edits':'Saved locally'); setUndo(null);
      if(sectionId) { change(doc=>({...doc,sections:mapSections(doc.sections,sectionId,s=>[{...s,collapsed:false}])})); change(doc=>{ const found=locate(doc.sections,sectionId); let parent=found?.parent; while(parent) { parent.collapsed=false; parent=locate(doc.sections,parent.id)?.parent; } return doc; }); setTimeout(()=>document.getElementById('section-'+sectionId)?.scrollIntoView({behavior:'smooth',block:'center'}),100); }
      else if(dirty.current) timer.current=setTimeout(()=>flush().catch(()=>{}),650);
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  useEffect(()=>{
    (async()=>{ try { const c=await api('/api/config'); configRef.current=c; setConfig(c); const result=await api('/api/documents'); setLibrary(result.documents); setFileErrors(result.errors); if(result.documents.length) await openDocument(result.documents[0].id); else setStatus('Ready'); } catch(e) { setError(e.message); setStatus('Disconnected'); } })();
    const unload=e=>{ if(dirty.current || pending.current) { e.preventDefault(); e.returnValue=''; } };
    window.addEventListener('beforeunload',unload); return ()=>window.removeEventListener('beforeunload',unload);
  },[]);
  useEffect(()=>{ const key=e=>{ if((e.ctrlKey||e.metaKey)&&e.key==='s') { e.preventDefault(); flush().catch(()=>{}); } if((e.ctrlKey||e.metaKey)&&e.key==='k' && editor && !editor.isDestroyed) { e.preventDefault(); document.querySelector('[aria-label="Add link"]')?.click(); } }; window.addEventListener('keydown',key); return ()=>window.removeEventListener('keydown',key); });
  useEffect(()=>{ const focus=()=>{ if(!dirty.current && !pending.current) refresh().catch(()=>{}); }; window.addEventListener('focus',focus); return ()=>window.removeEventListener('focus',focus); },[]);
  async function createDocument(title,doc) {
    setBusy(true); try { await flush(); const next=await api('/api/documents',{method:'POST',body:JSON.stringify(doc?{document:doc}:{title})}); apply(next); setView('documents'); setEpoch(n=>n+1); setEditor(null); setStatus('Saved locally'); setNewTitle(null); await refresh(); return next; } catch(e) { setError(e.message); return null; } finally { setBusy(false); }
  }
  async function upload(file) {
    if(file.size>12*1024*1024) throw new Error('Images must be smaller than 12 MB.');
    setStatus('Adding image…'); const result=await api('/api/images',{method:'POST',headers:{'Content-Type':file.type},body:file}); return result.src;
  }
  function restructure(id,action) {
    const before=structuredClone(state.current.document);
    change(doc=>{
      const f=locate(doc.sections,id); if(!f) return doc; const {items,index,parent}=f;
      if(action==='delete') items.splice(index,1);
      if(action==='up' && index>0) [items[index-1],items[index]]=[items[index],items[index-1]];
      if(action==='down' && index<items.length-1) [items[index+1],items[index]]=[items[index],items[index+1]];
      if(action==='indent' && index>0) { const prev=items[index-1]; prev.children.push(items.splice(index,1)[0]); prev.collapsed=false; }
      if(action==='outdent' && parent) { const p=locate(doc.sections,parent.id); p.items.splice(p.index+1,0,items.splice(index,1)[0]); }
      return doc;
    });
    setUndo({ document:before, generation:generation.current });
  }
  async function toggleTask(file,id,status) {
    try { await flush(); const loaded=await api('/api/document/'+encodeURIComponent(file)); const doc={...loaded.document,sections:mapSections(loaded.document.sections,id,s=>[{...s,status:status==='DONE'?'TODO':'DONE'}])}; const saved=await api('/api/document/'+encodeURIComponent(file),{method:'PUT',body:JSON.stringify({document:doc,revision:loaded.revision})}); if(state.current?.id===file) { apply({...saved,document:doc}); setEpoch(n=>n+1); setEditor(null); } await refresh(); } catch(e) { setError(e.message); }
  }
  const sections=current?flatten(current.document.sections):[];
  const tasks=library.flatMap(file=>file.tasks.map(t=>({...t,file:file.id,fileTitle:file.title})));
  const today=localDate(), weekEnd=localDate(new Date(Date.now()+6*86400000));
  const allOpen=tasks.filter(t=>t.status!=='DONE');
  const visibleTasks=tasks.filter(t=>(scope==='done'?t.status==='DONE':t.status!=='DONE') && (taskFilter==='all'||t.priority===taskFilter) && (!query||[t.title,t.fileTitle,...t.tags].join(' ').toLowerCase().includes(query.toLowerCase())) && (scope==='today'?taskDate(t)&&taskDate(t)<=today:scope==='week'?taskDate(t)&&taskDate(t)<=weekEnd:scope==='unscheduled'?!taskDate(t):true)).sort((a,b)=>(taskDate(a)||'9999').localeCompare(taskDate(b)||'9999')||(a.priority||'Z').localeCompare(b.priority||'Z'));
  const groups=Map.groupBy(visibleTasks,t=>scope==='done'?'Completed':!taskDate(t)?'No date':taskDate(t)<today?'Overdue':taskDate(t)===today?'Today':new Date(taskDate(t)+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'short'}));
  const visibleFiles=library.filter(f=>!query || (f.title+' '+f.text).toLowerCase().includes(query.toLowerCase()));
  return <div className={'app '+(!sidebar?'sidebar-hidden':'')}>
    <aside className="sidebar">
      <a className="brand" href="#" onClick={e=>{e.preventDefault();setView('documents');}}><img src="/borg.svg" alt="Borg cyborg head"/><span>borg<span className="brand-dot">.</span><small>BROWSER ORG</small></span></a>
      <div className="workspace-label">YOUR WORKSPACE <span>LOCAL</span></div>
      <nav className="main-nav"><button className={view==='documents'?'active':''} onClick={()=>setView('documents')}><BookOpen size={19}/>Documents<span>{library.length}</span></button><button className={view==='agenda'?'active':''} onClick={async()=>{try{await flush();setView('agenda');setQuery('');}catch{}}}><CalendarDays size={19}/>Agenda<span>{allOpen.length}</span></button></nav>
      <label className="search"><Search size={17}/><input placeholder="Find anything…" aria-label="Search documents and tasks" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="Clear search" onClick={()=>setQuery('')}><X size={14}/></button>}</label>
      <div className="file-heading"><span>DOCUMENTS</span><button aria-label="New document" title="New document" onClick={()=>setNewTitle('')}><Plus size={18}/></button></div>
      <div className="file-list">{visibleFiles.map(file=><button key={file.id} className={'file '+(current?.id===file.id && view==='documents'?'selected':'')} disabled={busy} onClick={()=>openDocument(file.id)}><FileText size={17}/><span>{file.title}</span>{file.tasks.filter(t=>t.status!=='DONE').length>0&&<small>{file.tasks.filter(t=>t.status!=='DONE').length}</small>}</button>)}{!visibleFiles.length&&<p className="small muted">No matching documents.</p>}</div>
      <button className="new-document" onClick={()=>setNewTitle('')}><Plus size={18}/>New document</button>
      <div className="sidebar-bottom"><div className="local-folder"><FolderOpen size={18}/><div><strong>On your computer</strong><span title={config?.root}>{config?.root || 'Connecting…'}</span></div></div><button onClick={()=>setHelp(true)}><HelpCircle size={17}/>A little help</button><button onClick={()=>setImporting(true)}><Upload size={17}/>Import files</button></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><button className="icon-button" aria-label="Toggle sidebar" onClick={()=>setSidebar(!sidebar)}>{sidebar?<PanelLeftClose size={20}/>:<PanelLeftOpen size={20}/>}</button><div className="breadcrumbs">Workspace <ChevronRight size={14}/><span>{view==='agenda'?'Agenda':current?.document.title || 'Documents'}</span></div><span className={'save-status '+(status.includes('Conflict')||status==='Not saved'?'warning':'')} role="status">{status==='Saved locally'&&<Check size={15}/>} {status}</span><button className="icon-button" aria-label="Help and settings" onClick={()=>setHelp(true)}><HelpCircle size={19}/></button></header>
      {error&&<div className="error-banner" role="alert"><span>{error}</span>{dirty.current&&<><button onClick={()=>download('recovered-'+current.id.replaceAll('/','-'),current.document)}>Download edits</button><button onClick={()=>flush().catch(()=>{})}>Retry save</button><button onClick={async()=>{ if(window.confirm('Discard unsaved edits and reload from disk? Download your edits first if you want to keep them.')) { dirty.current=false;clearTimeout(timer.current);localStorage.removeItem(draftKey(current.id));setError('');await openDocument(current.id); } }}>Reload disk version</button></>}<button aria-label="Dismiss message" onClick={()=>setError('')}><X size={17}/></button></div>}
      {fileErrors.length>0&&<div className="error-banner">{fileErrors.map(e=>e.id).join(', ')} could not be opened. The original files are untouched.</div>}
      {view==='documents' ? <>
        <Toolbar editor={busy?null:editor} upload={upload} onError={setError}/>
        {current?<div className="document-layout"><main className="document" inert={busy?true:undefined} key={current.id+':'+epoch}>
          <div className="document-kicker"><span><FileText size={15}/> DOCUMENT</span><div><button title="Fold or unfold all sections" onClick={()=>{const collapse=sections.some(s=>!s.collapsed); change(doc=>{ const walk=items=>items.map(s=>({...s,collapsed:collapse,children:walk(s.children)})); return {...doc,sections:walk(doc.sections)}; });}}><ChevronsUpDown size={17}/>Fold all</button><button title="Download this document (images remain in your assets folder)" onClick={()=>download(current.id.replaceAll('/','-'),current.document)}><Download size={17}/></button></div></div>
          <input className="document-title" aria-label="Document title" maxLength="300" value={current.document.title} onChange={e=>change(doc=>({...doc,title:e.target.value || 'Untitled'}))}/>
          <div className="document-meta"><span>{sections.length} sections</span><span>{sections.filter(s=>s.status&&s.status!=='DONE').length} open tasks</span><span className="file-name">{current.id}</span></div>
          <div className="section-list">{current.document.sections.map(s=><Section key={s.id} section={s} depth={0} update={updateSection} change={change} active={setEditor} upload={upload} onError={setError} restructure={restructure} onSave={flush}/>)}</div>
          <button className="add-section" onClick={()=>change(doc=>({...doc,sections:[...doc.sections,makeSection()]}))}><Plus size={18}/>Add a section</button>
          {undo && undo.generation===generation.current && <button className="undo-structure" onClick={()=>{change(()=>undo.document);setEpoch(n=>n+1);setUndo(null);}}><Undo2 size={16}/>Undo section change</button>}
          <footer className="document-footer"><img src="/borg.svg" alt=""/>A place for everything on your mind.</footer>
        </main><aside className="outline"><h3>ON THIS PAGE</h3>{sections.map(s=><button key={s.id} style={{paddingLeft:12+Math.min(s.depth,4)*12}} onClick={()=>{ change(doc=>{ let f=locate(doc.sections,s.id); while(f?.parent) { f.parent.collapsed=false;f=locate(doc.sections,f.parent.id); } return doc; });setTimeout(()=>document.getElementById('section-'+s.id)?.scrollIntoView({behavior:'smooth',block:'center'}),40);}}>{s.status==='DONE'?<Check size={12}/>:<span className="outline-dot"/>}<span>{s.title||'Untitled'}</span></button>)}<div className="outline-note"><span>THINK IN OUTLINES</span><p>Small sections.<br/>Room for big ideas.</p></div></aside></div>:<main className="empty"><BookOpen size={40}/><h1>Your next idea starts here.</h1><button className="primary" onClick={()=>setNewTitle('')}>Create a document</button></main>}
      </>:<main className="agenda"><div className="agenda-heading"><div><div className="eyebrow">A LITTLE CLARITY</div><h1>Your agenda<span>.</span></h1><p>What’s next, all in one place.</p></div><span className="today-label"><CalendarDays size={19}/>{new Date().toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</span></div>
        <div className="stats"><div><span>Open tasks</span><strong>{allOpen.length}</strong></div><div><span>Due today</span><strong>{allOpen.filter(t=>t.deadline===today).length}</strong></div><div><span>Overdue</span><strong className={allOpen.some(t=>t.deadline&&t.deadline<today)?'overdue':''}>{allOpen.filter(t=>t.deadline&&t.deadline<today).length}</strong></div><div><span>Completed</span><strong>{tasks.filter(t=>t.status==='DONE').length}</strong></div></div>
        <div className="agenda-filters"><div className="tabs">{[['today','Today'],['week','Next 7 days'],['all','All tasks'],['unscheduled','No date'],['done','Done']].map(([id,label])=><button key={id} aria-pressed={scope===id} onClick={()=>setScope(id)}>{label}</button>)}</div><select aria-label="Filter by priority" value={taskFilter} onChange={e=>setTaskFilter(e.target.value)}><option value="all">All priorities</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select></div>
        {[...groups].map(([label,items])=><section className="agenda-group" key={label}><h2 className={label==='Overdue'?'overdue':''}>{label}<span>{items.length}</span></h2>{items.map(t=><div className="task-row" key={t.file+t.id}><button className="task-check" aria-label={(t.status==='DONE'?'Reopen ':'Complete ')+t.title} onClick={()=>toggleTask(t.file,t.id,t.status)}>{t.status==='DONE'?<CheckCheck size={22}/>:<Circle size={22}/>}</button><button className="task-name" onClick={()=>openDocument(t.file,t.id)}><strong className={t.status==='DONE'?'done-text':''}>{t.title}</strong><span><FileText size={13}/>{t.fileTitle}{t.tags.map(tag=><em key={tag}>#{tag}</em>)}</span></button>{t.priority&&<span className={'priority priority-'+t.priority}>{t.priority}</span>}<span className={'status-badge status-'+t.status}>{t.status}</span><div className="task-dates">{t.deadline&&<span className={t.deadline<today&&t.status!=='DONE'?'overdue':''}>Due {prettyDate(t.deadline)}</span>}{t.scheduled&&<small>Scheduled {prettyDate(t.scheduled)}</small>}</div></div>)}</section>)}
        {!visibleTasks.length&&<div className="empty agenda-empty"><CheckCheck size={38}/><h2>A little breathing room.</h2><p>No tasks in this view. Add a TODO to any section to get started.</p></div>}
      </main>}
    </div>
    <input ref={importPicker} type="file" accept=".borg,application/json" hidden onChange={async e=>{try{const file=e.target.files[0];if(file){if(file.size>12*1024*1024)throw new Error('Document exceeds 12 MB.'); await createDocument(null,JSON.parse(await file.text()));}}catch(err){setError(err.message);}e.target.value='';}}/>
    {importing&&<ImportDialog close={()=>setImporting(false)} upload={upload} create={async doc=>{const result=await createDocument(null,doc);if(!result)throw new Error("Could not save the imported document. See the message in Borg.");}}/>}
    {newTitle!==null&&<div className="modal-backdrop" onClick={()=>setNewTitle(null)}><form className="modal" role="dialog" aria-modal="true" aria-labelledby="new-title" onClick={e=>e.stopPropagation()} onSubmit={e=>{e.preventDefault();createDocument(newTitle.trim()||'Untitled');}}><button type="button" className="modal-close" aria-label="Close" onClick={()=>setNewTitle(null)}><X/></button><div className="eyebrow">A FRESH PAGE</div><h2 id="new-title">What’s on your mind?</h2><label>Document name<input autoFocus placeholder="Projects, daily notes, a new idea…" value={newTitle} maxLength="300" onChange={e=>setNewTitle(e.target.value)}/></label><button className="primary" disabled={busy} type="submit">Create document</button></form></div>}
    {help&&<div className="modal-backdrop" onClick={()=>setHelp(false)}><div className="modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="Close help" onClick={()=>setHelp(false)}><X/></button><img src="/borg.svg" width="56" alt=""/><h2 id="help-title">Welcome to Borg.</h2><p>Your familiar outline, with a little more space to think.</p><h3>Write, organise, repeat.</h3><p>Click a heading to rename it. Fold sections with the chevron. Use the sliders beside a heading for task status, dates, tags, and priority. Move, nest, or delete sections from that panel.</p><h3>Pictures belong here, too.</h3><p>Paste a screenshot or use “Copy image” on a website, then paste into a section. You can also drop an image file. Click it and drag a corner, or enter a width. Images stay in the local assets folder.</p><h3>A few familiar shortcuts</h3><p><kbd>Ctrl B</kbd> bold · <kbd>Ctrl I</kbd> italic · <kbd>Ctrl K</kbd> link · <kbd>Ctrl S</kbd> save · <kbd>Ctrl Z</kbd> undo text. Type <code>- </code> for a list or <code>&gt; </code> for a quote.</p><h3>Your files, your computer.</h3><p className="folder-path">{config?.root}</p><p>Changes save automatically. Borg retains the last 20 saved versions of each document in <code>.history</code>. Back up the whole folder to include images. Downloads contain the document only; importing assumes its assets are already in this folder.</p><p>To use another folder, launch with <code>-DataDir "D:\Notes"</code> or set <code>BORG_HOME</code> before starting the server. Restart Borg after changing folders.</p><button className="primary" onClick={()=>setHelp(false)}>Make yourself at home</button></div></div>}
  </div>;
}

function Section({section:s,depth,update,change,active,upload,onError,restructure,onSave}) {
  const [properties,setProperties]=useState(false), [saving,setSaving]=useState(false);
  async function saveAndClose() {
    setSaving(true);
    try { await onSave(); setProperties(false); }
    catch(error) { onError(error.message); }
    finally { setSaving(false); }
  }
  return <section id={'section-'+s.id} className={'outline-section depth-'+Math.min(depth,3)+(s.collapsed?' folded':'')}>
    <div className="section-heading"><button className="fold-button" aria-label={(s.collapsed?'Expand ':'Collapse ')+s.title} aria-expanded={!s.collapsed} onClick={()=>update(s.id,{collapsed:!s.collapsed})}>{s.collapsed?<ChevronRight size={20}/>:<ChevronDown size={20}/>}</button>
      {s.status&&<button className={'status-badge status-'+s.status} title="Click to cycle task status" onClick={()=>update(s.id,{status:s.status==='DONE'?'TODO':'DONE'})}>{s.status}</button>}
      <input aria-label="Section heading" value={s.title} maxLength="500" className={s.status==='DONE'?'done-text':''} onChange={e=>update(s.id,{title:e.target.value})}/>
      {s.priority&&<span className={'priority priority-'+s.priority}>{s.priority}</span>}
      {s.deadline&&<span className={'section-deadline '+(s.deadline<localDate()&&s.status!=='DONE'?'overdue':'')} title={'Deadline '+s.deadline}><CalendarDays size={13}/>{prettyDate(s.deadline)}</span>}
      <div className="section-actions"><button aria-label={'Add subsection to '+s.title} title="Add subsection" disabled={depth>=16} onClick={()=>update(s.id,{collapsed:false,children:[...s.children,makeSection()]})}><Plus size={17}/></button><button aria-label={'Properties for '+s.title} title="Task and section properties" aria-expanded={properties} onClick={()=>setProperties(!properties)}><Settings2 size={17}/></button></div>
    </div>
    {properties&&<div className="properties" aria-busy={saving}><div className="property-grid"><label>Status<select value={s.status} onChange={e=>update(s.id,{status:e.target.value})}><option value="">Note</option>{['TODO','NEXT','WAITING','DONE'].map(v=><option key={v}>{v}</option>)}</select></label><label>Priority<select value={s.priority} onChange={e=>update(s.id,{priority:e.target.value})}><option value="">None</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select></label><label>Deadline<input type="date" value={s.deadline} onChange={e=>update(s.id,{deadline:e.target.value})}/></label><label>Scheduled<input type="date" value={s.scheduled} onChange={e=>update(s.id,{scheduled:e.target.value})}/></label></div><label className="tags-input">Tags <input placeholder="work, ideas, personal" value={s.tags.join(', ')} onChange={e=>update(s.id,{tags:e.target.value.split(',').slice(0,30).map(t=>t.trim().slice(0,100))})}/></label><div className="structure-actions"><button onClick={()=>restructure(s.id,'up')}><ArrowUp size={15}/>Move up</button><button onClick={()=>restructure(s.id,'down')}><ArrowDown size={15}/>Move down</button><button disabled={depth>=16} onClick={()=>restructure(s.id,'indent')}><IndentIncrease size={15}/>Nest</button><button disabled={!depth} onClick={()=>restructure(s.id,'outdent')}><IndentDecrease size={15}/>Unnest</button><button className="danger" onClick={()=>{if(window.confirm('Delete this section and its subsections? You can undo immediately afterwards.'))restructure(s.id,'delete');}}><Trash2 size={15}/>Delete</button></div><div className="properties-footer"><button className="primary save-properties" disabled={saving} onClick={saveAndClose}><Check size={16}/>{saving ? 'Saving…' : 'Save & close'}</button></div></div>}
    {!s.collapsed&&<div className="section-body"><RichEditor section={s} onChange={body=>update(s.id,{body})} onActive={active} upload={upload} onError={onError}/>{s.children.length>0&&<div className="nested-sections">{s.children.map(child=><Section key={child.id} section={child} depth={depth+1} update={update} change={change} active={active} upload={upload} onError={onError} restructure={restructure} onSave={onSave}/>)}</div>}</div>}
    {s.collapsed&&<button className="folded-summary" onClick={()=>update(s.id,{collapsed:false})}>{s.children.length?`${s.children.length} nested section${s.children.length===1?'':'s'} · `:''}Expand to read</button>}
  </section>;
}

createRoot(document.getElementById('root')).render(<App/>);
