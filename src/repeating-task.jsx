import React,{useState} from 'react';
import {Repeat2,History,X} from 'lucide-react';
import {repeatLabel,repeatUnits} from '../lib/recurrence.mjs';

export function RepeatBadge({repeat,history=false}) {
  if(!repeat&&!history)return null;
  return <span className="repeat-badge" title={repeat?repeatLabel(repeat):'Recorded completion of a repeating task'}><Repeat2 size={13}/>{history?'Repeating':repeatLabel(repeat)}</span>;
}
export function RepeatFields({value,onChange,disabled=false}) {
  const field=(key,next)=>onChange({...value,[key]:next});
  return <div className="repeat-settings"><label>Repeat<select aria-label="Repeat task" disabled={disabled} value={value?'repeat':'none'} onChange={e=>onChange(e.target.value==='none'?null:{every:1,unit:'week',from:'schedule'})}><option value="none">Does not repeat</option><option value="repeat">Repeating task</option></select></label>
    {value&&<><div className="repeat-fields"><label>Every<input type="number" aria-label="Repeat interval" min="1" max="999" value={value.every} onChange={e=>{if(e.target.value)field('every',Math.max(1,Math.min(999,Math.trunc(Number(e.target.value))||1)));}}/></label><label>Unit<select aria-label="Repeat unit" value={value.unit} onChange={e=>field('unit',e.target.value)}>{repeatUnits.map(unit=><option key={unit} value={unit}>{unit[0].toUpperCase()+unit.slice(1)}{value.every===1?'':'s'}</option>)}</select></label><label>Next occurrence<select aria-label="Repeat timing" value={value.from} onChange={e=>field('from',e.target.value)}><option value="schedule">Keep schedule; skip missed dates</option><option value="completion">Count from completion date</option><option value="step">Advance one occurrence</option></select></label></div><small>Marking done logs this occurrence, reopens the task as TODO, and advances its dates. Without a date, the next occurrence is scheduled from completion. Turning repeat off keeps the history.</small></>}
  </div>;
}
export function CompletionHistory({task}) {
  const history=task.completions||[];
  if(!history.length)return null;
  return <details className="completion-history"><summary><History size={14}/>{history.length} completion{history.length===1?'':'s'}<span>History</span></summary><ol>{[...history].reverse().map(event=><li key={event.id}><div><time dateTime={event.completedOn}>{new Date(event.completedOn+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</time>{event.completedAt&&<small>Recorded {new Date(event.completedAt).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</small>}</div><span>{event.deadline?'Due '+event.deadline:event.scheduled?'Scheduled '+event.scheduled:repeatLabel(event.repeat)}</span></li>)}</ol></details>;
}
export function CompletionDateDialog({task,event,close,save}) {
  const [date,setDate]=useState(event.completedOn),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(e){e.preventDefault();setBusy(true);try{await save(date);close();}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <div className="modal-backdrop" onClick={()=>!busy&&close()}><form className="modal completion-edit-modal" role="dialog" aria-modal="true" aria-labelledby="completion-edit-title" onSubmit={submit} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close();}}><button type="button" className="modal-close" disabled={busy} aria-label="Close completion edit" onClick={close}><X/></button><h2 id="completion-edit-title">Edit completion date</h2><p>{event.title||task.title}</p><RepeatBadge repeat={event.repeat} history/><label>Completed on<input autoFocus required type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><p className="completion-edit-note">This changes the recorded occurrence only. The task’s next date stays the same.</p>{error&&<p role="alert" className="dialog-error">{error}</p>}<div className="dialog-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy||!date}>{busy?'Saving…':'Save date'}</button></div></form></div>;
}
