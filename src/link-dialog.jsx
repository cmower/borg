import React, { useEffect, useState } from 'react';
import { X, Link as LinkIcon } from 'lucide-react';
import { websiteHref, documentHref, linkedTarget } from '../lib/links.mjs';
import { referenceTargets } from '../lib/references.mjs';
export function LinkDialog({ editor, documents, loadDocument, close }) {
  const existing = editor.getAttributes('link').href || '', internal = linkedTarget(existing);
  const [mode,setMode] = useState(internal?'document':'website'), [url,setUrl] = useState(internal?'':existing), [documentId,setDocumentId] = useState(internal?.id||documents[0]?.id||''), [label,setLabel] = useState(''), [error,setError] = useState('');
  const [targets,setTargets] = useState([]), [target,setTarget] = useState(internal?.targetId || internal?.sectionId || ''), [loading,setLoading] = useState(false);
  const editing=editor.isActive('link'), selected=!editor.state.selection.empty;
  useEffect(() => {
    if (mode !== 'document' || !documentId) return;
    let cancelled = false; setLoading(true); setError(''); setTargets([]);
    loadDocument(documentId).then(doc => { if(!cancelled)setTargets(referenceTargets(doc)); }).catch(e => { if(!cancelled)setError(e.message); }).finally(() => { if(!cancelled)setLoading(false); });
    return () => { cancelled = true; };
  }, [documentId,mode]);
  function submit(event) { event.preventDefault(); try {
    if(editor.isDestroyed)throw new Error('Select text in a document first.');
    if(mode==='document'&&!documents.some(d=>d.id===documentId))throw new Error('Choose a document.');
    if(mode==='website'&&!url.trim())throw new Error('Enter a website address.');
    const destination=targets.find(t=>(t.targetId||t.sectionId)===target);
    if(mode==='document'&&target&&!destination)throw new Error('This target is no longer available. Choose another target.');
    const href=mode==='document'?documentHref(documentId,destination?.sectionId,destination?.targetId):websiteHref(url);
    const chain=editor.chain().focus();
    if(editing||selected)chain.extendMarkRange('link').setLink({href}).run();
    else chain.insertContent({type:'text',text:label.trim()||(mode==='document'?destination?.label||documents.find(d=>d.id===documentId).title:url.trim()),marks:[{type:'link',attrs:{href}}]}).run();
    close();
  } catch(e) { setError(e.message); } }
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)close();}}><form className="modal link-dialog" role="dialog" aria-modal="true" aria-labelledby="link-title" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape')close();}}><button className="modal-close" type="button" aria-label="Close link dialog" onClick={close}><X/></button><h2 id="link-title">{editing?'Edit link':'Add a link'}</h2>
    <div className="tabs link-tabs"><button type="button" aria-pressed={mode==='website'} onClick={()=>setMode('website')}>Website</button><button type="button" aria-pressed={mode==='document'} onClick={()=>setMode('document')}>Borg document</button></div>
    {mode==='website'?<label>Website address<input autoFocus value={url} placeholder="google.com or https://example.com" onChange={e=>setUrl(e.target.value)}/></label>:<><label>Document<select aria-label="Document" autoFocus value={documentId} onChange={e=>{setDocumentId(e.target.value);setTarget('');}}>{documents.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label><label>Link to<select aria-label="Link target" disabled={loading} value={target} onChange={e=>setTarget(e.target.value)}><option value="">{loading?'Loading targets…':'Whole document'}</option>{['Section','Figure','Table','Equation'].map(kind=><optgroup key={kind} label={kind+'s'}>{targets.filter(t=>t.kind===kind).map(t=><option key={t.targetId||t.sectionId} value={t.targetId||t.sectionId}>{t.label}{kind!=='Section'?' — '+t.trail:''}</option>)}</optgroup>)}</select></label></>}
    {!editing&&!selected&&<label>Link text (optional)<input value={label} placeholder={mode==='document'?'Use the target name':'Use the website address'} onChange={e=>setLabel(e.target.value)}/></label>}
    <p>{mode==='website'?'Websites open in a new tab.':'Section, figure, table, and equation links open their location, including folded sections.'}</p>
    {error&&<p className="dialog-error" role="alert">{error}</p>}<div className="dialog-actions">{editing&&<button type="button" onClick={()=>{editor.chain().focus().extendMarkRange('link').unsetLink().run();close();}}>Remove link</button>}<button type="button" onClick={close}>Cancel</button><button className="primary" disabled={mode==='document'&&loading}><LinkIcon size={16}/> {editing?'Save link':'Insert link'}</button></div>
  </form></div>;
}
