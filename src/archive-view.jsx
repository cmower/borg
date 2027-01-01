import {CompletionStamp} from './completion-stamp';
import React,{useState} from 'react';
import {Archive,ArchiveRestore,Download,ChevronDown,ChevronRight} from 'lucide-react';
import {RichBody} from './document-export';
import {referenceMap} from '../lib/references.mjs';
import {linkedTarget} from '../lib/links.mjs';
import {CompletionHistory,RepeatBadge} from './repeating-task';

export function ArchiveView({documents,query,open,action,busy}) {
  const visible=documents.filter(d=>d.archived&&(d.title+' '+d.text).toLowerCase().includes(query.toLowerCase()));
  return <main className="agenda archive-view"><div className="agenda-heading"><div><div className="eyebrow">RETAINED BY THE COLLECTIVE</div><h1>Archive<span>.</span></h1><p>Kept for reference. Read-only and out of your agenda.</p></div></div>
    {visible.map(file=><div className="trash-row" key={file.id}><Archive size={20}/><button className="archive-file" onClick={()=>open(file.id)}><strong>{file.title}</strong><span>{file.id}</span></button><button disabled={busy} onClick={()=>action('archive',file)}><ArchiveRestore size={17}/>Restore</button><button disabled={busy} onClick={()=>action('pdf',file)}>PDF</button></div>)}
    {!visible.length&&<div className="empty"><Archive size={36}/><h2>{query?'No matching documents.':'No archived documents.'}</h2><p>Choose Archive document in a document’s menu.</p></div>}
  </main>;
}
function ArchivedSection({section,refs}) {
  const [folded,setFolded]=useState(false);
  return <section className="archived-section" id={'section-'+section.id}><h2><button aria-label={(folded?'Expand ':'Collapse ')+section.title} aria-expanded={!folded} onClick={()=>setFolded(!folded)}>{folded?<ChevronRight size={18}/>:<ChevronDown size={18}/>}</button>{section.status&&<span className={'status-badge status-'+section.status}>{section.status}</span>}{section.priority&&<span className={'priority priority-'+section.priority}>{section.priority}</span>}<span>{section.title}</span></h2>
    <CompletionStamp task={section}/>
    {!folded&&<><p className="print-task-details">{[section.deadline&&'Deadline: '+section.deadline,section.scheduled&&'Scheduled: '+section.scheduled,section.tags.map(t=>'#'+t).join(' ')].filter(Boolean).join(' · ')} <RepeatBadge repeat={section.repeat}/></p><CompletionHistory task={section}/><RichBody node={section.body} refs={refs}/>{section.children.map(child=><ArchivedSection key={child.id} section={child} refs={refs}/>)}</>}
  </section>;
}
export function ArchivedDocument({loaded,action,download,navigate}) {
  const refs=referenceMap(loaded.document);
  return <main className="document document-print archived-document" onClick={e=>{const anchor=e.target.closest('a');if(!anchor)return;const target=linkedTarget(anchor.getAttribute('href'));if(target){e.preventDefault();navigate(target.id,target.sectionId,target.targetId);}}}>
    <div className="archive-banner"><span><Archive size={17}/>Archived · Read-only</span><button onClick={()=>action('archive',loaded)}><ArchiveRestore size={17}/>Restore to edit</button><button onClick={()=>action('pdf',loaded)}>Export PDF</button><button onClick={()=>action('org',loaded)}>Download .org</button><button aria-label="Download archived document" onClick={download}><Download size={17}/></button></div>
    <h1>{loaded.document.title}</h1>
    {loaded.document.body&&<RichBody node={loaded.document.body} refs={refs}/>}
    {loaded.document.sections.map(section=><ArchivedSection key={section.id} section={section} refs={refs}/>)}
  </main>;
}
