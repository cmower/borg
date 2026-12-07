import { randomUUID } from 'node:crypto';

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
  let count = 0; const ids = new Set();
  const date = s => s === '' || (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s);
  const nodes = new Set(['doc','paragraph','text','heading','bulletList','orderedList','listItem','blockquote','codeBlock','hardBreak','horizontalRule','image']);
  function body(node, depth = 0) {
    if (++count > 100000 || depth > 40 || !node || !nodes.has(node.type)) fail('Invalid editor content.');
    if (node.text !== undefined && !str(node.text, 2000000)) fail('Invalid text.');
    if (node.type === 'image' && !/^\/assets-local\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(node.attrs?.src || '')) fail('Images must be added through Borg.');
    if (node.type === 'image' && node.attrs?.caption !== undefined && !str(node.attrs.caption, 2000)) fail('Image captions must be text of at most 2000 characters.');
    if (node.content !== undefined) { if (!Array.isArray(node.content)) fail('Invalid editor content.'); node.content.forEach(n => body(n, depth + 1)); }
    if (node.marks !== undefined && (!Array.isArray(node.marks) || node.marks.some(m => !['bold','italic','underline','strike','code','link'].includes(m.type)))) fail('Unsupported text formatting.');
  }
  function walk(items, depth = 0) {
    if (!Array.isArray(items) || depth > 16) fail('Sections may be nested up to 16 levels.');
    for (const s of items) {
      if (++count > 100000 || !s || !str(s.id, 100) || !s.id || ids.has(s.id) || !str(s.title, 500)) fail('Invalid or duplicate section.');
      ids.add(s.id);
      if (!['','TODO','NEXT','WAITING','DONE'].includes(s.status) || !['','A','B','C'].includes(s.priority) || !date(s.deadline) || !date(s.scheduled) || typeof s.collapsed !== 'boolean') fail('Invalid task properties.');
      if (s.completedOn !== undefined && !date(s.completedOn)) fail('Invalid completion date.');
      if (!Array.isArray(s.tags) || s.tags.length > 30 || s.tags.some(t => !str(t, 100))) fail('Invalid tags.');
      if (s.body?.type !== 'doc') fail('Invalid section content.');
      body(s.body); walk(s.children, depth + 1);
    }
  }
  walk(doc.sections); return doc;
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
