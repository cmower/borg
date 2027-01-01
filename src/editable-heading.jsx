import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';

export function SectionHeading({value,onChange,className}) {
  const ref=useRef();
  useLayoutEffect(()=>{const el=ref.current;const size=()=>{el.style.height='0px';el.style.height=el.scrollHeight+'px';};size();const observer=new ResizeObserver(size);observer.observe(el);return()=>observer.disconnect();},[value]);
  return <textarea ref={ref} rows={1} aria-label="Section heading" value={value} maxLength={500} className={className} onChange={e=>onChange(e.target.value.replace(/\r?\n/g,' '))} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/>;
}
export function DocumentTitle({value,onChange,onEnter}) {
  const [draft,setDraft]=useState(value),ref=useRef();
  useEffect(()=>{if(document.activeElement!==ref.current)setDraft(value);},[value]);
  return <input ref={ref} className="document-title" aria-label="Document title" maxLength={300} value={draft}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();onEnter?.();}}}
    onChange={e=>{setDraft(e.target.value);onChange(e.target.value.trim()?e.target.value:'Untitled');}} onBlur={()=>{if(!draft.trim())setDraft('Untitled');}}/>;
}
