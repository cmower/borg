import {localDay,shiftDay,validDay} from './calendar.mjs';

export function taskDate(task) { return [task.deadline,task.scheduled].filter(Boolean).sort()[0] || ''; }
export function inAgendaScope(task,scope,today) {
  if(!task.status)return false;
  if(scope==='done')return task.status==='DONE';
  if(task.status==='DONE')return false;
  const date=taskDate(task);
  if(scope==='unscheduled')return !date;
  if(scope==='all')return true;
  let end=today;
  if(scope==='week')end=shiftDay(today,6);
  if(scope==='fortnight')end=shiftDay(today,13);
  if(scope==='month'){const last=new Date(today+'T12:00:00');last.setMonth(last.getMonth()+1,0);end=localDay(last);}
  return !!date&&date<=end;
}
export const completedTaskSorts=[['completed-newest','Recently completed'],['completed-oldest','Oldest completed'],['deadline','Deadline: earliest first'],['priority','Priority: high first'],['title','Title: A–Z'],['document','Document: A–Z']];
export function sortCompletedTasks(tasks,sort='completed-newest') {
  const text=(a,b)=>String(a||'').localeCompare(String(b||''),undefined,{numeric:true,sensitivity:'base'});
  const optional=(a,b,descending=false)=>!a||!b?(a?-1:b?1:0):(descending?-text(a,b):text(a,b));
  return [...tasks].sort((a,b)=>{
    let order;
    if(sort==='deadline')order=optional(a.deadline,b.deadline);
    else if(sort==='priority')order=optional(a.priority,b.priority);
    else if(sort==='title')order=text(a.title,b.title);
    else if(sort==='document')order=text(a.fileTitle,b.fileTitle);
    else order=optional(validDay(a.completedOn)?a.completedOn:'',validDay(b.completedOn)?b.completedOn:'',sort!=='completed-oldest');
    return order||text(a.title,b.title)||text(a.fileTitle,b.fileTitle)||text(a.file,b.file)||text(a.id,b.id);
  });
}
export function taskTone(task,today,soon) {
  if(task.status==='DONE')return '';
  if(task.deadline&&task.deadline<today)return 'overdue';
  if(task.deadline===today||task.scheduled===today)return 'today';
  if((task.deadline>today&&task.deadline<=soon)||(task.scheduled>today&&task.scheduled<=soon))return 'soon';
  return '';
}
export function taskGroup(task,today) {
  if(task.status==='DONE')return 'Completed';
  if(task.deadline&&task.deadline<today)return 'Missed deadlines';
  if(task.deadline===today||task.scheduled===today)return 'Today';
  if(task.scheduled&&task.scheduled<today)return 'Scheduled earlier';
  return taskDate(task)||'No date';
}
export function groupTasks(tasks,today) {
  const groups=Map.groupBy(tasks,t=>taskGroup(t,today));
  const order=key=>({'Missed deadlines':'0','Today':'1','Scheduled earlier':'2','No date':'4','Completed':'5'}[key]||'3'+key);
  return [...groups].sort(([a],[b])=>order(a).localeCompare(order(b)));
}
