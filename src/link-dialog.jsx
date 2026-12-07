import React, { useState } from 'react';
import { X, Link as LinkIcon } from 'lucide-react';
import { websiteHref,documentHref,linkedDocument } from '../lib/links.mjs';
export function LinkDialog({ editor,documents,close }) {
  const existing=editor.getAttributes('link').href||'', internal=linkedDocument(existing);
  const [mode,setMode]=useState(internal?'document':'website'),[url,setUrl]=useState(internal?'':existing),[documentId,setDocumentId]=useState(internal||documents[0]?.id||''),[label,setLabel]=useState(''),[error,setError]=useState('');
  const editing=editor.isActive('link'),selected=!editor.state.selection.empty;
  function submit(event){event.preventDefault();try{
    if(editor.isDestroyed)throw new Error('Select text in a document first.');
    if(mode==='document'&&!documents.some(d=>d.id===documentId))throw new Error('Choose a document.');
    if(mode==='website'&&!url.trim())throw new Error('Enter a website address.');
    const href=mode==='document'?documentHref(documentId):websiteHref(url);
    const chain=editor.chain().focus();
    if(editing||selected)chain.extendMarkRange('link').setLink({href}).run();
    else chain.insertContent({type:'text',text:label.trim()||(mode==='document'?documents.find(d=>d.id===documentId).title:url.trim()),marks:[{type:'link',attrs:{href}}]}).run();
    close();
  }catch(e){setError(e.message);}}
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)close();}}><form className="modal link-dialog" role="dialog" aria-modal="true" aria-labelledby="link-title" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape')close();}}><button className="modal-close" type="button" aria-label="Close link dialog" onClick={close}><X/></button><h2 id="link-title">{editing?'Edit link':'Add a link'}</h2>
    <div className="tabs link-tabs"><button type="button" aria-pressed={mode==='website'} onClick={()=>setMode('website')}>Website</button><button type="button" aria-pressed={mode==='document'} onClick={()=>setMode('document')}>Borg document</button></div>
    {mode==='website'?<label>Website address<input autoFocus value={url} placeholder="google.com or https://example.com" onChange={e=>setUrl(e.target.value)}/></label>:<label>Document<select autoFocus value={documentId} onChange={e=>setDocumentId(e.target.value)}>{documents.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>}
    {!editing&&!selected&&<label>Link text (optional)<input value={label} placeholder={mode==='document'?'Use the document name':'Use the website address'} onChange={e=>setLabel(e.target.value)}/></label>}
    <p>{mode==='website'?'Websites open in a new tab.':'Document links open in Borg and keep working when the document is renamed.'}</p>
    {error&&<p className="dialog-error" role="alert">{error}</p>}<div className="dialog-actions">{editing&&<button type="button" onClick={()=>{editor.chain().focus().extendMarkRange('link').unsetLink().run();close();}}>Remove link</button>}<button type="button" onClick={close}>Cancel</button><button className="primary"><LinkIcon size={16}/> {editing?'Save link':'Insert link'}</button></div>
  </form></div>;
}
