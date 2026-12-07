// Calendar dates deliberately avoid UTC conversion and DST arithmetic.
export const localDay=(date=new Date())=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export function validDay(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
const calendar=value=>new Date(value+'T12:00:00');
export function shiftDay(value,days){const date=calendar(value);date.setDate(date.getDate()+days);return localDay(date);}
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
    if(s.status!=='DONE'){delete s.completedOn;return;}
    if(old?.status!=='DONE'&&previous)s.completedOn=s.completedOn||today;
    else if(s.completedOn===undefined&&old?.completedOn)s.completedOn=old.completedOn;
    // Existing/imported DONE tasks without dates stay unknown.
  });return document;
}
export function makeReview(tasks,{start,end,document='',priority='',tags=[],query=''}={}){
  if(!validDay(start)||!validDay(end)||start>end)throw new Error('Choose a valid date range, with the start before the end.');
  const span=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
  if(span>3660)throw new Error('Choose up to ten years per report.');
  const matches=t=>t.status==='DONE'&&(!document||t.file===document)&&(!priority||t.priority===priority)&&(!tags.length||tags.some(tag=>t.tags.includes(tag)))&&(!query||[t.title,t.fileTitle,...t.tags].join(' ').toLowerCase().includes(query.toLowerCase()));
  const matching=tasks.filter(matches),unknown=matching.filter(t=>!t.completedOn);
  const completed=matching.filter(t=>t.completedOn>=start&&t.completedOn<=end).sort((a,b)=>b.completedOn.localeCompare(a.completedOn)||a.fileTitle.localeCompare(b.fileTitle)||a.title.localeCompare(b.title));
  const counts=new Map();for(const task of completed)counts.set(task.completedOn,(counts.get(task.completedOn)||0)+1);
  const days=Array.from({length:span},(_,i)=>{const date=shiftDay(start,i);return {date,count:counts.get(date)||0};});
  const max=Math.max(0,...counts.values()),best=days.filter(d=>max&&d.count===max),active=counts.size;
  return {completed,unknown,days,total:completed.length,active,average:completed.length/span,best,max,...completionBreakdowns(completed)};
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
