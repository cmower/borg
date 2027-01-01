// Native files keep their original source. The Borg tree is an editable view,
// never the input to a whole-file export. No filesystem access or evaluation.
import {ensureReferences} from './references.mjs';
import {guardLocalVariables, literal} from './org-body.mjs';
import {readBody, patchBody} from './native-org-body.mjs';
import {empty, sameBody, unsupported} from './native-org-inline.mjs';
import {anchorId, nativeLinks} from './native-org-links.mjs';
import {readPlanning, patchPlanning} from './native-org-planning.mjs';

const heading = /^(\*+)(?:[ \t]+|$)/;
const taskDirective = /^[ \t]*#\+(?:(?:SEQ|TYP)_)?TODO:[ \t]*(.*)$/i;
const titleDirective = /^([ \t]*#\+TITLE:[ \t]*)(.*?)([ \t]*)$/i;
const planning = /^[ \t]*(?:CLOSED|SCHEDULED|DEADLINE):/;
const tags = /(^|[ \t]+)(:([\p{L}\p{N}_@#%:.-]+):)$/u;
const defaultWorkflow = 'TODO NEXT WAITING STARTED IN-PROGRESS | DONE CANCELLED CANCELED';
const initial = () => ({title:'', status:'', priority:'', deadline:'', scheduled:'', tags:[], collapsed:false, children:[]});

function scan(source, warnings) {
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  const lines = [];
  for (const [,text,eol] of source.slice(bom.length).matchAll(/([^\r\n]*)(\r\n?|\n|$)/g)) {
    if (text || eol) lines.push({text, eol});
  }
  const eol = lines[0]?.eol || '\n', units = [];
  for (let i = 0; i < lines.length; i++) {
    let {text} = lines[i], kind = '', unclosed = false;
    const block = text.match(/^\s*#\+BEGIN(?:_([\w-]+)|:)(?:\s|$)/i);
    const drawer = text.match(/^\s*:([\w@#%.-]+):\s*$/);
    if (block || drawer && drawer[1].toUpperCase() !== 'END') {
      kind = block ? 'block' : 'drawer';
      const close = block ? new RegExp('^\\s*#\\+END' + (block[1] ? '_' + block[1] : ':') + '\\s*$', 'i') : /^\s*:END:\s*$/i;
      let j = i + 1;
      while (j < lines.length && !close.test(lines[j].text) && !(drawer && heading.test(lines[j].text))) j++;
      if (j === lines.length || !close.test(lines[j].text)) {
        warnings.add('Unclosed blocks or drawers are preserved in Org source.');
        kind = 'block';
        unclosed = true;
        j--;
      }
      const span = lines.slice(i, j + 1);
      text = span.map((line,index) => line.text + (index < span.length - 1 ? line.eol : '')).join('');
      i = j;
    } else if (heading.test(text)) kind = 'heading';
    else if (/^\s*#\+/.test(text)) kind = 'directive';
    else if (/^\s*#(?:\s|$)/.test(text) || /-\*-/.test(text)) kind = 'comment';
    units.push({text, eol:lines[i].eol, kind, unclosed});
  }
  // An Emacs file-local variables footer belongs to the file, never the last
  // heading. Keep it at EOF across moves and insertions.
  const footer = units.findLastIndex(line => line.kind !== 'block' && /^\s*(?:#\s*)?local[ \t]+variables[ \t]*:\s*$/i.test(line.text));
  return {bom, eol, units, footer:footer < 0 ? [] : units.splice(footer)};
}

function taskWorkflow(value) {
  const words = side => side.trim().split(/\s+/).map(word => word.replace(/\(.*$/, '')).filter(Boolean);
  const [open, done] = value.split('|').map(words);
  const completed = done || [open.pop()].filter(Boolean);
  return new Map([...open.map(word => [word,'TODO']),
    ...completed.map(word => [word, /^CANCELLED$|^CANCELED$/i.test(word) ? 'CANCELLED' : 'DONE'])]);
}

function readHeading(text, workflows) {
  const section = initial();
  const [, stars, gap, original, trailing] = text.match(/^(\*+)([ \t]*)(.*?)([ \t]*)$/s);
  let rest = original;
  const suffix = rest.match(tags);
  if (suffix) {
    section.tags = suffix[3].split(':').filter(Boolean).slice(0,30).map(tag => tag.slice(0,100));
    rest = rest.slice(0, suffix.index);
  }
  const [word, space] = rest.match(/^(\S+)([ \t]*)/)?.slice(1) || [];
  const workflow = workflows.find(states => states.has(word));
  if (workflow) {
    section.status = workflow.get(word);
    section.orgKeyword = word;
    rest = rest.slice(word.length + space.length);
  }
  const priority = rest.match(/^\[#([A-Z0-9])\]([ \t]*)/);
  if (priority) {
    if (/^[ABC]$/.test(priority[1])) section.priority = priority[1];
    rest = rest.slice(priority[0].length);
  }
  section.title = rest.slice(0,500);
  return {section, level:stars.length, gap, workflow, space, priority, title:rest, suffix, trailing};
}

function read(source, {id = 'Untitled.org', makeId} = {}) {
  const warnings = new Set(), anchors = new Map(), headings = new Map();
  const file = scan(source, warnings);
  const {units} = file, directives = units.filter(line => line.kind === 'directive');
  const title = directives.find(line => titleDirective.test(line.text));
  const workflows = directives.map(line => line.text.match(taskDirective)).filter(Boolean).map(m => taskWorkflow(m[1]));
  if (!workflows.length) workflows.push(taskWorkflow(defaultWorkflow));
  const name = title?.text.match(titleDirective)[2].trim() || id.split('/').at(-1).replace(/\.org$/i,'').trim() || 'Untitled';
  if (name.length > 300) warnings.add('The full document title is available in Org source.');
  const document = {format:'borg', version:1, title:name.slice(0,300), sections:[]};
  const records = [], stack = [], used = new Set();
  let i = 0;
  // Everything before the first heading belongs to the document. Keep the
  // original directives, drawers and comments interleaved with visible blocks.
  while (i < units.length && units[i].kind !== 'heading') i++;
  const preamble = units.slice(0, i);
  while (i < units.length) {
    const line = units[i++];
    const info = readHeading(line.text, workflows), {section, level} = info;
    if (info.title?.length > 500 || info.suffix && info.suffix[3] !== section.tags.join(':')) {
      warnings.add('Some long headings or tags are abbreviated. The full text is in Org source.');
    }
    while (stack.length && stack.at(-1).level >= level) stack.pop();
    if (stack.length >= 16) {
      stack.length = 15;
      warnings.add('Very deep outlines are shown at the nearest supported level.');
    }
    const parent = stack.at(-1);
    (parent ? parent.section.children : document.sections).push(section);
    const dates = [];
    while (i < units.length && planning.test(units[i].text)) dates.push(units[i++]);
    const plan = readPlanning(dates, section, warnings);
    const lines = [];
    while (i < units.length && units[i].kind !== 'heading') lines.push(units[i++]);
    const properties = lines.find(unit => unit.kind === 'drawer' && /^\s*:PROPERTIES:/i.test(unit.text));
    const keys = [...(properties?.text || '').matchAll(/^[ \t]*:(CUSTOM_ID|ID):[ \t]+(\S+)[ \t]*$/gim)];
    const preferred = keys.find(key => key[1].toUpperCase() === 'CUSTOM_ID') || keys[0];
    const base = makeId?.() || (preferred ? anchorId(preferred[2], preferred[1].toUpperCase() === 'CUSTOM_ID') : 'org-h-' + records.length);
    section.id = base;
    let n = 1;
    while (used.has(section.id)) section.id = base + '-' + n++;
    used.add(section.id);
    for (const key of keys) anchors.set(key[2], anchors.has(key[2]) ? '' : section.id);
    headings.set(section.title, headings.has(section.title) ? '' : section.id);
    const record = {line, info, level, section, parent, plan, lines};
    records.push(record);
    stack.push(record);
  }
  for (const [name, value] of anchors) if (!value) anchors.delete(name);
  const links = nativeLinks(id, anchors, headings);
  links.index(preamble, '');
  for (const record of records) links.index(record.lines, record.section.id);
  function layout(lines) {
    const result = readBody(lines, links);
    if (result.blocks.some(block => block.table?.after.length)) {
      warnings.add('Org formulas stay unchanged. Check references in Emacs after adding or removing rows or columns.');
    }
    return result;
  }
  const intro = layout(preamble);
  if (intro.blocks.length) document.body = intro.body;
  for (const record of records) {
    record.layout = layout(record.lines);
    record.section.body = record.layout.body;
  }
  ensureReferences(document);
  return {document, anchors:Object.fromEntries(anchors), warnings:[...warnings], records, file, preamble, intro, title, workflows, links};
}

export function parseNativeOrg(source, options = {}) {
  const {document, anchors, warnings} = read(source, options);
  return {document, anchors, warnings};
}

function safeTitle(text) {
  if (/[\r\n\u2028\u2029]/.test(text) || guardLocalVariables(literal(text)) !== text) {
    unsupported('This title contains special Org syntax.');
  }
  return text;
}

function writeHeading(record, next, level, workflows) {
  const {info = {}, section:old = initial()} = record || {};
  const sameTags = JSON.stringify(next.tags) === JSON.stringify(old.tags);
  const unchanged = old.title === next.title && old.status === next.status && old.priority === next.priority && sameTags;
  if (record?.line && unchanged) return '*'.repeat(level) + record.line.text.slice(info.level);
  if (old.title !== next.title && info.title?.length > 500 ||
      !sameTags && info.suffix && info.suffix[3] !== old.tags.join(':')) {
    unsupported('This heading or tag list exceeds the visual editor’s limits.');
  }
  let keyword = old.orgKeyword;
  if (old.status !== next.status) {
    const workflow = info.workflow || workflows[0];
    keyword = next.status && [...workflow].find(([,state]) => state === next.status)?.[0];
    if (next.status && !keyword) unsupported('The file’s task workflow has no matching state.');
  }
  const priority = old.priority === next.priority ? info.priority?.[1] : next.priority;
  const title = info.title !== undefined && old.title === next.title ? info.title : safeTitle(next.title);
  let value = title;
  if (priority) value = '[#' + priority + ']' + (value ? info.priority?.[2] || ' ' : '') + value;
  if (keyword) value = keyword + (value ? info.space || ' ' : '') + value;
  if (!sameTags && next.tags.some(tag => !/^[\p{L}\p{N}_@#%.-]+$/u.test(tag))) unsupported('Org tags cannot contain spaces or colons.');
  const suffix = sameTags ? info.suffix?.[2] : next.tags.length ? ':' + next.tags.join(':') + ':' : '';
  if (suffix) value += (value ? info.suffix?.[1] || ' ' : '') + suffix;
  const text = '*'.repeat(level) + (info.gap || ' ') + value + (info.trailing || '');
  const parsed = readHeading(text, workflows).section;
  if (parsed.title !== next.title.trim() || parsed.status !== next.status || parsed.priority !== next.priority ||
      JSON.stringify(parsed.tags) !== JSON.stringify(next.tags)) unsupported('This heading would be interpreted as Org metadata.');
  return text;
}

function flatten(sections, result = []) {
  for (const section of sections) {
    result.push(section);
    flatten(section.children, result);
  }
  return result;
}

export function patchNativeOrg(source, previousDocument, nextDocument, {id} = {}) {
  const {records, file, preamble, intro, title, workflows, links} = read(source, {id});
  const previous = flatten(previousDocument.sections);
  if (previous.length !== records.length || previous.some((section, i) => {
    const parsed = records[i].section;
    return section.title.trim() !== parsed.title.trim() || section.status !== parsed.status ||
      section.children.length !== parsed.children.length;
  })) unsupported('The source outline has changed. Reload the document.');
  if (!!previousDocument.archived !== !!nextDocument.archived || !!previousDocument.quickInbox !== !!nextDocument.quickInbox) {
    unsupported('Borg library flags cannot be saved in native Org.');
  }
  // Session IDs (including IDs of newly inserted headings) need not equal the
  // deterministic IDs from a fresh read. Align the last saved outline by order.
  const byId = new Map(previous.map((section,i) => [section.id,records[i]]));
  const saved = new Map(previous.map(section => [section.id, section]));
  const shape = doc => JSON.stringify(flatten(doc.sections).map(s => [s.id,s.children.length]));
  const structural = shape(previousDocument) !== shape(nextDocument);
  links.prepare(nextDocument);
  const {bom, eol, footer} = file;
  // The editor requires a paragraph even when empty. Clearing the introduction
  // removes its visible lines, leaving the file's own blank lines untouched.
  const body = nextDocument.body;
  const cleared = !body || (body.content?.length === 1 && sameBody(body.content[0], empty()));
  const output = !links.needsName(body) && sameBody(previousDocument.body || {}, body || {}) ? preamble :
    patchBody(preamble, intro, cleared ? {type:'doc'} : body, links, eol, previousDocument.body);
  if (previousDocument.title !== nextDocument.title) {
    const name = safeTitle(nextDocument.title);
    if (title?.text.match(titleDirective)[2].length > 300) unsupported('The document title exceeds the visual editor’s limit.');
    if (title) title.text = title.text.replace(titleDirective, (_, start, old, tail) => start + name + tail);
    else output.splice(output[0]?.text.includes('-*-') ? 1 : 0, 0, {text:'#+TITLE: ' + name, eol});
  }
  const used = new Set();
  const blankPlan = {lines:[], dates:new Map()};
  function write(sections, parent, parentLevel) {
    let siblingLevel = Infinity;
    for (const next of sections) {
      const record = byId.get(next.id), old = record?.section || initial();
      if (used.has(next.id)) unsupported('Two headings have the same ID.');
      used.add(next.id);
      let level = parentLevel + (record && record.parent === parent ? record.level - (parent?.level || 0) : 1);
      // Org permits skipping a level, but a later, deeper heading would
      // become a child of its preceding sibling after a move.
      if (structural) level = Math.min(level, siblingLevel);
      siblingLevel = level;
      output.push({text:writeHeading(record, next, level, workflows), eol:record?.line.eol ?? eol});
      output.push(...patchPlanning(record?.plan || blankPlan, old, next, eol));
      const body = record && !links.needsName(next.body) && sameBody(saved.get(next.id).body, next.body) ? record.lines :
        patchBody(record?.lines || [], record?.layout || {blocks:[]}, next.body, links, eol, saved.get(next.id)?.body);
      for (const line of body) output.push(line);
      write(next.children, record || null, level);
    }
  }
  write(nextDocument.sections, undefined, 0);
  for (const [key, record] of byId) {
    if (!used.has(key) && record.lines.some(line => line.kind === 'directive' && (line === title || taskDirective.test(line.text)))) {
      unsupported('The selected heading contains file-wide Org settings.');
    }
  }
  for (const line of footer) output.push(line);
  const finalNewline = /[\r\n]$/.test(source);
  const result = bom + output.map((line,i) => line.text + (i < output.length - 1 || finalNewline ? line.eol || eol : '')).join('');
  if (structural && used.size) {
    const parsed = read(result, {id}).records, expected = flatten(nextDocument.sections);
    if (parsed.length !== expected.length || expected.some((s,i) => {
      const actual = parsed[i].section;
      return s.children.length !== actual.children.length || s.title.trim() !== actual.title.trim();
    })) unsupported('This change would alter the structure of the Org outline.');
  }
  return result;
}
