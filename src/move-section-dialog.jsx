import React,{useEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronRight,FileText,Move,X} from 'lucide-react';
import {findSection,sectionIds,checkPlacement} from '../lib/section-tree.mjs';
import {folderPath} from '../lib/folders.mjs';

export function MoveSectionDialog({source,sectionId,documents,workspace,initialDestination,load,close,save}) {
  const [documentId,setDocumentId]=useState(initialDestination||source.id),[loaded,setLoaded]=useState(null),[target,setTarget]=useState(''),[position,setPosition]=useState('end');
  const [query,setQuery]=useState(''),[collapsed,setCollapsed]=useState(new Set()),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const form=useRef(),lock=useRef(false);
  const moving=findSection(source.document.sections,sectionId)?.section;
  const excluded=new Set(documentId===source.id&&moving?sectionIds(moving):[]);
  useEffect(()=>{let alive=true;setLoading(true);setError('');setLoaded(null);setTarget('');setPosition('end');setCollapsed(new Set());setQuery('');
    (documentId===source.id?Promise.resolve(source):load(documentId)).then(value=>{if(alive)setLoaded(value);}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};
  },[documentId]);
  useEffect(()=>{const previous=document.activeElement;form.current.querySelector('select')?.focus();return()=>{if(previous?.isConnected)previous.focus();};},[]);
  let invalid='';if(loaded)try{checkPlacement(source.document,sectionId,documentId===source.id?source.document:loaded.document,target,position);}catch(e){invalid=e.message;}
  function choose(id){setTarget(id);setPosition(id?'inside':'end');}
  function toggle(id){setCollapsed(old=>{const next=new Set(old);next.has(id)?next.delete(id):next.add(id);return next;});}
  function matches(section){return !excluded.has(section.id)&&(!query||section.title.toLowerCase().includes(query.toLowerCase())||section.children.some(matches));}
  function branch(section,depth=0){if(!matches(section))return null;const children=section.children.filter(s=>!excluded.has(s.id)),open=!!query||!collapsed.has(section.id);return <div key={section.id} className="move-tree-branch">
    <div className={'move-tree-row '+(target===section.id?'selected':'')} style={{paddingLeft:depth*17+7}}>
      {children.length?<button type="button" className="move-tree-toggle" aria-expanded={open} aria-label={(open?'Collapse destination ':'Expand destination ')+section.title} onClick={()=>toggle(section.id)}>{open?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>:<span className="move-tree-spacer"/>}
      <button type="button" className="move-tree-choice" aria-pressed={target===section.id} onClick={()=>choose(section.id)}>{section.title||'Untitled section'}</button>
    </div>{open&&children.map(s=>branch(s,depth+1))}</div>;}
  async function submit(e){e.preventDefault();if(lock.current||invalid||!loaded)return;lock.current=true;setSaving(true);setError('');try{await save({sourceId:source.id,sourceRevision:source.revision,destinationId:documentId,destinationRevision:loaded.revision,sectionId,targetId:target,position});close();}catch(e){setError(e.message);}finally{lock.current=false;setSaving(false);}}
  function key(e){if(e.key==='Escape'&&!saving){e.preventDefault();e.stopPropagation();close();}if(e.key==='Tab'){const items=[...form.current.querySelectorAll('button,select,input')].filter(el=>!el.disabled&&el.getClientRects().length);if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}}}
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!saving)close();}}><form ref={form} className="modal move-section-dialog" role="dialog" aria-modal="true" aria-labelledby="move-section-title" onSubmit={submit} onKeyDown={key}>
    <button type="button" className="modal-close" disabled={saving} aria-label="Close move section" onClick={close}><X/></button><div className="eyebrow">A LITTLE REORGANISATION</div><h2 id="move-section-title">Move section</h2>
    <p className="move-section-description">“{moving?.title||'Untitled section'}” and all its subsections will move together.</p>
    <fieldset disabled={saving}><label>Destination document<select value={documentId} onChange={e=>setDocumentId(e.target.value)}>{documents.map(doc=><option key={doc.id} value={doc.id}>{[folderPath(workspace.folders||[],workspace.documentFolders?.[doc.id]),doc.title].filter(Boolean).join(' / ')}{doc.id===source.id?' (current document)':''}{documents.filter(d=>d.title===doc.title).length>1?' · '+doc.id:''}</option>)}</select></label>
      <label>Find a heading<input type="search" value={query} placeholder="Search sections…" onChange={e=>setQuery(e.target.value)}/></label>
      <div className="move-section-tree" aria-label="Destination headings" aria-busy={loading}>
        {loading?<p role="status">Loading headings…</p>:loaded&&<><button type="button" className={'move-tree-root '+(!target?'selected':'')} aria-pressed={!target} onClick={()=>choose('')}><FileText size={16}/>Document top level</button>{loaded.document.sections.map(s=>branch(s))}{query&&!loaded.document.sections.some(matches)&&<p>No matching headings.</p>}</>}
      </div>
      <label>Position<select value={position} onChange={e=>setPosition(e.target.value)}>{target?<><option value="inside">Inside — as a subsection</option><option value="before">Before this section</option><option value="after">After this section</option></>:<><option value="start">Beginning of document</option><option value="end">End of document</option></>}</select></label>
    </fieldset>
    {target&&loaded&&<p className="move-section-selection">Destination: {findSection(loaded.document.sections,target)?.section.title}</p>}
    {(error||invalid)&&<p className="dialog-error" role="alert">{error||invalid}</p>}<div className="dialog-actions"><button type="button" disabled={saving} onClick={close}>Cancel</button><button className="primary" disabled={saving||loading||!loaded||!!invalid}><Move size={16}/>{saving?'Moving…':'Move section'}</button></div>
  </form></div>;
}
