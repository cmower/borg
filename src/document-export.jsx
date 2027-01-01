import {StyledImage} from './image-style';
import {assetURL,appBase} from './client.mjs';
import {hostedHref} from './link-paths.mjs';
import {CompletionStamp} from './completion-stamp';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { referenceMap } from '../lib/references.mjs';
import { linkedTarget } from '../lib/links.mjs';
import { MathPreview } from './rich-blocks';
import { cellColour } from '../lib/cell-colour.mjs';
import {timestampLabel} from '../lib/note-tools.mjs';
import {repeatLabel} from '../lib/recurrence.mjs';

export function RichBody({ node, refs, documentId }) {
  const attrs=node.attrs||{}, children=(node.content||[]).map((child,i)=><RichBody key={i} node={child} refs={refs} documentId={documentId}/>), aligned={textAlign:['left','right','center','justify'].includes(attrs.textAlign)?attrs.textAlign:undefined};
  if(node.type==='text')return (node.marks||[]).reduce((text,mark,i)=>{
    const tags={bold:'strong',italic:'em',underline:'u',strike:'s',code:'code'};
    if(tags[mark.type])return React.createElement(tags[mark.type],{key:i},text);
    if(mark.type==='textStyle')return <span key={i} style={{color:mark.attrs?.color}}>{text}</span>;
    if(mark.type==='highlight')return <mark key={i} style={{backgroundColor:mark.attrs?.color||'#fff2a8',color:'inherit'}}>{text}</mark>;
    if(mark.type==='link'){
      const href=mark.attrs?.href||'',target=linkedTarget(href);
      const safe=target||/^(https?:\/\/|mailto:)/i.test(href);
      const local=target?.id===documentId?target.targetId?'#reference-'+target.targetId:target.sectionId?'#section-print-'+target.sectionId:'#document-print-title':hostedHref(href,appBase);
      return safe?<a key={i} href={local} {...(!target?{target:'_blank',rel:'noopener noreferrer'}:{})}>{text}</a>:text;
    }
    return text;
  },node.text);
  if(node.type==='dateHeading')return <time id={'reference-'+attrs.referenceId} className="note-date-heading">{timestampLabel(attrs.value)}</time>;
  if(node.type==='timestamp')return <time className="note-timestamp">{timestampLabel(attrs.value)}</time>;
  if(node.type==='taskList')return <ul className="checklist" data-type="taskList">{children}</ul>;
  if(node.type==='taskItem')return <li data-type="taskItem" data-checked={!!attrs.checked}><span className="printed-checkbox" aria-label={attrs.checked?'Checked':attrs.partial?'Partly checked':'Unchecked'}>{attrs.checked?'☑':attrs.partial?'◩':'☐'}</span><div>{children}</div></li>;
  if(node.type==='image')return <figure id={'reference-'+attrs.referenceId} className={'print-figure align-'+(attrs.align||'left')} style={{width:attrs.width||480}}><StyledImage attrs={attrs} alt={attrs.caption||attrs.alt||''}/>{attrs.caption?.trim()&&<figcaption>Figure {refs[attrs.referenceId]?.number}: {attrs.caption}</figcaption>}</figure>;
  if(node.type==='inlineEquation')return <span id={'reference-'+attrs.referenceId} className="print-inline-equation"><MathPreview latex={attrs.latex} display={false}/></span>;
  if(node.type==='equation')return <figure id={'reference-'+attrs.referenceId} className="print-equation"><div><MathPreview latex={attrs.latex}/>{attrs.numbered!==false&&<span>({refs[attrs.referenceId]?.number})</span>}</div></figure>;
  if(node.type==='table')return <figure id={'reference-'+attrs.referenceId} className="print-table"><table><tbody>{children}</tbody></table><figcaption>Table {refs[attrs.referenceId]?.number}{attrs.caption?': '+attrs.caption:''}</figcaption></figure>;
  if(node.type==='tableRow')return <tr>{children}</tr>;
  if(['tableCell','tableHeader'].includes(node.type))return React.createElement(node.type==='tableHeader'?'th':'td',{colSpan:attrs.colspan||1,rowSpan:attrs.rowspan||1,style:{backgroundColor:cellColour(attrs.backgroundColor)||undefined}},children);
  if(node.type==='codeBlock')return <pre className="print-code" style={{breakInside:'avoid'}}>{attrs.language&&<span className="print-code-language">{attrs.language}</span>}<code>{children}</code></pre>;
  if(node.type==='heading')return React.createElement('h'+Math.max(2,Math.min(6,attrs.level||2)),{style:aligned},children);
  if(node.type==='hardBreak')return <br/>;
  if(node.type==='horizontalRule')return <hr/>;
  const tag={doc:'div',paragraph:'p',bulletList:'ul',orderedList:'ol',listItem:'li',blockquote:'blockquote'}[node.type]||'div';
  return React.createElement(tag,{style:aligned,...(node.type==='orderedList'?{start:attrs.start||1}:{})},children.length?children:node.type==='paragraph'?<br/>:null);
}
export function DocumentExport({ loaded, close }) {
  const root=useRef(),[ready,setReady]=useState(false),[imageError,setImageError]=useState(false);
  const refs=referenceMap(loaded.document);
  useEffect(()=>{
    let cancelled=false;
    const oldTitle=document.title;document.title=loaded.document.title;
    const images=[...root.current.querySelectorAll('img')];
    Promise.all(images.map(img=>img.decode().catch(()=>{if(!cancelled)setImageError(true);}))).then(()=>document.fonts.ready).then(()=>{if(!cancelled)setReady(true);});
    const key=e=>{if(e.key==='Escape')close();};window.addEventListener('keydown',key);
    return()=>{cancelled=true;document.title=oldTitle;window.removeEventListener('keydown',key);};
  },[]);
  const sections=(items,depth=0)=>items.map(section=><section key={section.id} className="print-section" id={'section-print-'+section.id}>
    {React.createElement('h'+Math.min(6,depth+2),null,<>{section.status&&<span className={'status-badge status-'+section.status}>{section.status}</span>}{section.priority&&<span className={'priority priority-'+section.priority}>{section.priority}</span>}{section.title}</>)}
    <CompletionStamp task={section}/>
    {(section.repeat||section.deadline||section.scheduled||section.tags.length>0)&&<p className="print-task-details">{[section.repeat&&'Repeating: '+repeatLabel(section.repeat),section.deadline&&'Deadline: '+section.deadline,section.scheduled&&'Scheduled: '+section.scheduled,section.tags.map(t=>'#'+t).join(' ')].filter(Boolean).join(' · ')}</p>}
    <RichBody node={section.body} refs={refs} documentId={loaded.id}/>{sections(section.children,depth+1)}
  </section>);
  return createPortal(<div className="document-export" role="dialog" aria-modal="true" aria-label="Document PDF preview">
    <header className="export-controls"><div><strong>Document PDF</strong><span>Includes every section, even when folded.</span></div><button className="primary" disabled={!ready} onClick={()=>window.print()}><Printer size={17}/>{ready?'Print / Save as PDF':'Preparing…'}</button><button aria-label="Close PDF preview" onClick={close}><X/></button></header>
    {imageError&&<p className="export-warning" role="alert">An image could not be loaded. Close the preview and check the document before printing.</p>}
    <article ref={root} className="document-print"><h1 id="document-print-title">{loaded.document.title}</h1>
      {loaded.document.body&&<RichBody node={loaded.document.body} refs={refs} documentId={loaded.id}/>}
      {sections(loaded.document.sections)}</article>
  </div>,document.body);
}
