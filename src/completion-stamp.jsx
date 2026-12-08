import React from 'react';
import {CheckCheck} from 'lucide-react';
import {validDay} from '../lib/calendar.mjs';

export function CompletionStamp({task,className=''}) {
  if(task.status!=='DONE'||!validDay(task.completedOn))return null;
  const label=new Date(task.completedOn+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'});
  return <span className={'completion-stamp '+className}><CheckCheck size={14} aria-hidden="true"/><span>Completed on <time dateTime={task.completedOn}>{label}</time></span></span>;
}
