import {validDay} from './calendar.mjs';
import {orgTimestamp} from './org-body.mjs';
import {closedDate, closedDateField, isClosedStatus} from './task-status.mjs';
import {unsupported} from './native-org-inline.mjs';

const fields = {CLOSED:'closed', SCHEDULED:'scheduled', DEADLINE:'deadline'};
const units = {d:'day', w:'week', m:'month', y:'year'};
const modes = {'+':'step', '++':'schedule', '.+':'completion'};
const repeater = /(?:^|\s)(\+\+|\.\+|\+)(\d+)([hdwmy])(\S*)/;

function repeatToken(rule) {
  return rule ? ({step:'+', schedule:'++', completion:'.+'})[rule.from] + rule.every + rule.unit[0] : '';
}

// A planning line belongs immediately under the heading. Dates in drawers,
// examples, running text and later paragraphs must never become task dates.
export function readPlanning(lines, section, warnings) {
  const dates = new Map(), stamps = [];
  let unsafe = false;
  for (const line of lines) {
    const syntax = /\b(CLOSED|SCHEDULED|DEADLINE):[ \t]*([<[])(\d{4}-\d\d-\d\d)([^>\]]*)([>\]])/g;
    for (const match of line.text.matchAll(syntax)) {
      const [text, kind, open, day, extra, close] = match;
      if (!validDay(day) || (open === '<') !== (close === '>') || dates.has(kind)) { unsafe = true; continue; }
      const repeat = kind !== 'CLOSED' && extra.match(repeater);
      const entry = {line, text, at:match.index, kind, day, extra, repeat};
      dates.set(kind, entry);
      if (kind === 'CLOSED') {
        if (isClosedStatus(section.status)) section[closedDateField(section)] = day;
      } else {
        section[fields[kind]] = day;
        stamps.push(entry);
      }
    }
    if (line.text.replace(syntax, '').trim()) unsafe = true;
  }
  const repeated = stamps.filter(entry => entry.repeat);
  if (repeated.length) {
    const [, mode, count, unit, tail] = repeated[0].repeat;
    if (section.status && !tail && units[unit] && +count > 0 && +count < 1000 &&
        repeated.length === stamps.length && repeated.every(entry => entry.repeat[0].trim() === repeated[0].repeat[0].trim())) {
      section.repeat = {every:+count, unit:units[unit], from:modes[mode]};
    } else warnings.add('Complex repeats are preserved in Org source.');
  }
  if (unsafe) warnings.add('Ambiguous planning lines are preserved in Org source.');
  return {lines, dates, unsafe, repeated:repeated.length > 0};
}

function changeStamp(entry, day, interval) {
  let extra = entry.extra;
  if (day !== entry.day) {
    extra = extra.replace(/^([ \t]+)(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/i, (_, space) => space + orgTimestamp(day).slice(12, 15));
  }
  if (interval !== undefined) {
    if (entry.repeat) extra = extra.replace(repeater, part => interval ? part.replace(part.trim(), interval) : '');
    else if (interval) extra += ' ' + interval;
  }
  const prefix = entry.text.slice(0, entry.text.indexOf(entry.day));
  return prefix + day + extra + entry.text.at(-1);
}

export function patchPlanning(plan, old, next, eol) {
  const interval = repeatToken(next.repeat), changed = interval !== repeatToken(old.repeat);
  if (JSON.stringify(old.completions || []) !== JSON.stringify(next.completions || []) ||
      plan.repeated && isClosedStatus(next.status) && next.status !== old.status) {
    unsupported('Complete this repeating task in Emacs to preserve its history.');
  }
  if (changed && plan.repeated && !old.repeat || interval && (!next.status || !next.deadline && !next.scheduled)) {
    unsupported('An Org repeat needs a task with an unambiguous schedule or deadline.');
  }
  const replacements = new Map(), additions = [];
  for (const [kind, field] of Object.entries(fields)) {
    const closed = kind === 'CLOSED';
    const before = closed ? closedDate(old) : old[field] || '';
    const day = closed ? closedDate(next) : next[field] || '';
    if (before === day && (closed || !changed || !day)) continue;
    if (day && !validDay(day)) unsupported('Choose a valid calendar date.');
    if (plan.unsafe) unsupported('This heading contains an ambiguous planning line.');
    const entry = plan.dates.get(kind);
    if (entry) {
      replacements.set(entry, day ? changeStamp(entry, day, !closed && changed ? interval : undefined) : '');
    } else if (day) {
      const stamp = orgTimestamp(day);
      additions.push(kind + ': ' + (closed ? stamp : '<' + stamp.slice(1,-1) + (interval ? ' ' + interval : '') + '>'));
    }
  }
  const result = [];
  for (const line of plan.lines) {
    let text = line.text;
    for (const [entry, value] of [...replacements].sort(([a],[b]) => b.at - a.at)) {
      if (entry.line !== line) continue;
      let start = entry.at, end = start + entry.text.length;
      if (!value) {
        if (text.slice(0, start).trim()) start -= text.slice(0, start).match(/[ \t]*$/)[0].length;
        else end += text.slice(end).match(/^[ \t]*/)[0].length;
      }
      text = text.slice(0, start) + value + text.slice(end);
    }
    if (text.trim()) result.push({...line, text});
  }
  if (additions.length) {
    if (result.length) result[0].text = result[0].text.replace(/[ \t]*$/, tail => ' ' + additions.join(' ') + tail);
    else result.push({text:additions.join(' '), eol});
  }
  return result;
}
