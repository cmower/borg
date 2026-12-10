import React from 'react';
import {agendaTimeline,agendaDateLabel,agendaDateTarget} from '../lib/agenda.mjs';

function goToDate(tasks,date,today) {
  const destination=agendaDateTarget(tasks,date,today);
  if(!destination)return;
  const target=destination.date?[...document.querySelectorAll('.agenda-group')].find(node=>node.dataset.agendaDate===date):[...document.querySelectorAll('.task-row')].find(node=>node.dataset.taskFile===destination.file&&node.dataset.taskId===destination.id);
  if(!target)return;
  target.style.scrollMarginTop=((document.querySelector('.fixed-top')?.getBoundingClientRect().height||0)+16)+'px';
  target.focus({preventScroll:true});
  target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
export function AgendaTimeline({tasks,scope,today}) {
  const timeline=agendaTimeline(tasks,scope,today);
  if(!timeline)return null;
  const {days,later}=timeline;
  return <section className="agenda-timeline" aria-label="Agenda day timeline">
    <div className={'timeline-days '+(days.length>14?'timeline-dense':'')} style={{gridTemplateColumns:`repeat(${days.length},minmax(0,1fr))`}}>
      {days.map(day=>{const label=agendaDateLabel(day.date,today)+' — '+(day.tasks?day.due+' due, '+day.scheduled+' scheduled':'No tasks');return <button type="button" key={day.date} className={'timeline-day '+(day.weekend?'weekend ':'')+(day.today?'is-today ':'')+(day.past?'past ':'')+(day.tasks?'has-tasks':'')} disabled={!day.tasks} title={label} aria-label={(day.tasks?'Go to ':'')+label} onClick={()=>goToDate(tasks,day.date,today)}>
        <span className="timeline-weekday">{new Date(day.date+'T12:00:00').toLocaleDateString(undefined,{weekday:'narrow'})}</span><span className="timeline-date">{Number(day.date.slice(8))}</span><span className="timeline-count">{day.tasks||'·'}</span>{day.today&&<span className="timeline-today">Today</span>}
      </button>;})}
    </div>
    {later>0&&<small className="timeline-later">{later} task{later===1?'':'s'} beyond this timeline, listed below.</small>}
  </section>;
}
