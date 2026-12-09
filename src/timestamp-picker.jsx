import {Selection} from '@tiptap/pm/state';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CalendarDays,X} from 'lucide-react';
import {todayTimestamp,timestampLabel,validTimestamp} from '../lib/note-tools.mjs';

export function TimestampPicker({editor,anchor,pos,close}) {
  const editing=Number.isInteger(pos),initial=useRef(editing?editor.state.doc.nodeAt(pos)?.attrs.value:todayTimestamp());
  const selection=useRef({from:editor.state.selection.from,to:editor.state.selection.to}),root=useRef(),dateInput=useRef();
  const [day,setDay]=useState(initial.current?.slice(0,10)||todayTimestamp()),[time,setTime]=useState(initial.current?.slice(11)||''),[error,setError]=useState('');
  const [mode,setMode]=useState('auto');
  const [position,setPosition]=useState({left:8,top:8}),value=day+(time?' '+time:'');
  useLayoutEffect(()=>{
    function place(){if(!anchor.isConnected){close();return;}const box=anchor.getBoundingClientRect(),height=root.current?.offsetHeight||250,width=root.current?.offsetWidth||310;
      setPosition({left:Math.max(8,Math.min(box.left,innerWidth-width-8)),top:Math.max(8,Math.min(box.bottom+7,innerHeight-height-8))});}
    place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[anchor]);
  useEffect(()=>{
    dateInput.current?.focus();const outside=e=>{if(!root.current?.contains(e.target)&&!anchor.contains(e.target))close();};
    document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);
  },[anchor]);
  function cancel(){close();if(anchor.isConnected)anchor.focus();}
  function key(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel();}if(event.key==='Tab'){
    const fields=[...root.current.querySelectorAll('button,input,select')].filter(el=>!el.disabled),first=fields[0],last=fields.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }}
  function submit(event){event.preventDefault();if(editor.isDestroyed){close();return;}if(!validTimestamp(value)){setError('Choose a valid date and time.');return;}
    const chain=editor.chain().focus();const ok=editing?chain.updateTimestampAt(pos,value,initial.current).command(({tr})=>{tr.setSelection(Selection.near(tr.doc.resolve(Math.min(tr.doc.content.size,pos+1)),1));return true;}).run():chain.setTextSelection(selection.current).insertTimestamp(value,mode).run();
    if(ok)close();else setError('This timestamp changed. Close the picker and select it again.');
  }
  return createPortal(<form className="timestamp-picker" style={position} ref={root} role="dialog" aria-label={editing?'Edit timestamp':'Insert timestamp'} onSubmit={submit} onKeyDown={key}>
    <div className="timestamp-picker-heading"><strong><CalendarDays size={17}/>{editing?'Edit timestamp':'Insert timestamp'}</strong><button type="button" aria-label="Close timestamp picker" onClick={cancel}><X size={17}/></button></div>
    {!editing&&<label>Style<select value={mode} onChange={e=>setMode(e.target.value)}><option value="auto">Automatic (heading at paragraph start)</option><option value="heading">Date heading</option><option value="inline">Inline date</option></select></label>}
    <label>Date<input ref={dateInput} type="date" required min="0001-01-01" max="9999-12-31" value={day} onChange={e=>{setDay(e.target.value);setError('');}}/></label>
    <label>Time <span>(optional)</span><input type="time" value={time} onChange={e=>{setTime(e.target.value);setError('');}}/></label>
    <p className="timestamp-preview">{validTimestamp(value)?timestampLabel(value):'Choose a date'}</p>{error&&<p className="dialog-error" role="alert">{error}</p>}
    <div className="timestamp-picker-actions"><button type="button" onClick={()=>{setDay(todayTimestamp());setError('');}}>Today</button><button type="button" onClick={cancel}>Cancel</button><button type="submit" className="primary" disabled={!validTimestamp(value)}>{editing?'Save':'Insert'}</button></div>
  </form>,document.body);
}
