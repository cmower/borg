import React,{useState} from 'react';
import {ChevronDown,ChevronRight,Folder,FolderOpen,FolderSymlink,FileSymlink,FolderPlus,Settings2,Plus,X,History,FileCode2} from 'lucide-react';
import {parentFolder,splitDocumentId,isOrg} from '../lib/locations.mjs';
import './library-locations.css';

export function pathLabel(id,roots){
  const loc=splitDocumentId(id);
  const root=roots.find(r=>r.id===loc?.rootId);
  if(root?.kind==='file')return root.path||loc.relative;
  return loc?[root?.name,...loc.relative.split('/')].filter(Boolean).join(' / '):id;
}

export function LocationTree({items,locations,renderFile,configure,create,createFolder,dropTarget,busy,children,collapsed,toggle}){
  const [main,...links]=locations.roots;
  function renderRoot(root){
    if(root.kind==='file'){
      const item=items.find(f=>f.rootId===root.id);
      if(item)return item.pinned?null:renderFile(item);
      return <button className="location-reconnect" key={root.id} onClick={()=>configure(root)}>
        <FileSymlink size={15}/>{root.name} · {root.offline?'Reconnect':'Link settings'}
      </button>;
    }
    const directories=new Map([['',{folders:[],files:[]}]]);
    function branch(relative){
      if(!directories.has(relative)){
        const folder={relative,folders:[],files:[]};
        directories.set(relative,folder);
        branch(parentFolder(relative)).folders.push(folder);
      }
      return directories.get(relative);
    }
    for(const dir of locations.directories)if(dir.rootId===root.id)branch(dir.relative);
    for(const file of items)if(file.rootId===root.id&&!file.pinned&&(root.id||parentFolder(file.relative)))branch(parentFolder(file.relative)).files.push(file);
    function render(folder){
      const relative=folder.relative||'',top=!relative,key='path:'+root.id+'/'+relative,open=!collapsed.has(key);
      const primary=top&&!root.id, name=top?root.name:relative.split('/').at(-1),title=(root.path||root.name)+(relative?'/'+relative:'');
      const Icon=top&&root.id?FolderSymlink:open?FolderOpen:Folder;
      const over=dropTarget?.rootId===root.id&&dropTarget.directory===relative;
      return <div className={top?'location-group':'library-folder'} key={key}>
        <div data-root-id={root.offline?undefined:root.id} data-directory={relative}
          className={'folder-row '+(primary?'library-heading ':top?'location-header ':'')+(over?'folder-drop':'')}>
          <button className="folder-toggle" aria-expanded={open} title={title} onClick={()=>toggle(key)}>
            {open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}{!primary&&<Icon size={16}/>}<span>{name}</span>
            {root.offline&&<small>Offline</small>}
          </button>
          {primary&&<button className="folder-action" disabled={busy} title="New folder" aria-label="New folder" onClick={()=>createFolder('')}><FolderPlus size={16}/></button>}
          {!root.offline&&<button className="folder-action" disabled={busy} aria-label={primary?'New document':'New document in '+name} title={'New document in '+name} onClick={()=>create({rootId:root.id,directory:relative})}><Plus size={16}/></button>}
          {top&&<button className="folder-action" aria-label={'Settings for '+name} title="Folder settings" onClick={()=>configure(root)}><Settings2 size={14}/></button>}
        </div>
        {open&&<div className={primary?'':'folder-children'}>
          {root.offline?<button className="location-reconnect" onClick={()=>configure(root)}>Reconnect folder…</button>:<>
            {folder.folders.sort((a,b)=>a.relative.localeCompare(b.relative)).map(render)}
            {folder.files.map(f=>renderFile(f))}
            {primary&&children}
            {!primary&&!folder.folders.length&&!folder.files.length&&<span className="folder-empty">No documents</span>}
          </>}
        </div>}
      </div>;
    }
    return render(directories.get(''));
  }
  const linkedOpen=!collapsed.has('linked');
  return <>
    {main&&renderRoot(main)}
    {locations.canConnect&&<section className="linked-section" aria-label="Linked folders and files">
      <div className="folder-row library-heading">
        <button className="folder-toggle" aria-expanded={linkedOpen} onClick={()=>toggle('linked')}>
          {linkedOpen?<ChevronDown size={13}/>:<ChevronRight size={13}/>}<span>Linked</span>
        </button>
        <button className="folder-action" disabled={busy} title="Connect folder" aria-label="Connect folder" onClick={()=>configure({})}><FolderSymlink size={16}/></button>
        <button className="folder-action" disabled={busy} title="Link file" aria-label="Link file" onClick={()=>configure({kind:'file'})}><FileSymlink size={16}/></button>
      </div>
      {linkedOpen&&(links.length?links.map(renderRoot):<button className="link-empty" onClick={()=>configure({})}>Connect a folder or file…</button>)}
    </section>}
  </>;
}

