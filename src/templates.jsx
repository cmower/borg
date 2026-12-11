import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Plus,X,Trash2,Copy,ArrowUp,ArrowDown,ChevronDown,ChevronRight,Layers} from 'lucide-react';
import {newTemplate,procurementTemplate,templateSection,validateTemplates,instantiateTemplate} from '../lib/templates.mjs';

function Modal({title,children,close,busy=false,submit}){
  const ref=useRef();
  useEffect(()=>{const previous=document.activeElement;(ref.current?.querySelector('input')||ref.current?.querySelector('button'))?.focus();return()=>{if(previous?.isConnected)previous.focus();};},[]);
  function key(e){
    if(e.key==='Escape'&&!busy){e.preventDefault();close();}
    if(e.key==='Tab'){
      const items=[...ref.current.querySelectorAll('input,select,textarea,button')].filter(el=>!el.disabled&&el.getClientRects().length);
      if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}
      else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}
    }
  }
  return <div className="modal-backdrop"><form ref={ref} className="modal template-modal" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit} onKeyDown={key}>
    <button type="button" className="modal-close" aria-label="Close template dialog" disabled={busy} onClick={close}><X/></button><h2>{title}</h2>{children}
  </form></div>;
}

export function TemplatesPage({templates=[],save,busy,query}){
  const [editing,setEditing]=useState(null),[error,setError]=useState(''),[removed,setRemoved]=useState(null);
  async function remove(id){try{await save(templates.filter(t=>t.id!==id));setRemoved(templates.find(t=>t.id===id));setError('');}catch(e){setError(e.message);}}
  async function restore(){try{await save([...templates,removed]);setRemoved(null);setError('');}catch(e){setError(e.message);}}
  return <main className="templates-page"><header><div><div className="eyebrow">REPEAT THE STRUCTURE</div><h1>Templates</h1><p>A familiar outline, ready for a new idea.</p></div><button className="primary" disabled={busy} onClick={()=>setEditing(newTemplate())}><Plus size={17}/> New template</button></header>
    <p>Right-click a section’s + to use a template. Each copy becomes ordinary, editable sections.</p>
    {error&&<p role="alert" className="dialog-error">{error}</p>}
    {removed&&<p role="status">“{removed.name}” removed. <button disabled={busy} onClick={restore}>Undo</button></p>}
    <div className="template-cards">{templates.filter(t=>t.name.toLowerCase().includes(query.toLowerCase())).map(t=><article key={t.id}><Layers size={23}/><div><h2>{t.name}</h2><small>{t.fields.length} variables · {t.sections.length} top-level sections</small></div><button disabled={busy} onClick={()=>setEditing(structuredClone(t))}>Edit</button><button aria-label={'Duplicate template '+t.name} disabled={busy} onClick={()=>setEditing({...structuredClone(t),id:crypto.randomUUID(),name:(t.name+' copy').slice(0,150)})}><Copy size={17}/></button><button aria-label={'Delete template '+t.name} disabled={busy} onClick={()=>remove(t.id)}><Trash2 size={17}/></button></article>)}</div>
    {!templates.length&&<p className="template-empty">Start from scratch, or try a procurement template with an item name and linked deadlines.</p>}
    <button className="template-example" disabled={busy} onClick={()=>setEditing(procurementTemplate())}><Plus size={16}/> Use procurement example</button>
    {editing&&<TemplateEditor initial={editing} close={()=>setEditing(null)} save={async value=>{validateTemplates([value]);await save([...templates.filter(t=>t.id!==value.id),value]);setEditing(null);}}/>}
  </main>;
}

