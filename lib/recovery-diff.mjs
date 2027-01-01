import {orgBody} from './org-body.mjs';

// Find replacement ranges against a single base, so choices always refer to
// positions in the saved file, even when a draft inserts or removes lines.
function edits(base, next, side) {
  const result = [];
  let i = 0, j = 0, end = base.length, stop = next.length;
  while (i < end && j < stop && base[i] === next[j]) { i++; j++; }
  while (end > i && stop > j && base[end - 1] === next[stop - 1]) { end--; stop--; }
  function change(a, b) {
    if (a === i && b === j) return;
    // Adjacent changed lines can be picked separately when they pair up.
    if (a - i === b - j && a - i <= 500) {
      for (let k = i; k < a; k++) {
        const from = j + k - i;
        if (base[k] !== next[from]) result.push({start:k, end:k + 1, from, to:from + 1, side});
      }
    } else result.push({start:i, end:a, from:j, to:b, side});
  }
  // Bound the longest-common-subsequence table. For very large ranges use
  // unique unchanged lines as anchors instead of allocating a quadratic table.
  if (end > i && stop > j && (end - i) * (stop - j) <= 1_000_000) {
    const width = stop - j + 1, start = i, offset = j;
    const lengths = new Uint32Array((end - i + 1) * width);
    const pos = (a, b) => (a - start) * width + b - offset;
    for (let a = end - 1; a >= i; a--) {
      for (let b = stop - 1; b >= j; b--) {
        const n = pos(a, b);
        lengths[n] = base[a] === next[b] ? 1 + lengths[n + width + 1] : Math.max(lengths[n + width], lengths[n + 1]);
      }
    }
    let a = i, b = j;
    while (a < end && b < stop) {
      if (base[a] === next[b]) { change(a, b); i = ++a; j = ++b; }
      else if (lengths[pos(a + 1, b)] >= lengths[pos(a, b + 1)]) a++;
      else b++;
    }
  } else if (i < end && j < stop) {
    const positions = new Map();
    for (let b = j; b < stop; b++) positions.set(next[b], positions.has(next[b]) ? -1 : b);
    for (let a = i; a < end; a++) {
      const b = positions.get(base[a]);
      if (b >= j) { change(a, b); i = a + 1; j = b + 1; }
    }
  }
  change(end, stop);
  return result;
}

function replace(base, start, end, patches) {
  const output = [];
  let at = start;
  for (const patch of patches) {
    for (; at < patch.start; at++) output.push(base[at]);
    for (const value of patch.value) output.push(value);
    at = patch.end;
  }
  for (; at < end; at++) output.push(base[at]);
  return output;
}

function sequence(changes, lists, label, display, key = value => value) {
  const [base] = lists, keys = lists.map(list => list.map(value => key(value)));
  const patches = keys.flatMap((list, side) => side ? edits(keys[0], list, side) : [])
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const groups = [];
  for (const patch of patches) {
    const last = groups.at(-1);
    // Overlapping changes must be chosen together. Insertions at the same
    // position also conflict, but an insertion next to an edit is independent.
    if (!last || (patch.start >= last.end && !(patch.start === last.start && patch.end === last.end))) {
      groups.push({start:patch.start, end:patch.end, patches:[]});
    }
    const group = groups.at(-1);
    group.end = Math.max(group.end, patch.end);
    group.patches.push({...patch, value:lists[patch.side].slice(patch.from, patch.to)});
  }
  const ranges = groups.map(({start, end, patches}) => {
    const values = lists.map((_, side) => replace(base, start, end, patches.filter(patch => patch.side === side)));
    const index = changes.length;
    changes.push({label:label(start, end), values:values.map(parts => parts.length ? display(parts) : null)});
    return {start, end, values, index};
  });
  return choices => replace(base, 0, base.length, ranges.map(range => ({...range, value:range.values[choices[range.index]]})));
}

function range(name, start, end) {
  if (start === end) return start ? 'After ' + name.toLowerCase() + ' ' + start : 'At the beginning';
  return end === start + 1 ? name + ' ' + end : name + 's ' + (start + 1) + '–' + end;
}

function properties(data) {
  return Object.entries(data).filter(([, value]) => value && (!Array.isArray(value) || value.length))
    .map(([name, value]) => {
      const label = name.replace(/([A-Z])/g, ' $1').toLowerCase();
      if (value === true) return label;
      if (Array.isArray(value) && value.every(item => typeof item === 'string')) return label + ' ' + value.join(', ');
      return label + ' ' + (typeof value === 'object' ? JSON.stringify(value) : value);
    }).join(' · ');
}

