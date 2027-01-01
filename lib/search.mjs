import { bodyText } from './references.mjs';
export function searchDocument(id, document, query) {
  const needle = query.trim().toLowerCase().slice(0, 200); if (!needle) return [];
  const results = [];
  const snippet = text => {
    text = text.replace(/\s+/g, ' ').trim(); const pos = Math.max(0, text.toLowerCase().indexOf(needle));
    const start = Math.max(0, pos - 70), end = Math.min(text.length, pos + needle.length + 140);
    return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  };
  if (document.title.toLowerCase().includes(needle)) results.push({ id, title: document.title, sectionId: '', sectionTitle: 'Document title', trail: '', snippet: document.title });
  const intro = document.body && bodyText(document.body);
  if (intro && intro.toLowerCase().includes(needle)) results.push({ id, title: document.title, sectionId: '', sectionTitle: 'Introduction', trail: '', snippet: snippet(intro) });
  const walk = (items, parents = []) => items.forEach(section => {
    const text = [section.title, ...section.tags, bodyText(section.body)].join(' ');
    if (text.toLowerCase().includes(needle)) results.push({ id, title: document.title, sectionId: section.id, sectionTitle: section.title, trail: parents.join(' / '), snippet: snippet(text) });
    walk(section.children, [...parents, section.title]);
  });
  walk(document.sections); return results;
}
export async function searchStore(store, query) {
  const library = await store.list(), results = []; let count = 0;
  for (const file of library.documents) {
    try { const matches = searchDocument(file.id, (await store.read(file.id)).document, query); count += matches.length; results.push(...matches.slice(0, Math.max(0, 100 - results.length))); } catch { /* list reports unreadable files */ }
  }
  return { results, count, errors: library.errors };
}
