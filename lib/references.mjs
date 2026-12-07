// Shared by the editor, link picker, search, and print renderer.
export const referenceKinds = { image: 'Figure', table: 'Table', equation: 'Equation' };
export function visitBody(node, fn, path = '0') {
  fn(node, path); (node.content || []).forEach((child, i) => visitBody(child, fn, path + '.' + i));
}
function stableId(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return 'legacy-' + (hash >>> 0).toString(36);
}
// Old documents gain deterministic anchors when read; the next save persists them.
export function ensureReferences(doc) {
  const used = new Set();
  const walk = items => items.forEach(section => {
    visitBody(section.body, (node, path) => {
      if (!referenceKinds[node.type]) return;
      node.attrs ||= {};
      if (!node.attrs.referenceId || used.has(node.attrs.referenceId)) {
        const base = stableId(section.id + ':' + path); let id = base, n = 1;
        while (used.has(id)) id = base + '-' + n++;
        node.attrs.referenceId = id;
      }
      used.add(node.attrs.referenceId);
    });
    walk(section.children);
  });
  walk(doc.sections); return doc;
}
export function referenceTargets(doc) {
  const result = [], counts = { image: 0, table: 0, equation: 0 };
  const walk = (items, parents = []) => items.forEach(section => {
    const trail = [...parents, section.title || 'Untitled section'];
    result.push({ kind: 'Section', sectionId: section.id, targetId: '', label: section.title || 'Untitled section', trail: trail.join(' / ') });
    visitBody(section.body, node => {
      const kind = referenceKinds[node.type]; if (!kind) return;
      const caption = (node.attrs?.caption || '').trim();
      const numbered = node.type !== 'image' || !!caption;
      const number = numbered ? ++counts[node.type] : null;
      result.push({ kind, sectionId: section.id, targetId: node.attrs?.referenceId || '', number,
        label: (number ? kind + ' ' + number : kind) + (caption ? ': ' + caption : node.type === 'equation' ? ': ' + (node.attrs?.latex || '').slice(0, 80) : ''), trail: trail.join(' / ') });
    });
    walk(section.children, trail);
  });
  walk(doc.sections); return result;
}
export function referenceMap(doc) { return Object.fromEntries(referenceTargets(doc).filter(t => t.targetId).map(t => [t.targetId, t])); }
export function bodyText(node) { return [node.text || '', node.attrs?.caption || '', node.attrs?.latex || '', ...(node.content || []).map(bodyText)].filter(Boolean).join(' '); }