function TemplateEditor({initial,save,close}){
  const [value,setValue]=useState(initial),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const dirty=JSON.stringify(initial)!==JSON.stringify(value);
  useEffect(()=>{if(!dirty)return;const unload=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload);},[dirty]);
  const patch=changes=>setValue(v=>({...v,...changes}));
  async function submit(e){e.preventDefault();setSaving(true);setError('');try{await save(value);}catch(err){setError(err.message);}finally{setSaving(false);}}
  return <Modal title="Edit template" close={close} busy={saving} submit={submit}><fieldset disabled={saving}>
    <label>Template name<input autoFocus value={value.name} maxLength={150} required onChange={e=>patch({name:e.target.value})}/></label>
    <h3>Variables</h3><p className="template-hint">Define what to ask for each time. Use <code>{'{{item}}'}</code> in titles, notes, or tags to insert a variable named <code>item</code>.</p>
    {value.fields.map((field,index)=><div className="template-variable" key={index}>
      <label>Key<input aria-label={'Variable '+(index+1)+' key'} value={field.key} maxLength={40} pattern="[a-zA-Z][a-zA-Z0-9_]*" required onChange={e=>patch({fields:value.fields.map((f,i)=>i===index?{...f,key:e.target.value}:f)})}/></label>
      <label>Prompt<input aria-label={'Variable '+(index+1)+' prompt'} value={field.label} maxLength={100} required onChange={e=>patch({fields:value.fields.map((f,i)=>i===index?{...f,label:e.target.value}:f)})}/></label>
      <label>Type<select value={field.type} onChange={e=>patch({fields:value.fields.map((f,i)=>i===index?{...f,type:e.target.value}:f)})}><option value="text">Text</option><option value="date">Date</option></select></label>
      <button type="button" aria-label={'Remove variable '+(field.label||index+1)} onClick={()=>patch({fields:value.fields.filter((_,i)=>i!==index)})}><Trash2 size={16}/></button>
    </div>)}
    <button type="button" disabled={value.fields.length>=30} onClick={()=>patch({fields:[...value.fields,{key:'',label:'',type:'text'}]})}><Plus size={15}/> Add variable</button>
    <h3>Section outline</h3><p className="template-hint">Date offsets are calendar days: 0 uses the chosen date, 7 is one week later, −7 is a week earlier.</p>
    <TemplateOutline items={value.sections} fields={value.fields} change={sections=>patch({sections})}/>
    {error&&<p className="dialog-error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" onClick={close}>Cancel</button><button className="primary">{saving?'Saving…':'Save template'}</button></div>
  </fieldset></Modal>;
}

function DateRule({label,value,fields,onChange}){
  const dates=fields.filter(f=>f.type==='date'&&f.key);
  return <div className="template-date-rule"><label>{label}<select value={value?.field||''} onChange={e=>onChange(e.target.value?{field:e.target.value,offset:value?.offset||0}:null)}><option value="">No date</option>{value&&!dates.some(f=>f.key===value.field)&&<option value={value.field}>{value.field} (missing variable)</option>}{dates.map(f=><option key={f.key} value={f.key}>{f.label||f.key}</option>)}</select></label>{value&&<label>Offset (days)<input type="number" min="-36500" max="36500" step="1" required value={value.offset} onChange={e=>onChange({...value,offset:e.target.value===''?'':Number(e.target.value)})}/></label>}</div>;
}

