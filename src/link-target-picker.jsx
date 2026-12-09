import React,{useEffect,useRef,useState} from 'react';
import {ChevronRight,ChevronDown,FileText,Folder,Image,Table2,Sigma,Hash,Search} from 'lucide-react';
import {referenceOutline,filterReferenceOutline} from '../lib/references.mjs';
import {libraryTree} from '../lib/folders.mjs';

export function LinkTargetPicker({documents,workspace,loadDocument,documentId,target,choose}) {
  const [query,setQuery]=useState(''),[expanded,setExpanded]=useState(new Set(documentId?['doc:'+documentId]:[])),[searchClosed,setSearchClosed]=useState(new Set()),[cache,setCache]=useState({}),[searching,setSearching]=useState(false);
  const cacheRef=useRef({}),pending=useRef(new Map()),loader=useRef(loadDocument),alive=useRef(true);loader.current=loadDocument;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  function remember(id,value){cacheRef.current={...cacheRef.current,[id]:value};if(alive.current)setCache(cacheRef.current);}
  function ensure(id,retry=false){
    if(cacheRef.current[id]?.outline&&!retry)return Promise.resolve(cacheRef.current[id]);
    if(pending.current.has(id))return pending.current.get(id);
    remember(id,{loading:true});
    const request=loader.current(id).then(doc=>{const value={outline:referenceOutline(doc)};remember(id,value);return value;}).catch(e=>{remember(id,{error:e.message});return null;}).finally(()=>pending.current.delete(id));
    pending.current.set(id,request);return request;
  }
  useEffect(()=>{let folder=workspace.documentFolders?.[documentId];const keys=[],seen=new Set();while(folder&&!seen.has(folder)){seen.add(folder);keys.push('folder:'+folder);folder=(workspace.folders||[]).find(f=>f.id===folder)?.parentId;}if(keys.length)setExpanded(old=>new Set([...old,...keys]));if(documentId)ensure(documentId).then(value=>{
    if(!value||!target||!alive.current)return;
    function path(items){for(const item of items){if((item.targetId||item.sectionId)===target)return [item];const found=path(item.children||[]);if(found)return [item,...found];}}
    const found=path(value.outline)||[];
    setExpanded(old=>new Set([...old,'doc:'+documentId,...found.map(t=>documentId+'#'+(t.targetId||t.sectionId))]));
  });},[documentId]);
  useEffect(()=>{
    if(!query.trim()){setSearching(false);return;}
    let cancelled=false;setSearchClosed(new Set());setSearching(true);
    const timer=setTimeout(async()=>{
      setSearching(true);const queue=documents.filter(d=>!cacheRef.current[d.id]?.outline).map(d=>d.id);
      const worker=async()=>{while(queue.length&&!cancelled)await ensure(queue.shift());};
      await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));if(!cancelled)setSearching(false);
    },180);
    return()=>{cancelled=true;clearTimeout(timer);};
  },[query,documents]);
  const term=query.trim().toLowerCase(),root=libraryTree(documents,workspace);
  const isOpen=key=>term?!searchClosed.has(key):expanded.has(key);
  function toggle(key,id){if(term)setSearchClosed(old=>{const next=new Set(old);next.has(key)?next.delete(key):next.add(key);return next;});else setExpanded(old=>{const next=new Set(old);next.has(key)?next.delete(key):next.add(key);return next;});if(id)ensure(id);}
  function arrow(key,label,id){return <button type="button" className="link-branch-toggle" aria-label={(isOpen(key)?'Collapse ':'Expand ')+label} aria-expanded={isOpen(key)} onClick={()=>toggle(key,id)}>{isOpen(key)?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>;}
  function refs(items,file){return items.map(item=>{
    const key=file.id+'#'+(item.targetId||item.sectionId),hasChildren=item.children.length>0,Icon={Section:Hash,Figure:Image,Table:Table2,Equation:Sigma,Date:Hash}[item.kind];
    return <li key={key}><div className="link-target-row">{hasChildren?arrow(key,'section '+item.label):<span className="link-branch-spacer"/>}<button type="button" className="link-target-choice" aria-pressed={documentId===file.id&&target===(item.targetId||item.sectionId)} title={item.label} onClick={()=>choose(file.id,item.targetId||item.sectionId)}><Icon size={14}/><span>{item.label}</span></button></div>{hasChildren&&isOpen(key)&&<ul>{refs(item.children,file)}</ul>}</li>;
  });}
  function doc(file,inheritedMatch=false){
    const entry=cache[file.id],nameMatch=inheritedMatch||(file.title+' '+file.id).toLowerCase().includes(term),items=entry?.outline?(term&&!nameMatch?filterReferenceOutline(entry.outline,term):entry.outline):[];
    if(term&&!nameMatch&&!items.length)return null;
    const key='doc:'+file.id,open=isOpen(key);
    return <li key={key}><div className="link-target-row">{arrow(key,'document '+file.title,file.id)}<button type="button" className="link-target-choice" aria-label={'Link to document '+file.title} aria-pressed={documentId===file.id&&!target} title={file.id+' · Whole document'} onClick={()=>choose(file.id,'')}><FileText size={15}/><span>{file.title}</span><small>Document</small></button></div>
      {open&&<ul>{!entry||entry.loading?<li className="link-tree-message" role="status">Loading outline…</li>:entry.error?<li className="link-tree-message"><span role="alert">{entry.error}</span><button type="button" onClick={()=>ensure(file.id,true)}>Retry</button></li>:items.length?refs(items,file):<li className="link-tree-message">No sections</li>}</ul>}
    </li>;
  }
  function folder(f,inheritedMatch=false){
    const nameMatch=inheritedMatch||!!term&&f.name.toLowerCase().includes(term),children=[...f.folders.map(child=>folder(child,nameMatch)),...f.documents.map(file=>doc(file,nameMatch))].filter(Boolean);
    if(term&&!nameMatch&&!children.length)return null;
    const key='folder:'+f.id;
    return <li key={key}><div className="link-target-row link-folder-row">{arrow(key,'folder '+f.name)}<button type="button" onClick={()=>toggle(key)}><Folder size={15}/><span>{f.name}</span></button></div>{isOpen(key)&&<ul>{children.length?children:<li className="link-tree-message">Empty folder</li>}</ul>}</li>;
  }
  const items=[...root.folders.map(f=>folder(f)),...root.documents.map(file=>doc(file))].filter(Boolean);
  function collapseAll(){setQuery('');setExpanded(new Set());}
  return <div className="link-target-picker"><label className="link-target-search"><Search size={16}/><input aria-label="Find link target" value={query} placeholder="Find a document, section, figure…" onChange={e=>setQuery(e.target.value)}/></label><div className="link-tree-tools"><span>{searching?'Searching outlines…':'Choose a target; use arrows to unfold.'}</span><button type="button" onClick={collapseAll}>Collapse all</button></div><ul className="link-target-tree" aria-label="Link destinations">{items.length?items:<li className="link-tree-message">{searching?'Searching…':'No matching targets.'}</li>}</ul></div>;
}
