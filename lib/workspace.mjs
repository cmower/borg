export function arrangeDocuments(documents, workspace = {}) {
  const rank = new Map((workspace.order || []).map((id, i) => [id, i]));
  const pinned = new Set(workspace.pinned || []);
  return documents.map(file => ({...file, pinned: pinned.has(file.id)})).sort((a,b) =>
    Number(b.pinned)-Number(a.pinned) || (rank.get(a.id) ?? Infinity)-(rank.get(b.id) ?? Infinity) || a.title.localeCompare(b.title));
}

export function reorderDocuments(documents, moving, target, after = false) {
  const ids = documents.map(d => d.id);
  if (moving === target || !ids.includes(moving) || !ids.includes(target)) return ids;
  const next = ids.filter(id => id !== moving);
  next.splice(next.indexOf(target)+(after?1:0),0,moving);
  return next;
}

export const cleanTags = tags => [...new Set(tags.map(t => t.trim()).filter(Boolean))];
export function tagColour(tag) {
  let hash=0; for(const char of tag)hash=(hash*31+char.codePointAt(0))>>>0;
  return hash % 6;
}
export function matchesTags(task, selected) { return !selected.length || selected.some(tag => task.tags.includes(tag)); }