function TemplateOutline({items,fields,change,depth=0}){
  function patch(id,value){change(items.map(s=>s.id===id?{...s,...value}:s));}
  function move(index,delta){const next=[...items];[next[index],next[index+delta]]=[next[index+delta],next[index]];change(next);}
  return <div className="template-outline">{items.map((item,index)=><TemplateNode key={item.id} item={item} fields={fields} depth={depth} patch={value=>patch(item.id,value)} up={index>0?()=>move(index,-1):null} down={index<items.length-1?()=>move(index,1):null} remove={()=>change(items.filter(s=>s.id!==item.id))}/>)}<button type="button" className="template-add" onClick={()=>change([...items,templateSection()])}><Plus size={15}/>{depth?'Add subsection':'Add section'}</button></div>;
}
function TemplateNode({item,fields,depth,patch,up,down,remove}){
  const [folded,setFolded]=useState(false);
  return <article className="template-node"><header><button type="button" aria-label={folded?'Expand template section':'Collapse template section'} aria-expanded={!folded} onClick={()=>setFolded(!folded)}>{folded?<ChevronRight size={17}/>:<ChevronDown size={17}/>}</button><input aria-label="Template section title" value={item.title} maxLength={500} onChange={e=>patch({title:e.target.value})}/><button type="button" aria-label="Move template section up" disabled={!up} onClick={up}><ArrowUp size={15}/></button><button type="button" aria-label="Move template section down" disabled={!down} onClick={down}><ArrowDown size={15}/></button><button type="button" aria-label={'Remove template section '+item.title} onClick={remove}><Trash2 size={15}/></button></header>
    {!folded&&<div className="template-node-body"><div className="template-node-fields"><label>Status<select value={item.status} onChange={e=>patch({status:e.target.value})}><option value="">Note</option>{['TODO','DONE','CANCELLED'].map(s=><option key={s}>{s}</option>)}</select></label><label>Priority<select value={item.priority} onChange={e=>patch({priority:e.target.value})}><option value="">None</option>{['A','B','C'].map(s=><option key={s}>{s}</option>)}</select></label><label>Tags<input value={item.tags} maxLength={3000} placeholder="Comma-separated" onChange={e=>patch({tags:e.target.value})}/></label></div>
    <div className="template-node-fields"><DateRule label="Deadline" value={item.deadline} fields={fields} onChange={deadline=>patch({deadline})}/><DateRule label="Scheduled" value={item.scheduled} fields={fields} onChange={scheduled=>patch({scheduled})}/></div>
    <label>Notes<textarea rows={2} maxLength={20000} value={item.notes} onChange={e=>patch({notes:e.target.value})}/></label>
    {depth<15&&<TemplateOutline items={item.children} fields={fields} depth={depth+1} change={children=>patch({children})}/>}</div>}
  </article>;
}

export function TemplateMenu({menu,templates,choose,manage,close}){
  const ref=useRef(),[position,setPosition]=useState({left:menu.x,top:menu.y});
  useLayoutEffect(()=>{const box=ref.current.getBoundingClientRect();setPosition({left:Math.max(8,Math.min(menu.x,innerWidth-box.width-8)),top:Math.max(8,Math.min(menu.y,innerHeight-box.height-8))});ref.current.querySelector('button')?.focus();},[menu]);
  useEffect(()=>{const outside=e=>{if(!ref.current?.contains(e.target))close();};const dismiss=()=>close();document.addEventListener('pointerdown',outside);window.addEventListener('resize',dismiss);return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',dismiss);};},[close]);
  function key(e){const buttons=[...ref.current.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();close();menu.anchor?.focus();}if(e.key==='Tab')close();if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}}
  return <div ref={ref} className="document-menu template-menu" role="menu" aria-label="Section templates" style={position} onKeyDown={key} onContextMenu={e=>e.preventDefault()}><div className="menu-document-title">Add from template</div>{templates.map(t=><button key={t.id} role="menuitem" onClick={()=>choose(t)}><Layers size={16}/>{t.name}</button>)}{!templates.length&&<p>No templates yet.</p>}<button role="menuitem" onClick={manage}><Plus size={16}/>Manage templates…</button></div>;
}

export function UseTemplateDialog({template,parentDepth,insert,close}){
  const [values,setValues]=useState({}),[error,setError]=useState('');
  const [preview,setPreview]=useState(null);
  useEffect(()=>{try{setPreview(instantiateTemplate(template,values,{parentDepth}));}catch{setPreview(null);}},[template,values,parentDepth]);
  function submit(e){e.preventDefault();try{insert(template,values);close();}catch(err){setError(err.message);}}
  const outline=items=><ul>{items.map(s=><li key={s.id}><strong>{s.title||'Untitled section'}</strong>{s.status&&<span className={'status-badge status-'+s.status}>{s.status}</span>}{s.deadline&&<small>Due {new Date(s.deadline+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</small>}{s.children.length>0&&outline(s.children)}</li>)}</ul>;
  return <Modal title={template.name} close={close} submit={submit}>{template.fields.map(field=><label key={field.key}>{field.label}<input required type={field.type==='date'?'date':'text'} maxLength={2000} value={values[field.key]||''} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))}/></label>)}{preview&&<div className="template-preview"><h3>Sections to add</h3>{outline(preview)}</div>}{error&&<p className="dialog-error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" onClick={close}>Cancel</button><button className="primary">Add sections</button></div></Modal>;
}
