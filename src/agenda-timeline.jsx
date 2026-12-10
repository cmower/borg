import React from 'react';
import {agendaTimeline,agendaDateLabel} from '../lib/agenda.mjs';

export function AgendaTimeline({tasks,scope,today}) {
  const timeline=agendaTimeline(tasks,scope,today);
  if(!timeline)return null;
  const {days,nextDeadline,daysUntilNext,later}=timeline;
  return <section className="agenda-timeline" aria-label="Agenda day timeline">
    <div className="timeline-heading"><span>{nextDeadline?<><strong>Next deadline {daysUntilNext===0?'today':daysUntilNext===1?'tomorrow':'in '+daysUntilNext+' days'}</strong> · {new Date(nextDeadline+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short'})}</>:'No upcoming deadlines in this view'}</span><small><i/>Weekend{scope==='all'?' · next 31 days':''}</small></div>
    <div className={'timeline-days '+(days.length>14?'timeline-dense':'')} style={{gridTemplateColumns:`repeat(${days.length},minmax(0,1fr))`}}>
      {days.map(day=>{const label=agendaDateLabel(day.date,today)+' — '+(day.tasks?day.due+' due, '+day.scheduled+' scheduled':'No tasks');return <div key={day.date} className={'timeline-day '+(day.weekend?'weekend ':'')+(day.today?'is-today ':'')+(day.past?'past ':'')+(day.tasks?'has-tasks':'')} tabIndex={0} role="img" title={label} aria-label={label}>
        <span className="timeline-weekday">{new Date(day.date+'T12:00:00').toLocaleDateString(undefined,{weekday:'narrow'})}</span><span className="timeline-date">{Number(day.date.slice(8))}</span><span className="timeline-count">{day.tasks||'·'}</span>{day.today&&<span className="timeline-today">Today</span>}
      </div>;})}
    </div>
    {later>0&&<small className="timeline-later">{later} task{later===1?'':'s'} beyond this timeline, listed below.</small>}
  </section>;
}
