import {timestampLabel} from './note-tools.mjs';
// Shared by the editor, link picker, search, and print renderer.
export const referenceKinds = { image: 'Figure', table: 'Table', equation: 'Equation', inlineEquation: 'Equation', dateHeading:'Date' };
export function visitBody(node, fn, path = '0') {
  fn(node, path); (node.content || []).forEach((child, i) => visitBody(child, fn, path + '.' + i));
}
// The introduction belongs to the document. Only real headings have section IDs.
export function visitDocumentBodies(doc, fn) {
  if (doc.body) fn(doc.body, '');
  const walk = items => items.forEach(section => {
    fn(section.body, section.id);
    walk(section.children);
  });
  walk(doc.sections);
}
function stableId(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return 'legacy-' + (hash >>> 0).toString(36);
}
// Old documents gain deterministic anchors when read; the next save persists them.
export function ensureReferences(doc) {
  const used = new Set();
  visitDocumentBodies(doc, (body, sectionId) => {
    visitBody(body, (node, path) => {
      if (!referenceKinds[node.type]) return;
      node.attrs ||= {};
      if (!node.attrs.referenceId || used.has(node.attrs.referenceId)) {
        const base = stableId(sectionId + ':' + path); let id = base, n = 1;
        while (used.has(id)) id = base + '-' + n++;
        node.attrs.referenceId = id;
      }
      used.add(node.attrs.referenceId);
    });
  });
  return doc;
}
export function referenceTargets(doc) {
  const result = [], counts = { image: 0, table: 0, equation: 0 };
  const collect = (body, sectionId, trail) => {
    visitBody(body, node => {
      const kind = referenceKinds[node.type]; if (!kind) return;
      const caption = (node.attrs?.caption || '').trim();
      const numbered = node.type === 'table' || node.type === 'equation' && node.attrs?.numbered !== false || node.type === 'image' && !!caption;
      const number = numbered ? ++counts[node.type] : null;
      result.push({ kind, sectionId, targetId: node.attrs?.referenceId || '', number,
        label: node.type==='dateHeading'?timestampLabel(node.attrs.value):(number ? kind + ' ' + number : node.type === 'inlineEquation' ? 'Inline equation' : kind) + (['equation','inlineEquation'].includes(node.type) ? ': ' + (node.attrs?.latex || '').slice(0, 80) : caption ? ': ' + caption : ''), trail: trail.join(' / ') });
    });
  };
  if (doc.body) collect(doc.body, '', []);
  const walk = (items, parents = []) => items.forEach(section => {
    const trail = [...parents, section.title || 'Untitled section'];
    result.push({ kind: 'Section', sectionId: section.id, targetId: '', label: section.title || 'Untitled section', trail: trail.join(' / ') });
    collect(section.body, section.id, trail);
    walk(section.children, trail);
  });
  walk(doc.sections); return result;
}
export function referenceMap(doc) { return Object.fromEntries(referenceTargets(doc).filter(t => t.targetId).map(t => [t.targetId, t])); }
export function referenceOutline(doc) {
  const targets=referenceTargets(doc),sections=new Map(),blocks=new Map();
  for(const target of targets){if(target.kind==='Section')sections.set(target.sectionId,target);else{if(!blocks.has(target.sectionId))blocks.set(target.sectionId,[]);blocks.get(target.sectionId).push({...target,children:[]});}}
  const walk=items=>items.map(section=>({...sections.get(section.id),children:[...(blocks.get(section.id)||[]),...walk(section.children)]}));
  return [...(blocks.get('') || []), ...walk(doc.sections)];
}
export function filterReferenceOutline(items,query) {
  const term=query.trim().toLowerCase();if(!term)return items;
  return items.flatMap(item=>{if((item.label+' '+item.trail).toLowerCase().includes(term))return [item];const children=filterReferenceOutline(item.children||[],term);return children.length?[{...item,children}]:[];});
}
export function bodyText(node) { return [node.text || '', node.attrs?.caption || '', node.attrs?.latex || '', node.attrs?.value || '', ...(node.content || []).map(bodyText)].filter(Boolean).join(' '); }
