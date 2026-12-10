import {localDay,validDay,shiftDay} from './calendar.mjs';
import {isClosedStatus} from './task-status.mjs';

export const repeatUnits=['day','week','month','year'];
export const repeatModes=['schedule','completion','step'];
export function repeatLabel(repeat) {
  if(!repeat)return '';
  return repeat.every===1?{day:'Daily',week:'Weekly',month:'Monthly',year:'Yearly'}[repeat.unit]:`Every ${repeat.every} ${repeat.unit}s`;
}
const sameRule=(a,b)=>a&&b&&a.every===b.every&&a.unit===b.unit&&a.from===b.from;
export function validateRepeat(task) {
  const fail=message=>{throw Object.assign(new Error(message),{status:400});};
  const rule=r=>r&&typeof r==='object'&&!Array.isArray(r)&&Number.isInteger(r.every)&&r.every>=1&&r.every<=999&&repeatUnits.includes(r.unit)&&repeatModes.includes(r.from);
  if(task.repeat!=null) {
    if(!rule(task.repeat))fail('Invalid repeat schedule. Choose every 1–999 days, weeks, months or years.');
    if(task.repeat.anchors!=null && (typeof task.repeat.anchors!=='object'||Array.isArray(task.repeat.anchors)||Object.entries(task.repeat.anchors).some(([key,value])=>!['deadline','scheduled'].includes(key)||!validDay(value))))fail('Invalid repeat schedule anchor.');
  }
  if(task.completions!==undefined) {
    if(!Array.isArray(task.completions)||task.completions.length>10000)fail('A task can retain up to 10,000 repeat completions.');
    const ids=new Set();
    for(const event of task.completions) {
      if(!event||typeof event.id!=='string'||!/^[-\w]{1,100}$/.test(event.id)||ids.has(event.id)||!validDay(event.completedOn))fail('Invalid repeat completion history.');
      ids.add(event.id);
      if(event.completedAt!==undefined && (typeof event.completedAt!=='string'||event.completedAt.length>40||!Number.isFinite(Date.parse(event.completedAt))))fail('Invalid completion time.');
      if(!rule(event.repeat)||typeof event.title!=='string'||event.title.length>500||!['','A','B','C'].includes(event.priority)||!Array.isArray(event.tags)||event.tags.length>30||event.tags.some(t=>typeof t!=='string'||t.length>100))fail('Invalid repeat completion details.');
      if(['deadline','scheduled'].some(k=>event[k]!==''&&!validDay(event[k])))fail('Invalid occurrence date.');
    }
  }
}

function calendarOffset(anchor,amount,unit) {
  if(unit==='day'||unit==='week')return shiftDay(anchor,amount*(unit==='week'?7:1));
  const date=new Date(anchor+'T12:00:00'),day=date.getDate();
  date.setDate(1);
  if(unit==='month')date.setMonth(date.getMonth()+amount);else date.setFullYear(date.getFullYear()+amount);
  const last=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();date.setDate(Math.min(day,last));
  return localDay(date);
}
export function nextRepeatDate(current,repeat,completedOn,anchor=current) {
  if(!validDay(current)||!validDay(completedOn)||!validDay(anchor))throw new Error('A repeat needs valid calendar dates.');
  if(repeat.from==='completion')return checked(calendarOffset(completedOn,repeat.every,repeat.unit));
  const threshold=repeat.from==='step'?current:[current,completedOn].sort().at(-1);
  const a=new Date(anchor+'T12:00:00'),t=new Date(threshold+'T12:00:00');
  const distance=repeat.unit==='year'?t.getFullYear()-a.getFullYear():repeat.unit==='month'?(t.getFullYear()-a.getFullYear())*12+t.getMonth()-a.getMonth():Math.floor((Date.parse(threshold)-Date.parse(anchor))/86400000)/(repeat.unit==='week'?7:1);
  let n=Math.max(1,Math.floor(distance/repeat.every)),next=calendarOffset(anchor,n*repeat.every,repeat.unit);
  if(next<=threshold)next=calendarOffset(anchor,(n+1)*repeat.every,repeat.unit);
  return checked(next);
}
function checked(date) {if(!validDay(date))throw Object.assign(new Error('This repeat would go beyond the supported calendar. Choose a shorter interval.'),{status:400});return date;}

// Shared by the editor and server: already-expanded client completions must not be logged twice.
export function repeatTransition(task,old,today=localDay(),now=new Date().toISOString()) {
  if(!task.repeat)return false;
  const previousIds=new Set((old?.completions||[]).map(e=>e.id));
  const hasNewLog=(task.completions||[]).some(e=>!previousIds.has(e.id));
  const anchors={...task.repeat.anchors};
  for(const key of ['deadline','scheduled']) {
    if(!task[key])delete anchors[key];
    else if(!anchors[key]||old&&!hasNewLog&&(!sameRule(task.repeat,old.repeat)||task[key]!==old[key]))anchors[key]=task[key];
  }
  task.repeat={...task.repeat,anchors};
  if(!old||task.status!=='DONE'||old.status==='DONE')return false;
  if((task.completions?.length||0)>=10000)throw Object.assign(new Error('This task has 10,000 completions. Create a new repeating task to continue; its history is preserved.'),{status:400});
  const completedOn=task.completedOn||today,rule={every:task.repeat.every,unit:task.repeat.unit,from:task.repeat.from};
  const next={};
  for(const key of ['deadline','scheduled'])if(task[key])next[key]=nextRepeatDate(task[key],task.repeat,completedOn,anchors[key]);
  if(!Object.keys(next).length){anchors.scheduled=completedOn;next.scheduled=nextRepeatDate(completedOn,task.repeat,completedOn);}
  task.completions=[...(task.completions||[]),{id:crypto.randomUUID(),completedOn,completedAt:now,title:task.title,priority:task.priority,tags:[...task.tags],deadline:task.deadline,scheduled:task.scheduled,repeat:rule}];
  Object.assign(task,next);task.status='TODO';delete task.completedOn;return true;
}

export function reviewOccurrences(tasks) {
  return tasks.flatMap(task=>[
    ...(task.completions||[]).map(event=>({...task,...event,id:task.id,completionId:event.id,repeated:true,status:'DONE',cancelledOn:undefined,completions:undefined})),
    ...(isClosedStatus(task.status)?[{...task,repeated:!!task.repeat}]:[]),
  ]);
}