function blocks(content) {
  return orgBody({type:'doc', content}, {image:src => src, link:href => href});
}

function sectionMap(sections) {
  const map = new Map();
  function walk(items, depth) {
    for (const item of items) {
      map.set(item.id, {item, depth});
      walk(item.children, depth + 1);
    }
  }
  walk(sections, 1);
  return map;
}

const details = ({id, title, body, children, ...other}) => other;

function outline(map, common) {
  return [...map.values()].map(({item, depth}) => {
    const heading = '*'.repeat(depth) + ' ' + (common?.get(item.id)?.item.title ?? item.title);
    if (common?.has(item.id)) return heading;
    return [heading, properties(details(item)), blocks(item.body.content)].filter(Boolean).join('\n');
  }).join('\n\n');
}

export function previewSnapshot(snapshot) {
  if (typeof snapshot.source === 'string') return snapshot.source;
  const {title, body, sections} = snapshot.document;
  return [title, body && blocks(body.content), outline(sectionMap(sections))].filter(Boolean).join('\n\n');
}

function documentChanges(changes, documents) {
  // Select whole rich-text blocks, never splice together serialized editor JSON.
  // The outline is one choice to prevent duplicate or orphaned section IDs.
  function field(label, values, display = String, keys = values.map(value => JSON.stringify(value))) {
    if (keys.every(key => key === keys[0])) return () => values[0];
    const index = changes.length;
    changes.push({label, values:values.map(display)});
    return choices => values[choices[index]];
  }
  const title = field('Document title', documents.map(doc => doc.title));
  const introduction = sequence(changes, documents.map(doc => doc.body?.content || []),
    (start, end) => 'Introduction · ' + range('Block', start, end), blocks, JSON.stringify);
  const maps = documents.map(doc => sectionMap(doc.sections));
  const shared = new Map([...maps[0]].filter(([id]) => maps.every(map => map.has(id))));
  const structure = field('Outline and added or removed sections', maps, map => outline(map, shared),
    maps.map(map => JSON.stringify([...map].map(([id, {item, depth}]) => [id, depth, shared.has(id) ? null : item]))));
  const updates = new Map();
  for (const [id, {item}] of shared) {
    const sections = maps.map(map => map.get(id).item);
    const name = item.title || 'Untitled section';
    const heading = field(name + ' · Heading', sections.map(section => section.title));
    const meta = field(name + ' · Properties', sections.map(details), properties);
    const body = sequence(changes, sections.map(section => section.body.content || []),
      (start, end) => name + ' · ' + range('Block', start, end), blocks, JSON.stringify);
    updates.set(id, choices => ({
      id, title:heading(choices), ...meta(choices), body:{...item.body, content:body(choices)}
    }));
  }
  return choices => {
    function walk(items) {
      return items.map(item => ({...(updates.get(item.id)?.(choices) || item), children:walk(item.children)}));
    }
    const doc = documents[maps.indexOf(structure(choices))];
    const merged = {...documents[0], title:title(choices), sections:walk(doc.sections)};
    const content = introduction(choices);
    if (content.length) merged.body = {type:'doc', ...merged.body, content};
    else delete merged.body;
    return merged;
  };
}

// The first version is the current saved file. Each choice indexes the same
// ordered list of snapshots. The caller sends the saved revision with any write.
export function compareSnapshots(snapshots) {
  const changes = [], base = snapshots[0];
  if (snapshots.every(snapshot => typeof snapshot.source === 'string')) {
    const lines = sequence(changes, snapshots.map(snapshot => snapshot.source.split('\n')),
      (start, end) => range('Line', start, end), value => value.join('\n'));
    return {changes, merge:choices => ({...base, source:lines(choices).join('\n'), raw:true})};
  }
  const document = documentChanges(changes, snapshots.map(snapshot => snapshot.document));
  return {changes, merge:choices => ({...base, document:structuredClone(document(choices))})};
}

// Highlight just the changed span inside a line, keeping both sides readable.
export function highlight(value, other) {
  let start = 0, end = value.length, stop = other.length;
  while (start < end && start < stop && value[start] === other[start]) start++;
  while (start < end && start < stop && value[end - 1] === other[stop - 1]) { end--; stop--; }
  if (/[\uDC00-\uDFFF]/.test(value[start])) start--;
  if (/[\uDC00-\uDFFF]/.test(value[end])) end++;
  return [value.slice(0, start), value.slice(start, end), value.slice(end)];
}
