import {taskStatuses,isClosedStatus,closedDate,closedDateField,closedDateLabel} from '../lib/task-status.mjs';
import React, { useState } from 'react';
import { localDay } from '../lib/review.mjs';
import { X } from 'lucide-react';
import {RepeatFields,CompletionHistory} from './repeating-task';
export function AgendaTaskDialog({ task, close, save }) {
  const [values,setValues]=useState({title:task.title,status:task.status,priority:task.priority,deadline:task.deadline,scheduled:task.scheduled,completedOn:task.completedOn||'',cancelledOn:task.cancelledOn||'',repeat:task.repeat||null,tags:task.tags.join(', ')});
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const field=(name,value)=>setValues(v=>({...v,[name]:value,...(name==='status'?{completedOn:value==='DONE'?(v.completedOn||localDay()):'',cancelledOn:value==='CANCELLED'?(v.cancelledOn||localDay()):''}:{})}));
  async function submit(event){event.preventDefault();setSaving(true);setError('');try{await save({...values,tags:values.tags.split(',').map(t=>t.trim()).filter(Boolean)});close();}catch(e){setError(e.message);}finally{setSaving(false);}}
  return <div className="modal-backdrop" onClick={()=>{if(!saving)close();}}><form className="modal agenda-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-task-title" onClick={e=>e.stopPropagation()} onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!saving)close();}}>
    <button className="modal-close" type="button" aria-label="Cancel task edit" disabled={saving} onClick={close}><X/></button>
    <div className="eyebrow">{task.fileTitle}</div><h2 id="edit-task-title">Edit task</h2>
    <fieldset disabled={saving}><label>Task name<input autoFocus value={values.title} maxLength={500} onChange={e=>field('title',e.target.value)}/></label>
    <div className="agenda-edit-grid"><label>Status<select value={values.status} onChange={e=>field('status',e.target.value)}>{taskStatuses.map(s=><option key={s}>{s}</option>)}</select></label><label>Priority<select value={values.priority} onChange={e=>field('priority',e.target.value)}><option value="">None</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select></label><label>Deadline<input type="date" value={values.deadline} onChange={e=>field('deadline',e.target.value)}/></label><label>Scheduled<input type="date" value={values.scheduled} onChange={e=>field('scheduled',e.target.value)}/></label></div>
    {isClosedStatus(values.status)&&<label>{closedDateLabel(values)}<input type="date" value={closedDate(values)} onChange={e=>field(closedDateField(values),e.target.value)}/><small>Leave blank if the date is unknown.</small></label>}
    <RepeatFields value={values.repeat} onChange={repeat=>field('repeat',repeat)}/>
    <label>Tags<input value={values.tags} placeholder="work, ideas, personal" maxLength={2000} onChange={e=>field('tags',e.target.value)}/></label></fieldset>
    <CompletionHistory task={task}/>
    {error&&<p className="dialog-error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" disabled={saving} onClick={close}>Cancel</button><button className="primary" disabled={saving||!values.title.trim()}>{saving?'Saving…':'Save changes'}</button></div>
  </form></div>;
}
