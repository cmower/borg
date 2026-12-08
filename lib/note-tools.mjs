import {validDay} from './review.mjs';

export function validTimestamp(value) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?$/.test(value) && validDay(value.slice(0,10)) && (value.length===10 || (+value.slice(11,13)<24 && +value.slice(14)<60));
}
export function timestampLabel(value) {
  if(!validTimestamp(value))return value||'';
  const day=new Date(value.slice(0,10)+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
  return day+(value.length>10?' · '+value.slice(11):'');
}
export function todayTimestamp(now=new Date()) {
  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
export function timestampNodes(text) {
  const out=[];let cursor=0;
  for(const m of text.matchAll(/\[(\d{4}-\d{2}-\d{2})(?:\s+[A-Za-z]{2,})?(?:\s+(\d{2}:\d{2}))?\]/g)) {
    const value=m[1]+(m[2]?' '+m[2]:'');if(!validTimestamp(value))continue;
    if(m.index>cursor)out.push({type:'text',text:text.slice(cursor,m.index)});
    out.push({type:'timestamp',attrs:{value}});cursor=m.index+m[0].length;
  }
  if(cursor<text.length)out.push({type:'text',text:text.slice(cursor)});
  return out;
}
