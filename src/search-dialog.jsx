import React, { useEffect, useRef, useState } from 'react';
import { Search, X, FileText, ArrowRight } from 'lucide-react';
function Match({ text, query }) {
  const needle=query.trim().toLowerCase(); if(!needle)return text;
  const parts=[];let start=0,index;
  while((index=text.toLowerCase().indexOf(needle,start))>=0){parts.push(text.slice(start,index),<mark key={index}>{text.slice(index,index+needle.length)}</mark>);start=index+needle.length;}
  parts.push(text.slice(start));return parts;
}
export function SearchDialog({ api, close, open }) {
  const [query,setQuery]=useState(''),[results,setResults]=useState([]),[count,setCount]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState(''),[active,setActive]=useState(0);
  const list=useRef();
  useEffect(()=>{
    const abort=new AbortController();setActive(0);setError('');
    if(!query.trim()){setResults([]);setCount(0);setLoading(false);return;}
    setLoading(true);setResults([]);
    const timer=setTimeout(()=>api('/api/search?q='+encodeURIComponent(query),{signal:abort.signal}).then(data=>{if(!abort.signal.aborted){setResults(data.results);setCount(data.count);if(data.errors?.length)setError('Some unreadable documents could not be searched.');}}).catch(e=>{if(!abort.signal.aborted)setError(e.message);}).finally(()=>{if(!abort.signal.aborted)setLoading(false);}),160);
    return()=>{clearTimeout(timer);abort.abort();};
  },[query]);
  function choose(result){close();open(result.id,result.sectionId);}
  function key(e){
    if(e.key==='Escape')close();
    if(['ArrowDown','ArrowUp'].includes(e.key)&&results.length){e.preventDefault();const next=(active+(e.key==='ArrowDown'?1:-1)+results.length)%results.length;setActive(next);list.current?.children[next]?.scrollIntoView({block:'nearest'});}
    if(e.key==='Enter'&&e.target.tagName==='INPUT'&&results[active]){e.preventDefault();choose(results[active]);}
  }
  return <div className="modal-backdrop search-backdrop" onClick={e=>{if(e.target===e.currentTarget)close();}} onKeyDown={key}><div className="modal search-dialog" role="dialog" aria-modal="true" aria-labelledby="search-title">
    <div className="search-dialog-heading"><Search size={21}/><h2 id="search-title">Search your collective</h2><button aria-label="Close search" onClick={close}><X size={20}/></button></div>
    <input autoFocus type="search" aria-label="Search all documents" aria-controls="search-results" aria-activedescendant={results[active]?'search-result-'+active:undefined} placeholder="Find text, sections, tags, captions, or code…" maxLength={200} value={query} onChange={e=>setQuery(e.target.value)}/>
    <p className="search-count" role="status">{loading?'Searching…':query.trim()?`${count} match${count===1?'':'es'}${count>100?' · showing the first 100':''}`:'Search across all your documents, including folded sections.'}</p>
    {error&&<p role="alert" className="dialog-error">{error}</p>}<div className="search-results" id="search-results" ref={list}>
      {results.map((result,index)=><button type="button" id={'search-result-'+index} key={JSON.stringify([result.id,result.sectionId,result.sectionTitle])} className={'search-result '+(active===index?'active':'')} onFocus={()=>setActive(index)} onMouseEnter={()=>setActive(index)} onClick={()=>choose(result)}><span className="search-result-document"><FileText size={15}/><Match text={result.title} query={query}/><ArrowRight size={15}/></span><strong><Match text={result.sectionTitle} query={query}/></strong>{result.trail&&<small>{result.trail}</small>}<p><Match text={result.snippet} query={query}/></p></button>)}
      {!loading&&query.trim()&&!results.length&&<div className="search-empty">No matches. Try a shorter phrase.</div>}
    </div><div className="search-key-hint">↑ ↓ to choose · Enter to open · Esc to close</div>
  </div></div>;
}
