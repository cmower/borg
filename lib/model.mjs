import {validateImageStyle} from './image-style.mjs';
import { randomUUID } from 'node:crypto';
import { ensureReferences } from './references.mjs';
import {validTimestamp} from './note-tools.mjs';
import { cellColour } from './cell-colour.mjs';
import { validTextColour } from './text-colour.mjs';
import { validateRepeat } from './recurrence.mjs';
import {normalizeTaskStatus,taskStatuses} from './task-status.mjs';

export const emptyBody = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });
export function section(title = 'Untitled section', extra = {}) {
  return { id: randomUUID(), title, status: '', priority: '', deadline: '', scheduled: '', tags: [], collapsed: false, body: emptyBody(), children: [], ...extra };
}
export function newDocument(title = 'Untitled') {
  return { format: 'borg', version: 1, title, sections: [section('Notes')] };
}
export function validateDocument(doc) {
  const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
  const str = (s, max) => typeof s === 'string' && s.length <= max;
  if (!doc || doc.format !== 'borg' || doc.version !== 1 || !str(doc.title, 300) || !doc.title.trim()) fail('Unsupported or invalid Borg document.');
  if (doc.quickInbox !== undefined && typeof doc.quickInbox !== 'boolean') fail('Invalid Quick inbox.');
  if(doc.archived!==undefined&&typeof doc.archived!=='boolean')fail('Invalid archive state.');
  let count = 0; const ids = new Set();
  const date = s => s === '' || (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s);
  const nodes = new Set(['doc','paragraph','text','heading','bulletList','orderedList','listItem','blockquote','codeBlock','hardBreak','horizontalRule','image','table','tableRow','tableCell','tableHeader','equation','inlineEquation','taskList','taskItem','timestamp','dateHeading']);
  function body(node, depth = 0) {
    if (++count > 100000 || depth > 40 || !node || !nodes.has(node.type)) fail('Invalid editor content.');
    if(['timestamp','dateHeading'].includes(node.type)&&!validTimestamp(node.attrs?.value))fail('Invalid note timestamp.');
    if(node.type==='taskItem'&&(typeof node.attrs?.checked!=='boolean'||(node.attrs.partial!==undefined&&typeof node.attrs.partial!=='boolean')))fail('Invalid checklist item.');
    if(node.type==='taskList'&&(!node.content?.length||node.content.some(n=>n.type!=='taskItem')))fail('Invalid checklist.');
    if(node.type==='taskItem'&&node.content?.[0]?.type!=='paragraph')fail('Checklist items must start with a paragraph.');
    if (node.text !== undefined && !str(node.text, 2000000)) fail('Invalid text.');
    if (node.type === 'image' && !/^\/assets-local\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(node.attrs?.src || '')) fail('Images must be added through Borg.');
    if(node.type==='image')validateImageStyle(node.attrs);
    if (node.type === 'image' && node.attrs?.caption !== undefined && !str(node.attrs.caption, 2000)) fail('Image captions must be text of at most 2000 characters.');
    if (['image','table','equation','inlineEquation','dateHeading'].includes(node.type)) {
      if (node.attrs?.referenceId && !/^[a-zA-Z0-9_-]{1,100}$/.test(node.attrs.referenceId)) fail('Invalid reference target.');
      if (node.attrs?.caption !== undefined && !str(node.attrs.caption, 2000)) fail('Captions must be text of at most 2000 characters.');
    }
    if (['equation','inlineEquation'].includes(node.type) && !str(node.attrs?.latex, 20000)) fail('Equations must contain at most 20,000 characters of LaTeX.');
    if (node.type === 'equation' && node.attrs.numbered !== undefined && typeof node.attrs.numbered !== 'boolean') fail('Invalid equation numbering.');
    if (node.type === 'table' && (!node.content?.length || node.content.length > 500 || node.content.some(n => n.type !== 'tableRow'))) fail('Invalid table (maximum 500 rows).');
    if (node.type === 'tableRow' && (!node.content?.length || node.content.length > 100 || node.content.some(n => !['tableCell','tableHeader'].includes(n.type)))) fail('Invalid table row (maximum 100 columns).');
    if (['tableCell','tableHeader'].includes(node.type)) {
      if (node.attrs?.backgroundColor != null && !cellColour(node.attrs.backgroundColor)) fail('Invalid table cell shading.');
      for (const key of ['colspan','rowspan']) if (node.attrs?.[key] != null && (!Number.isInteger(node.attrs[key]) || node.attrs[key] < 1 || node.attrs[key] > 500)) fail('Invalid table cell span.');
      if (node.attrs?.colwidth != null && (!Array.isArray(node.attrs.colwidth) || node.attrs.colwidth.length > 100 || node.attrs.colwidth.some(w => !Number.isFinite(w) || w < 0 || w > 10000))) fail('Invalid column width.');
      if (!node.content?.length) fail('Table cells must contain a paragraph.');
    }
    if (node.content !== undefined) { if (!Array.isArray(node.content)) fail('Invalid editor content.'); node.content.forEach(n => body(n, depth + 1)); }
    if (node.marks !== undefined && (!Array.isArray(node.marks) || node.marks.some(m => !['bold','italic','underline','strike','code','link','textStyle','highlight'].includes(m.type)))) fail('Unsupported text formatting.');
    for (const mark of node.marks || []) {
      if (!['textStyle','highlight'].includes(mark.type) || mark.attrs?.color == null) continue;
      if (mark.attrs.color === '') mark.attrs = {...mark.attrs, color:null};
      else if (!validTextColour(mark.attrs.color)) fail('Invalid text colour.');
    }
  }
  function walk(items, depth = 0) {
    if (!Array.isArray(items) || depth > 16) fail('Sections may be nested up to 16 levels.');
    for (const s of items) {
      if (++count > 100000 || !s || !str(s.id, 100) || !s.id || ids.has(s.id) || !str(s.title, 500)) fail('Invalid or duplicate section.');
      ids.add(s.id);
      s.status=normalizeTaskStatus(s.status);
      if (!['',...taskStatuses].includes(s.status) || !['','A','B','C'].includes(s.priority) || !date(s.deadline) || !date(s.scheduled) || typeof s.collapsed !== 'boolean') fail('Invalid task properties.');
      if (s.completedOn !== undefined && !date(s.completedOn)) fail('Invalid completion date.');
      if (s.cancelledOn !== undefined && !date(s.cancelledOn)) fail('Invalid cancellation date.');
      validateRepeat(s);
      if (!Array.isArray(s.tags) || s.tags.length > 30 || s.tags.some(t => !str(t, 100))) fail('Invalid tags.');
      if (s.body?.type !== 'doc') fail('Invalid section content.');
      body(s.body); walk(s.children, depth + 1);
    }
  }
  if (doc.body !== undefined) {
    if (doc.body?.type !== 'doc') fail('Invalid document content.');
    body(doc.body);
  }
  walk(doc.sections); return ensureReferences(doc);
}
export function flatten(sections, result = []) {
  for (const s of sections) { result.push(s); flatten(s.children, result); } return result;
}
export function welcomeDocument() {
  const paragraph = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  return { format: 'borg', version: 1, title: 'Welcome aborg.', sections: [
    section('A little structure. A clearer mind.', { body: { type: 'doc', content: [paragraph('Your notes, plans, and next steps — together in one calm place. Borg brings the outline you love into the browser, with a few modern comforts.'), paragraph('Start writing here, or create a document of your own. Everything is saved locally in your document folder.')] } }),
    section('Make yourself at home', { status: 'TODO', priority: 'B', body: { type: 'doc', content: [paragraph('Click a heading to rename it. Use the chevron to fold a section, and the + button to nest another one inside it. Select text to format it with the toolbar.')] }, children: [
      section('Give your next task a deadline', { status: 'TODO', body: { type: 'doc', content: [paragraph('Open the task properties beside any heading. Add a deadline, schedule a day, or choose a priority. Your task will appear in the agenda.')] } }),
      section('Bring your ideas to life', { body: { type: 'doc', content: [paragraph('Paste a screenshot or a copied image directly into a section. You can also drop an image file or use the image button. Select it and drag any corner to resize.')] } })
    ] }),
    section('A few useful shortcuts', { collapsed: true, body: { type: 'doc', content: [paragraph('Ctrl+B: bold · Ctrl+I: italic · Ctrl+K: add a link · Ctrl+Z: undo text edits · Ctrl+S: save now. Markdown shortcuts also work: type - followed by a space for a list, or > followed by a space for a quote.')] } })
  ] };
}
