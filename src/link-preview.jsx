import {StyledImage} from './image-style';
import {assetURL} from './client.mjs';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ExternalLink,ArrowUpRight,FileText,Globe} from 'lucide-react';
import {linkedTarget} from '../lib/links.mjs';
import {documentPreview} from '../lib/link-preview.mjs';
import {MathPreview} from './rich-blocks';

export function LinkPreview({loadDocument,onNavigate}) {
  const [hover,setHover]=useState(null),[preview,setPreview]=useState(null),[error,setError]=useState(''),[position,setPosition]=useState({left:0,top:0});
  const card=useRef(),active=useRef(null),showTimer=useRef(),hideTimer=useRef(),latest=useRef({loadDocument,onNavigate});latest.current={loadDocument,onNavigate};
  function cancelHide(){clearTimeout(hideTimer.current);}
  function close(){clearTimeout(showTimer.current);cancelHide();active.current=null;setHover(null);}
  useEffect(()=>{
    const anchorFor=target=>target?.closest?.('.tiptap a[href]');
    function enter(event){
      if(card.current?.contains(event.target)){cancelHide();return;}
      const anchor=anchorFor(event.target);if(!anchor)return;
      if(anchor===active.current){cancelHide();return;}
      close();active.current=anchor;
      const href=anchor.getAttribute('data-borg-href')||anchor.getAttribute('href');if(!linkedTarget(href)&&! /^(https?:\/\/|mailto:)/i.test(href))return;
      showTimer.current=setTimeout(()=>{if(!anchor.isConnected)return;setPreview(null);setError('');setHover({anchor,href});},event.type==='focusin'?0:350);
    }
    function leave(event){if(!anchorFor(event.target)&&!card.current?.contains(event.target))return;if(active.current?.contains(event.relatedTarget)||card.current?.contains(event.relatedTarget))return;clearTimeout(showTimer.current);hideTimer.current=setTimeout(close,180);}
    const outside=event=>{if(!card.current?.contains(event.target))close();};
    const key=event=>{if(event.key==='Escape')close();};
    const scroll=event=>{if(!card.current?.contains(event.target))close();};
    document.addEventListener('mouseover',enter,true);document.addEventListener('mouseout',leave,true);document.addEventListener('focusin',enter,true);document.addEventListener('focusout',leave,true);document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key,true);window.addEventListener('scroll',scroll,true);window.addEventListener('resize',close);
    return()=>{clearTimeout(showTimer.current);cancelHide();document.removeEventListener('mouseover',enter,true);document.removeEventListener('mouseout',leave,true);document.removeEventListener('focusin',enter,true);document.removeEventListener('focusout',leave,true);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key,true);window.removeEventListener('scroll',scroll,true);window.removeEventListener('resize',close);};
  },[]);
  const internal=hover?linkedTarget(hover.href):null;
  useEffect(()=>{
    if(!hover)return;let cancelled=false;
    if(internal)latest.current.loadDocument(internal.id).then(doc=>{if(!cancelled)setPreview(documentPreview(doc,internal));}).catch(e=>{if(!cancelled)setError(e.message);});
    // Keep all preview DOM outside ProseMirror. Mutating the anchor's attributes
    // would make its observer recreate the link and lose focus/hover geometry.
    return()=>{cancelled=true;};
  },[hover]);
  useLayoutEffect(()=>{
    if(!hover||!card.current)return;
    const anchor=hover.anchor.getBoundingClientRect(),box=card.current.getBoundingClientRect();
    const left=Math.max(12,Math.min(anchor.left,window.innerWidth-box.width-12));
    const below=anchor.bottom+8,top=below+box.height<=window.innerHeight-12?below:Math.max(12,anchor.top-box.height-8);
    setPosition({left,top});
  },[hover,preview,error]);
  if(!hover)return null;
  let website;try{website=internal?null:new URL(hover.href);}catch{return null;}const isMail=website?.protocol==='mailto:';
  return createPortal(<aside ref={card} id="borg-link-preview" className="link-hover-card" role="region" aria-label="Link preview" style={position} onPointerEnter={cancelHide} onFocus={cancelHide}>
    <div className="link-preview-kind">{internal?<FileText size={14}/>:<Globe size={14}/>} {internal?preview?.kind||'Borg document':isMail?'Email':'Website'}</div>
    {internal?<>{error?<p className="dialog-error" role="status">{error}</p>:!preview?<p role="status">Loading preview…</p>:<>
      <strong>{preview.title}</strong>{preview.trail&&<div className="link-preview-trail">{preview.trail}</div>}{preview.subtitle&&preview.subtitle!==preview.trail&&<div className="link-preview-subtitle">{preview.subtitle}</div>}
      {preview.image&&<StyledImage className="link-preview-image" attrs={preview.imageAttrs||{src:preview.image}} alt={preview.text}/>}
      {preview.latex!==undefined&&<div className="link-preview-math"><MathPreview latex={preview.latex} display={!preview.inline}/></div>}
      {preview.table&&<table className="link-preview-table"><tbody>{preview.table.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table>}
      {preview.text&&<p>{preview.text}</p>}{preview.sections?.length>0&&<ul>{preview.sections.map((title,i)=><li key={i}>{title}</li>)}</ul>}
    </>}<button type="button" className="link-preview-open" disabled={!!error} onClick={()=>{close();latest.current.onNavigate(internal.id,internal.sectionId,internal.targetId);}}>Open destination <ArrowUpRight size={15}/></button></>:<>
      <strong>{isMail?website.pathname:website.hostname}</strong><p className="link-preview-address">{hover.href}</p><a className="link-preview-open" href={hover.href} target="_blank" rel="noopener noreferrer" onClick={close}>{isMail?'Write email':'Open in new tab'} <ExternalLink size={14}/></a>
    </>}
  </aside>,document.body);
}
