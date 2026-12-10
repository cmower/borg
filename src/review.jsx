import React,{useState} from 'react';
import {BarChart3,ChevronLeft,ChevronRight,Download,Settings2,Tags} from 'lucide-react';
import {localDay,periodRange,shiftPeriod,makeReview,chartMonths} from '../lib/review.mjs';
import {cleanTags,tagColour} from '../lib/workspace.mjs';
import {DismissibleDetails} from './dismissible-details';
import {RepeatBadge} from './repeating-task';
import {reviewOccurrences} from '../lib/recurrence.mjs';
import {closedDate,closedDateLabel} from '../lib/task-status.mjs';

const dateLabel=value=>new Date(value+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
const monthLabel=value=>new Date(value+'-01T12:00:00').toLocaleDateString(undefined,{month:'long',year:'numeric'});
function Pills({tags}){return <span className="tag-pills">{cleanTags(tags).map(tag=><span className={'tag-pill tag-colour-'+tagColour(tag)} key={tag}>{tag}</span>)}</span>;}

function ReportTasks({tasks,cancelled=false,onOpen,onEdit,busy}) {
  const label=cancelled?'Cancelled':'Completed';
  return <section className="review-task-list"><h3>{label} tasks <span>{tasks.length}</span></h3>{tasks.length?<table><thead><tr><th>{label}</th><th>Task / document</th><th>Priority</th><th className="review-controls"><span className="sr-only">Edit</span></th></tr></thead><tbody>{tasks.map(task=><tr key={task.file+':'+task.id+':'+(task.completionId||'task')}><td>{dateLabel(closedDate(task))}{cancelled&&<span className="status-badge status-CANCELLED">CANCELLED</span>}</td><td><button className="report-task-link" onClick={()=>onOpen(task.file,task.id)}>{task.title||'Untitled task'}</button>{task.repeated&&<RepeatBadge repeat={task.repeat} history/>}<small>{task.fileTitle}{task.archived?' · Archived':''}</small><Pills tags={task.tags}/></td><td>{task.priority?<span className={'priority priority-'+task.priority}>{task.priority}</span>:'—'}</td><td className="review-controls"><button aria-label={'Edit '+label.toLowerCase()+' date for '+task.title} title="Edit task and date" disabled={busy||task.archived} onClick={()=>onEdit(task)}><Settings2 size={16}/></button></td></tr>)}</tbody></table>:<p className="review-empty">No {label.toLowerCase()} tasks match this period and these filters.</p>}</section>;
}

function Breakdown({title,items,total,tagged=false,description}){
  return <section className="review-breakdown"><h3>{title}</h3><p>{description}</p>{items.length?<ul>{items.map((item,index)=><li key={index}>
    <div className="breakdown-label">{tagged&&!item.untagged?<Pills tags={[item.label]}/>:<span>{item.label}</span>}<strong>{item.count}<small>{total?' · '+Math.round(item.count/total*100)+'%':''}</small></strong></div>
    <div className="breakdown-track" aria-hidden="true"><span style={{width:(total?item.count/total*100:0)+'%'}}/></div>
  </li>)}</ul>:<p className="breakdown-empty">No completed tasks in this selection.</p>}</section>;
}

export function CompletionChart({days,max,expanded=false,compact=false}){
  const [hover,setHover]=useState(null),width=expanded?Math.max(800,days.length*18):900,height=compact?140:235,left=36,bottom=height-30,top=15,plot=bottom-top,step=(width-left-12)/days.length;
  const ceiling=Math.max(1,max),ticks=[...new Set([0,Math.ceil(ceiling/2),ceiling])];
  const labelStep=Math.max(1,Math.ceil(days.length/(compact?10:8)));
  return <div className={'completion-chart '+(compact?'compact-chart':'')}>
    {!compact&&<p className="chart-hover" aria-live="polite">{hover?dateLabel(hover.date)+' · '+hover.count+' completed':days.length+' days · one bar per day · point to a bar for its count'}</p>}
    <div className="chart-scroll" tabIndex={expanded?0:undefined} aria-label="Daily completion chart">
      <svg viewBox={`0 0 ${width} ${height}`} style={expanded?{width,minWidth:width}:undefined} role="img" aria-label={`Completed tasks per day, ${dateLabel(days[0].date)} to ${dateLabel(days.at(-1).date)}`}>
        {ticks.map(tick=><g key={tick}><line x1={left} x2={width-12} y1={bottom-tick/ceiling*plot} y2={bottom-tick/ceiling*plot} stroke="#e1eaf4"/><text x={left-9} y={bottom-tick/ceiling*plot+4} textAnchor="end" fill="#6c859d" fontSize="11">{tick}</text></g>)}
        {days.map((day,index)=>{const x=left+index*step,h=day.count/ceiling*plot;return <g key={day.date}>
          <rect className="completion-bar" x={x+step*.15} y={bottom-h} width={Math.max(.2,step*.7)} height={h||1} rx={step>8?2:0} fill={day.count?'#5b9ed6':'#d7e6f3'}/>
          <rect className="chart-hit" x={x} y={top} width={step} height={plot} fill="transparent" tabIndex={compact?undefined:0} role="img" aria-label={`${dateLabel(day.date)}: ${day.count} completed`} onMouseEnter={()=>setHover(day)} onMouseLeave={()=>setHover(null)} onFocus={()=>setHover(day)} onBlur={()=>setHover(null)}><title>{dateLabel(day.date)}: {day.count} completed</title></rect>
          {(index%labelStep===0||index===days.length-1&&days.length%labelStep>2)&&<text x={x+step/2} y={height-9} textAnchor="middle" fill="#6c859d" fontSize="11">{compact?Number(day.date.slice(8)):day.date.slice(5)}</text>}
        </g>;})}
      </svg>
    </div>
  </div>;
}

export function Review({tasks,library,query,onOpen,onEdit,busy}){
  const [period,setPeriod]=useState('week'),[anchor,setAnchor]=useState(localDay),[custom,setCustom]=useState(()=>periodRange('week'));
  const [type,setType]=useState('all');
  const [file,setFile]=useState(''),[priority,setPriority]=useState(''),[tags,setTags]=useState([]),[expanded,setExpanded]=useState(false);
  const [title,setTitle]=useState('Completion report'),[notes,setNotes]=useState(''),[includeChart,setIncludeChart]=useState(true),[includeTasks,setIncludeTasks]=useState(true),[includeBreakdowns,setIncludeBreakdowns]=useState(true);
  const range=period==='custom'?custom:periodRange(period,anchor),availableTags=cleanTags(reviewOccurrences(tasks).flatMap(t=>t.tags)).sort();
  let result,error;try{result=makeReview(tasks,{...range,document:file,priority,tags,query,type});}catch(e){error=e.message;}
  const filters=[file?library.find(d=>d.id===file)?.title:'All documents',priority?'Priority '+priority:'All priorities',tags.length?'Tags: '+tags.join(', '):'',query?'Search: '+query:'',type==='repeated'?'Repeating tasks':type==='once'?'One-off tasks':''].filter(Boolean).join(' · ');
  const exportPDF=()=>{const previous=document.title;document.title=(title.trim()||'Completion report')+' - '+range.start+' to '+range.end;const restore=()=>{document.title=previous;window.removeEventListener('afterprint',restore);};window.addEventListener('afterprint',restore);try{window.print();}finally{restore();}};
  return <main className="review-view">
    <header className="review-heading review-controls"><div><div className="eyebrow">THE COLLECTIVE LOG</div><h1>Review<span>.</span></h1><p>A little perspective on what you’ve done.</p></div><div className="review-export"><button className="primary" onClick={exportPDF} disabled={!!error||(!includeChart&&!includeTasks&&!includeBreakdowns)}><Download size={17}/>Export PDF</button><small>Choose “Save as PDF” in the print dialog.</small></div></header>
    <section className="review-controls review-options" aria-label="Report options">
      <div className="review-period"><div className="tabs">{[['day','Day'],['week','Week'],['month','Month'],['year','Year'],['custom','Custom']].map(([id,label])=><button key={id} aria-pressed={period===id} onClick={()=>{if(id==='custom')setCustom(range);setPeriod(id);}}>{label}</button>)}</div>
        {period!=='custom'&&<div className="period-stepper"><button aria-label="Previous period" onClick={()=>setAnchor(shiftPeriod(period,anchor,-1))}><ChevronLeft size={17}/></button><input type="date" aria-label="Date within report period" value={anchor} onChange={e=>{if(e.target.value)setAnchor(e.target.value);}}/><button aria-label="Next period" onClick={()=>setAnchor(shiftPeriod(period,anchor,1))}><ChevronRight size={17}/></button><button onClick={()=>setAnchor(localDay())}>Today</button></div>}
        {period==='custom'&&<div className="custom-range"><label>From<input type="date" aria-label="Report start date" value={custom.start} onChange={e=>setCustom({...custom,start:e.target.value})}/></label><label>To<input type="date" aria-label="Report end date" value={custom.end} onChange={e=>setCustom({...custom,end:e.target.value})}/></label></div>}
      </div>
      <div className="review-filters"><select aria-label="Report task type" value={type} onChange={e=>setType(e.target.value)}><option value="all">All task types</option><option value="repeated">Repeating tasks</option><option value="once">One-off tasks</option></select><select aria-label="Report document" value={file} onChange={e=>setFile(e.target.value)}><option value="">All documents</option>{library.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select><select aria-label="Report priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">All priorities</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select>
        <div className="agenda-tag-filter"><DismissibleDetails><summary><Tags size={16}/>{tags.length?tags.length+' tags selected':'All tags'}</summary><div className="tag-filter-options"><p>Match any selected tag</p>{availableTags.length?availableTags.map(tag=><label key={tag}><input type="checkbox" checked={tags.includes(tag)} onChange={e=>setTags(old=>e.target.checked?[...old,tag]:old.filter(t=>t!==tag))}/><Pills tags={[tag]}/></label>):<p>No closed task tags yet.</p>}</div></DismissibleDetails></div>
        {(file||priority||tags.length>0||type!=='all')&&<button className="reset-review" onClick={()=>{setFile('');setPriority('');setTags([]);setType('all');}}>Reset filters</button>}
      </div>
      <DismissibleDetails className="report-customize"><summary><Settings2 size={16}/>Customize report</summary><div className="report-custom-fields"><label>Report title<input value={title} maxLength={180} onChange={e=>setTitle(e.target.value)}/></label><label>Notes (optional)<textarea value={notes} maxLength={5000} rows={3} onChange={e=>setNotes(e.target.value)} placeholder="Highlights, reflections, or next steps…"/></label><div className="report-includes"><label><input type="checkbox" checked={includeBreakdowns} onChange={e=>setIncludeBreakdowns(e.target.checked)}/>Include tag &amp; priority summaries</label><label><input type="checkbox" checked={includeChart} onChange={e=>setIncludeChart(e.target.checked)}/>Include daily chart</label><label><input type="checkbox" checked={includeTasks} onChange={e=>setIncludeTasks(e.target.checked)}/>Include task list</label></div></div></DismissibleDetails>
    </section>
    {error?<p role="alert" className="dialog-error">{error}</p>:<article className="completion-report">
      <header className="report-heading"><div className="eyebrow print-brand">BORG / THE COLLECTIVE LOG</div><h2>{title.trim()||'Completion report'}</h2><p>{dateLabel(range.start)} – {dateLabel(range.end)}</p><small>{filters}</small></header>
      <div className="stats review-stats"><div><span>Completions</span><strong>{result.total}</strong></div><div><span>Cancelled</span><strong>{result.cancelledTotal}</strong></div><div><span>Days with completions</span><strong>{result.active}</strong></div><div><span>Daily average</span><strong>{result.average.toFixed(1)}</strong></div><div><span>Most in a day</span><strong>{result.max}</strong></div></div>
      {includeChart&&<section className="review-chart-panel"><div className="chart-heading"><h3><BarChart3 size={17}/>Daily completions</h3><label className="review-controls"><input type="checkbox" checked={expanded} onChange={e=>setExpanded(e.target.checked)}/>Expand daily bars</label></div><div className="screen-chart"><CompletionChart days={result.days} max={result.max} expanded={expanded}/></div><div className="print-charts">{(result.days.length<=62?[{month:'',days:result.days}]:chartMonths(result.days)).map(({month,days})=><div className="print-chart-panel" key={month}>{month&&<h4>{monthLabel(month)}</h4>}<CompletionChart days={days} max={result.max} compact={!!month}/></div>)}</div>{result.best.length>0&&<p className="best-day">Most completions: {dateLabel(result.best[0].date)}{result.best.length>1?' (tied with '+(result.best.length-1)+' other day'+(result.best.length===2?'':'s')+')':''} · {result.max} task{result.max===1?'':'s'}</p>}</section>}
      {includeBreakdowns&&<div className="review-breakdowns"><Breakdown title="Completed by tag" tagged total={result.total} items={[...result.tagCounts,...(result.untagged?[{label:'No tags',count:result.untagged,untagged:true}]:[])]} description="Each completion counts under its tags. Repeating tasks use the tags recorded at completion."/><Breakdown title="Completed by priority" total={result.total} items={result.priorityCounts} description="Each completion counts once. Repeating tasks use the priority recorded at completion."/></div>}
      {includeBreakdowns&&result.cancelledTotal>0&&<div className="review-breakdowns"><Breakdown title="Cancelled by tag" tagged total={result.cancelledTotal} items={[...result.cancelledBreakdowns.tagCounts,...(result.cancelledBreakdowns.untagged?[{label:'No tags',count:result.cancelledBreakdowns.untagged,untagged:true}]:[])]} description="Cancelled tasks are counted separately from completions."/><Breakdown title="Cancelled by priority" total={result.cancelledTotal} items={result.cancelledBreakdowns.priorityCounts} description="Each cancelled task counts once, under its current priority."/></div>}
      {notes.trim()&&<section className="report-notes"><h3>Notes & reflections</h3><p>{notes}</p></section>}
      {includeTasks&&<><ReportTasks tasks={result.completed} onOpen={onOpen} onEdit={onEdit} busy={busy}/><ReportTasks tasks={result.cancelled} cancelled onOpen={onOpen} onEdit={onEdit} busy={busy}/></>}
      <footer className="report-footnote">Repeating tasks count once per logged completion, even after reopening or turning repeat off. One-off completions count while marked DONE. CANCELLED tasks are reported separately by cancellation date and never count toward daily completions or productivity totals. Deleted or trashed documents and sections are excluded. Dates use your local calendar.{result.unknown.length>0&&<> {result.unknown.length} closed task{result.unknown.length===1?' has':'s have'} no recorded date and {result.unknown.length===1?'is':'are'} excluded from this report.</>}</footer>
      {result.unknown.length>0&&<details className="unknown-completions review-controls"><summary>{result.unknown.length} closed task{result.unknown.length===1?'':'s'} with unknown dates</summary><p>Some imported or older tasks have no closure date. Add their completion or cancellation date to include them in a report.</p>{result.unknown.map(task=><div key={task.file+':'+task.id+':'+(task.completionId||'task')}><div><strong>{task.title}</strong><span className={'status-badge status-'+task.status}>{task.status}</span><small>{task.fileTitle}{task.archived?' · Archived':''}</small></div><button disabled={busy||task.archived} onClick={()=>onEdit(task)}>{closedDateLabel(task)}…</button></div>)}</details>}
    </article>}
  </main>;
}
