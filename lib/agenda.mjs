import {localDay,shiftDay,validDay} from './calendar.mjs';
import {isClosedStatus,closedDateField} from './task-status.mjs';

export function taskDate(task) { return [task.deadline,task.scheduled].filter(Boolean).sort()[0] || ''; }
export function inAgendaScope(task,scope,today) {
  if(!task.status)return false;
  if(scope==='done')return isClosedStatus(task.status);
  if(isClosedStatus(task.status))return false;
  const date=taskDate(task);
  if(scope==='unscheduled')return !date;
  if(scope==='all')return true;
  let end=today;
  if(scope==='week')end=shiftDay(today,6);
  if(scope==='fortnight')end=shiftDay(today,13);
  if(scope==='month'){const last=new Date(today+'T12:00:00');last.setMonth(last.getMonth()+1,0);end=localDay(last);}
  return !!date&&date<=end;
}
export const completedTaskSorts=[['completed-newest','Recently closed'],['completed-oldest','Oldest closed'],['deadline','Deadline: earliest first'],['priority','Priority: high first'],['title','Title: A–Z'],['document','Document: A–Z']];
export function sortCompletedTasks(tasks,sort='completed-newest') {
  const text=(a,b)=>String(a||'').localeCompare(String(b||''),undefined,{numeric:true,sensitivity:'base'});
  const optional=(a,b,descending=false)=>!a||!b?(a?-1:b?1:0):(descending?-text(a,b):text(a,b));
  const date=task=>validDay(task[closedDateField(task)])?task[closedDateField(task)]:'';
  return [...tasks].sort((a,b)=>{
    let order;
    if(sort==='deadline')order=optional(a.deadline,b.deadline);
    else if(sort==='priority')order=optional(a.priority,b.priority);
    else if(sort==='title')order=text(a.title,b.title);
    else if(sort==='document')order=text(a.fileTitle,b.fileTitle);
    else order=optional(date(a),date(b),sort!=='completed-oldest');
    return order||text(a.title,b.title)||text(a.fileTitle,b.fileTitle)||text(a.file,b.file)||text(a.id,b.id);
  });
}
export function taskTone(task,today,soon) {
  if(isClosedStatus(task.status))return '';
  if(task.deadline&&task.deadline<today)return 'overdue';
  if(task.deadline===today||task.scheduled===today)return 'today';
  if((task.deadline>today&&task.deadline<=soon)||(task.scheduled>today&&task.scheduled<=soon))return 'soon';
  return '';
}
export function taskGroup(task,today) {
  if(isClosedStatus(task.status))return 'Closed';
  if(task.deadline&&task.deadline<today)return 'Missed deadlines';
  if(task.deadline===today||task.scheduled===today)return 'Today';
  if(task.scheduled&&task.scheduled<today)return 'Scheduled earlier';
  return taskDate(task)||'No date';
}
export function groupTasks(tasks,today) {
  const groups=Map.groupBy(tasks,t=>taskGroup(t,today));
  const order=key=>({'Missed deadlines':'0','Today':'1','Scheduled earlier':'2','No date':'4','Closed':'5'}[key]||'3'+key);
  return [...groups].sort(([a],[b])=>order(a).localeCompare(order(b)));
}

export const daysBetween=(start,end)=>Math.round((Date.parse(end)-Date.parse(start))/86400000);
export function agendaDateLabel(date,today) {
  if(!validDay(date))return date;
  const distance=daysBetween(today,date),label=new Date(date+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'short'});
  return label+' · '+(distance===0?'Today':distance===1?'Tomorrow':distance>1?'In '+distance+' days':distance===-1?'Yesterday':Math.abs(distance)+' days ago');
}
// One compact row of days, never a long series of empty agenda groups.
export function agendaTimeline(tasks,scope,today=localDay()) {
  if(!['week','fortnight','month','all'].includes(scope))return null;
  let start=today,end=shiftDay(today,scope==='week'?6:scope==='fortnight'?13:30);
  if(scope==='month'){start=today.slice(0,8)+'01';const last=new Date(today+'T12:00:00');last.setMonth(last.getMonth()+1,0);end=localDay(last);}
  const open=tasks.filter(t=>t.status&&!isClosedStatus(t.status)),dates=new Map();
  for(const task of open)for(const date of new Set([task.deadline,task.scheduled].filter(validDay))){
    const counts=dates.get(date)||{due:0,scheduled:0,tasks:0};
    counts.tasks++;if(task.deadline===date)counts.due++;if(task.scheduled===date)counts.scheduled++;dates.set(date,counts);
  }
  const days=Array.from({length:daysBetween(start,end)+1},(_,i)=>{
    const date=shiftDay(start,i),weekday=new Date(date+'T12:00:00').getDay();
    return {date,weekend:weekday===0||weekday===6,today:date===today,past:date<today,...(dates.get(date)||{due:0,scheduled:0,tasks:0})};
  });
  const nextDeadline=open.map(t=>t.deadline).filter(date=>validDay(date)&&date>=today).sort()[0]||'';
  return {days,start,end,nextDeadline,daysUntilNext:nextDeadline?daysBetween(today,nextDeadline):null,later:open.filter(t=>taskDate(t)>end).length};
}

// Date cells count both deadlines and scheduled dates. A task may be grouped
// under an earlier date, so fall back to its row when no matching group exists.
export function agendaDateTarget(tasks,date,today) {
  const matches=tasks.filter(t=>t.status&&!isClosedStatus(t.status)&&(t.deadline===date||t.scheduled===date));
  const group=date===today?'Today':date;
  if(matches.some(t=>taskGroup(t,today)===group))return {date};
  const task=matches[0];return task?{file:task.file,id:task.id}:null;
}
