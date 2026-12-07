export function taskDate(task) { return [task.deadline,task.scheduled].filter(Boolean).sort()[0] || ''; }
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