function Form({close,title,submit,children,action,extra}){
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  async function run(callback){
    if(saving)return;
    setSaving(true);setError('');
    try{await callback();close();}catch(e){if(e.name!=='AbortError')setError(e.message);}finally{setSaving(false);}
  }
  return <div className="modal-backdrop" onClick={e=>{if(!saving&&e.target===e.currentTarget)close();}}>
    <form className="modal location-modal" role="dialog" aria-modal="true" aria-labelledby="location-title" onKeyDown={e=>{if(e.key==='Escape'&&!saving)close();}} onSubmit={e=>{e.preventDefault();run(submit);}}>
      <button className="modal-close" type="button" disabled={saving} aria-label="Close" onClick={close}><X/></button>
      <h2 id="location-title">{title}</h2>{children}
      {error&&<p role="alert" className="dialog-error">{error}</p>}
      <div className="dialog-actions">{extra&&extra(run,saving)}<button type="button" disabled={saving} onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving?'Working…':action}</button></div>
    </form>
  </div>;
}

export function LocationDialog({root,close,picker,save}){
  const existing=root.id!==undefined;
  const [single,setSingle]=useState(root.kind==='file');
  const [name,setName]=useState(root.name||''),[path,setPath]=useState(''),[format,setFormat]=useState(root.format||'org'),[agenda,setAgenda]=useState(root.agenda!==false);
  const type=single?'file':'folder';
  return <Form title={existing?single?'Link settings':'Folder settings':single?'Link file':'Connect folder'} close={close} action={root.offline?'Reconnect':existing?'Save':picker?'Choose '+type+'…':'Connect'}
    submit={()=>save({action:root.offline?'reconnect':existing?'update':'connect',id:root.id,...(single?{kind:'file'}:{format}),...(name.trim()?{name:name.trim()}:{}),...(path.trim()?{path:path.trim()}:{}),agenda})}
    extra={root.id?(run,saving)=><button type="button" className="folder-delete" disabled={saving} onClick={()=>{if(window.confirm('Disconnect '+root.name+'? All files will stay where they are.'))run(()=>save({action:'disconnect',id:root.id}));}}>Disconnect</button>:null}>
    {existing?<p className="small muted">{root.path}</p>:<>
      <div className="link-types">{[false,true].map(file=><button type="button" aria-pressed={single===file} key={String(file)} onClick={()=>{setSingle(file);setPath('');}}>{file?<FileSymlink size={16}/>:<FolderSymlink size={16}/>}{file?'File':'Folder'}</button>)}</div>
      <p>{single?'Link one .org or .borg file. Changes are saved to the original file.':'Open .org and .borg files in place, including subfolders. Changes are saved to the original files.'}</p>
      {!picker&&<label>Full {type} path<input required autoFocus value={path} onChange={e=>setPath(e.target.value)}/></label>}
    </>}
    {single&&picker&&<p className="small muted">For Emacs lock and auto-save detection, connect the containing folder. A single file gives Borg access only to that file.</p>}
    {!root.offline&&<>
      {!single&&<><label>Sidebar name<input required={existing} autoFocus={existing} placeholder="Use folder name" value={name} maxLength={100} onChange={e=>setName(e.target.value)}/></label>
      <label>Default for new documents<select value={format} onChange={e=>setFormat(e.target.value)}><option value="borg">Borg (.borg)</option><option value="org">Org (.org)</option></select></label></>}
      <label className="location-check"><input type="checkbox" checked={agenda} onChange={e=>setAgenda(e.target.checked)}/>Include tasks in Agenda and Review</label>
    </>}
  </Form>;
}

