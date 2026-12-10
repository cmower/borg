// Calendar dates deliberately avoid UTC conversion and DST arithmetic.
import {localDay,validDay,shiftDay} from './calendar.mjs';
import {repeatTransition,reviewOccurrences} from './recurrence.mjs';
import {isClosedStatus,closedDate,closedDateField} from './task-status.mjs';
export {localDay,validDay,shiftDay} from './calendar.mjs';
const calendar=value=>new Date(value+'T12:00:00');
export function periodRange(period,anchor=localDay()){
  const date=calendar(anchor),start=calendar(anchor),end=calendar(anchor);
  if(period==='week')start.setDate(date.getDate()-(date.getDay()+6)%7);
  if(period==='month'){start.setDate(1);end.setMonth(date.getMonth()+1,0);}
  if(period==='year'){start.setMonth(0,1);end.setMonth(11,31);}
  // Work from the computed Monday, including weeks crossing a year boundary.
  return {start:localDay(start),end:period==='week'?shiftDay(localDay(start),6):localDay(end)};
}
export function shiftPeriod(period,anchor,amount){
  const range=periodRange(period,anchor),date=calendar(range.start);
  if(period==='year')date.setFullYear(date.getFullYear()+amount);
  else if(period==='month')date.setMonth(date.getMonth()+amount);
  else date.setDate(date.getDate()+amount*(period==='week'?7:1));
  return localDay(date);
}
export function completionDates(document,previous,today=localDay()){
  const before=new Map();const visit=(items,fn)=>items.forEach(s=>{fn(s);visit(s.children,fn);});
  if(previous)visit(previous.sections,s=>before.set(s.id,s));
  visit(document.sections,s=>{
    const old=before.get(s.id);
    if(s.status!=='DONE')delete s.completedOn;
    if(s.status!=='CANCELLED')delete s.cancelledOn;
    if(repeatTransition(s,old,today))return;
    if(!isClosedStatus(s.status))return;
    const field=closedDateField(s);
    if(old&&old.status!==s.status)s[field]=s[field]||today;
    else if(s[field]===undefined&&old?.[field])s[field]=old[field];
    // Existing/imported closed tasks without dates stay unknown.
  });return document;
}
export function makeReview(tasks,{start,end,document='',priority='',tags=[],query='',type='all'}={}){
  if(!validDay(start)||!validDay(end)||start>end)throw new Error('Choose a valid date range, with the start before the end.');
  const span=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
  if(span>3660)throw new Error('Choose up to ten years per report.');
  const matches=t=>(type==='all'||(type==='repeated'?t.repeated:!t.repeated))&&(!document||t.file===document)&&(!priority||t.priority===priority)&&(!tags.length||tags.some(tag=>t.tags.includes(tag)))&&(!query||[t.title,t.fileTitle,...t.tags].join(' ').toLowerCase().includes(query.toLowerCase()));
  const matching=reviewOccurrences(tasks).filter(matches),unknown=matching.filter(t=>!closedDate(t));
  const inPeriod=matching.filter(t=>closedDate(t)>=start&&closedDate(t)<=end).sort((a,b)=>closedDate(b).localeCompare(closedDate(a))||a.fileTitle.localeCompare(b.fileTitle)||a.title.localeCompare(b.title));
  const completed=inPeriod.filter(t=>t.status==='DONE'),cancelled=inPeriod.filter(t=>t.status==='CANCELLED');
  const counts=new Map();for(const task of completed)counts.set(task.completedOn,(counts.get(task.completedOn)||0)+1);
  const days=Array.from({length:span},(_,i)=>{const date=shiftDay(start,i);return {date,count:counts.get(date)||0};});
  const max=Math.max(0,...counts.values()),best=days.filter(d=>max&&d.count===max),active=counts.size;
  return {completed,cancelled,unknown,days,total:completed.length,cancelledTotal:cancelled.length,cancelledBreakdowns:completionBreakdowns(cancelled),active,average:completed.length/span,best,max,...completionBreakdowns(completed)};
}
export function chartMonths(days){return [...Map.groupBy(days,d=>d.date.slice(0,7))].map(([month,days])=>({month,days}));}
export function completionBreakdowns(tasks){
  const tags=new Map(),priorities=new Map([['A',0],['B',0],['C',0],['',0]]);let untagged=0;
  for(const task of tasks){
    priorities.set(task.priority||'',(priorities.get(task.priority||'')||0)+1);
    const unique=[...new Set(task.tags.map(tag=>tag.trim()).filter(Boolean))];
    if(!unique.length)untagged++;
    for(const tag of unique)tags.set(tag,(tags.get(tag)||0)+1);
  }
  return {tagCounts:[...tags].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label)),untagged,priorityCounts:[...priorities].map(([priority,count])=>({priority,label:{A:'A · High',B:'B · Medium',C:'C · Low','':'No priority'}[priority],count}))};
}
