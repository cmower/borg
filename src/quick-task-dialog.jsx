import React, {useEffect,useRef,useState} from 'react';
import {Plus,X,Zap} from 'lucide-react';
import {folderChoices} from '../lib/folders.mjs';
import {RepeatFields} from './repeating-task';

export const quickDraft = () => ({captureId:crypto.randomUUID(),title:'',documentId:'',notes:'',priority:'',deadline:'',scheduled:'',tags:'',repeat:null});

export function QuickTaskDialog({documents,workspace,values,setValues,close,save}) {
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const form=useRef(),submitting=useRef(false);
  const field=(key,value)=>setValues(old=>({...old,[key]:value}));
  const folders=new Map(folderChoices(workspace.folders||[]).map(f=>[f.id,f.path]));
  useEffect(()=>{
    const previous=document.activeElement;
    form.current.querySelector('input')?.focus();
    return()=>{if(previous?.isConnected)previous.focus();};
  },[]);
  async function submit(e) {
    e.preventDefault();if(submitting.current)return;submitting.current=true;setSaving(true);setError('');
    try {await save({...values,tags:values.tags.split(',').map(s=>s.trim()).filter(Boolean)});close();}
    catch(e){setError(e.message);}
    finally{submitting.current=false;setSaving(false);}
  }
  function key(e) {
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!saving)close();}
    if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();form.current.requestSubmit();}
    if(e.key==='Tab') {
      const focusable=[...form.current.querySelectorAll('button,input,select,textarea,summary,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
      const first=focusable[0],last=focusable.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    }
  }
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!saving)close();}}>
    <form ref={form} className="modal quick-task-modal" role="dialog" aria-modal="true" aria-labelledby="quick-task-title" onSubmit={submit} onKeyDown={key}>
      <button type="button" className="modal-close" aria-label="Close Quick todo" disabled={saving} onClick={close}><X/></button>
      <div className="eyebrow"><Zap size={14}/> A QUICK THOUGHT</div><h2 id="quick-task-title">Quick todo</h2>
      <fieldset disabled={saving}>
        <label>What needs doing?<input required maxLength={500} placeholder="Catch it before it escapes…" value={values.title} onChange={e=>field('title',e.target.value)}/></label>
        <label>Add to document<select value={values.documentId} onChange={e=>field('documentId',e.target.value)}><option value="">Quick · inbox</option>{documents.map(doc=><option key={doc.id} value={doc.id}>{[folders.get(workspace.documentFolders?.[doc.id]),doc.title].filter(Boolean).join(' / ')}{documents.filter(d=>d.title===doc.title).length>1?' · '+doc.id:''}</option>)}</select></label>
        <p className="quick-task-hint">Leave this as Quick to collect the task in your inbox. It also appears in Agenda.</p>
        <details className="quick-task-details"><summary>Task details <span>optional</span></summary>
          <div className="agenda-edit-grid"><label>Priority<select value={values.priority} onChange={e=>field('priority',e.target.value)}><option value="">None</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select></label><label>Deadline<input type="date" value={values.deadline} onChange={e=>field('deadline',e.target.value)}/></label><label>Scheduled<input type="date" value={values.scheduled} onChange={e=>field('scheduled',e.target.value)}/></label></div>
          <label>Tags<input maxLength={2000} placeholder="work, home" value={values.tags} onChange={e=>field('tags',e.target.value)}/></label>
          <RepeatFields value={values.repeat} onChange={repeat=>field('repeat',repeat)}/>
          <label>Notes<textarea rows={3} maxLength={20000} value={values.notes} onChange={e=>field('notes',e.target.value)}/></label>
        </details>
      </fieldset>
      {error&&<p role="alert" className="dialog-error">{error}</p>}
      <div className="dialog-actions"><button type="button" disabled={saving} onClick={close}>Cancel</button><button className="primary" disabled={saving||!values.title.trim()}><Plus size={16}/>{saving?'Adding…':'Add todo'}</button></div>
    </form>
  </div>;
}