export function NewFileDialog({initial,locations,create,close,virtual}){
  const [title,setTitle]=useState(initial.title||''),[rootId,setRoot]=useState(initial.rootId||''),[directory,setDirectory]=useState(initial.directory||'');
  const rootFor=id=>locations.roots.find(r=>r.id===id);
  const [format,setFormat]=useState(initial.format||rootFor(rootId)?.format||'borg');
  const directories=locations.directories.filter(d=>d.rootId===rootId).map(d=>d.relative).sort();
  const label=initial.copy?'Save as '+(format==='org'?'Org':'Borg'):'New document';
  return <Form title={label} close={close} action={initial.copy?'Save copy':'Create document'} submit={()=>create({title:title.trim()||'Untitled',rootId,directory,format,copy:initial.copy})}>
    <label>Document name<input autoFocus maxLength="300" placeholder="Projects, daily notes, a new idea…" value={title} onChange={e=>setTitle(e.target.value)}/></label>
    {!virtual&&<>
      {locations.roots.filter(r=>!r.offline&&r.kind!=='file').length>1&&<label>Location<select value={rootId} onChange={e=>{const id=e.target.value;setRoot(id);setDirectory('');if(!initial.copy)setFormat(rootFor(id).format);}}>{locations.roots.filter(r=>!r.offline&&r.kind!=='file').map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
      {directories.length>0&&<label>Folder<select value={directory} onChange={e=>setDirectory(e.target.value)}><option value="">{rootFor(rootId)?.name}</option>{directories.map(dir=><option key={dir} value={dir}>{dir}</option>)}</select></label>}
    </>}
    {!initial.copy&&<label>File format<select value={format} onChange={e=>setFormat(e.target.value)}><option value="borg">Borg (.borg)</option><option value="org">Org (.org)</option></select></label>}
    <p className="small muted">{initial.copy?'Creates a separate file. Tasks in both copies can appear in Agenda. '+(format==='org'?'Some rich formatting may be simplified.':'Org directives and unsupported markup may be omitted.') :format==='org'?'Plain text you can edit in Emacs. Use Source for advanced Org syntax.':'Full rich text and image tools. You can export an Org copy later.'}</p>
  </Form>;
}

export function FileBar({file,roots,toggle,review}){
  const org=isOrg(file.id),linked=splitDocumentId(file.id)?.rootId;
  if(!org&&!linked)return null;
  const label=pathLabel(file.id,roots);
  return <><div className="source-controls">
    <span title={label}>{label}</span>
    {org&&<button onClick={toggle}><FileCode2 size={15}/>{file.raw?'Visual editor':'Source'}</button>}
    <button onClick={()=>review(true)}><History size={15}/>History</button>
  </div>
  {(file.lock||file.emacsRecovery)&&<div className="source-warning" role="alert">{file.lock?'Emacs may have unsaved changes.':'A recent Emacs auto-save is available.'} Saving to this file is paused. <button onClick={()=>review(false)}>Review changes</button></div>}
  {file.warnings?.length>0&&!file.raw&&<details className="source-warning"><summary>Some Org content is preserved in Source</summary>{file.warnings.map((w,i)=><p key={i}>{String(w)}</p>)}</details>}
  </>;
}
