import {closedDate,closedDateLabel} from '../lib/task-status.mjs';
import React from 'react';
import {CheckCheck,X} from 'lucide-react';
import {validDay} from '../lib/calendar.mjs';

export function CompletionStamp({task,className=''}) {
  const date=closedDate(task);if(!validDay(date))return null;
  const label=new Date(date+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'long',year:'numeric'});
  return <span className={'completion-stamp '+(task.status==='CANCELLED'?'cancelled-stamp ':'')+className}>{task.status==='CANCELLED'?<X size={14} aria-hidden="true"/>:<CheckCheck size={14} aria-hidden="true"/>}<span>{closedDateLabel(task)} <time dateTime={date}>{label}</time></span></span>;
}
