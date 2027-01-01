export const captionText = node => typeof node?.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
export function countFigures(node) {
  return (node.type === 'image' && captionText(node) ? 1 : 0) + (node.content || []).reduce((n, child) => n + countFigures(child), 0);
}
// Count captioned figures in document order, including folded sections.
export function figureOffsets(sections, introduction) {
  const offsets = {}; let count = introduction ? countFigures(introduction) : 0;
  const walk = items => { for (const section of items) { offsets[section.id] = count; count += countFigures(section.body); walk(section.children); } };
  walk(sections); return offsets;
}
