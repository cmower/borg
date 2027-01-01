import {empty, paragraph, render, editParagraph, key, sameBody, unsupported} from './native-org-inline.mjs';
import {readTable, patchTable} from './native-org-table.mjs';
import {readDisplay, patchDisplay, switchDisplay} from './native-org-display.mjs';

const bullet = /^([ \t]*)([-+]|\d+[.)]|\*)([ \t]+)(?:\[([ xX-])\]([ \t]+|$))?(.*)$/;

function readList(lines, start, links) {
  let index = start;
  function read(depth) {
    const first = lines[index].text.match(bullet);
    const type = m => m[4] ? 'taskList' : /^\d/.test(m[2]) ? 'orderedList' : 'bulletList';
    const list = {type:type(first), content:[]};
    if (list.type === 'orderedList') list.attrs = {start:parseInt(first[2])};
    while (index < lines.length) {
      const m = lines[index].text.match(bullet);
      if (!m || m[1].length < first[1].length) break;
      if (m[1].length > first[1].length) {
        if (depth >= 12) break;
        list.content.at(-1).content.push(read(depth + 1));
      } else {
        if (type(m) !== list.type) break;
        const item = {type:m[4] ? 'taskItem' : 'listItem', content:[paragraph(m[6], links)]};
        if (m[4]) item.attrs = {checked:/x/i.test(m[4]), partial:m[4] === '-'};
        list.content.push(item);
        index++;
      }
    }
    return list;
  }
  const node = read(0);
  return {node, end:index};
}

// Every visible block knows its exact source lines. Metadata between blocks
// stays in the lines array and never passes through a rich text serializer.
export function readBody(lines, links) {
  const blocks = [];
  for (let at = 0; at < lines.length;) {
    const {text, kind} = lines[at];
    if (!text.trim() || kind === 'drawer' || kind === 'directive' || kind === 'comment') { at++; continue; }
    const math = readDisplay(lines,at);
    if (math) {
      blocks.push(math);
      at = math.end;
      continue;
    }
    let node, end = at + 1, protectedBlock = false;
    if (kind === 'block') {
      // No Babel evaluation or file access. Display literal block contents.
      const value = text.replace(/\r\n?/g, '\n');
      node = {type:'codeBlock', attrs:{language:'plaintext'}, content:[{type:'text', text:value}]};
      protectedBlock = true;
    } else if (/^\s*\|/.test(text)) {
      const block = readTable(lines, at, links);
      blocks.push(block);
      at = block.end;
      continue;
    } else if (bullet.test(text)) {
      ({node, end} = readList(lines, at, links));
    } else if (/^\s*-{5,}\s*$/.test(text)) node = {type:'horizontalRule'};
    else node = paragraph(text, links);
    blocks.push({at, end, node, protectedBlock});
    at = end;
  }
  return {blocks, body:{type:'doc', content:blocks.length ? blocks.map(block => block.node) : [empty()]}};
}

// Patch a checklist marker in place, including in a nested or numbered list.
// Keep original bullets, indentation, lower-case [x] and list item spacing.
function editList(raw, old, next, links, eol) {
  // For a straight insertion/removal, retain every existing line and inherit
  // the neighbouring bullet style. Numbering or reparenting is less clear.
  const flat = item => item.content.length === 1 && item.content[0].type === 'paragraph';
  if (old.content.length !== next.content.length && old.content.every(flat) && next.content.every(flat) &&
      raw.every(line => !/^\s*\d/.test(line.text))) {
    let start = 0, a = old.content.length, b = next.content.length;
    while (start < a && start < b && sameBody(old.content[start],next.content[start])) start++;
    while (start < a && start < b && sameBody(old.content[a-1],next.content[b-1])) { a--; b--; }
    if (start === b) return raw.slice(0,start).concat(raw.slice(a));
    if (start === a) {
      const [,indent,mark,gap,,space] = (raw[start] || raw.at(-1)).text.match(bullet);
      const inserted = next.content.slice(start,b).map(item => {
        const check = item.type === 'taskItem' ? '[' + (item.attrs.checked ? 'X' : item.attrs.partial ? '-' : ' ') + ']' + (space || ' ') : '';
        return {text:indent + mark + gap + check + render(item.content[0], links), eol};
      });
      return raw.slice(0,start).concat(inserted,raw.slice(a));
    }
  }
  let i = 0;
  const output = [];
  function visit(a, b) {
    if (a.type !== b.type || a.content?.length !== b.content?.length ||
        a.attrs?.start !== b.attrs?.start) unsupported('Changing this list structure needs Org syntax.');
    for (let j = 0; j < a.content.length; j++) {
      const item = a.content[j], changed = b.content[j], line = raw[i++];
      const m = line.text.match(bullet);
      if (item.type !== changed.type || item.content.length !== changed.content?.length ||
          changed.content[0].type !== 'paragraph') unsupported('Changing this list structure needs Org syntax.');
      let prefix = m[1] + m[2] + m[3];
      if (m[4]) {
        const marker = changed.attrs.checked ? (item.attrs.checked ? m[4] : 'X') : changed.attrs.partial ? '-' : ' ';
        prefix += '[' + marker + ']' + (m[5] || (changed.content[0].content?.length ? ' ' : ''));
      }
      const text = editParagraph(m[6], item.content[0], changed.content[0], links);
      output.push({...line, text:prefix + text});
      for (let k = 1; k < item.content.length; k++) visit(item.content[k], changed.content[k]);
    }
  }
  visit(old, next);
  return output;
}

export function patchBody(lines, {blocks}, next, links, eol, saved) {
  let nodes = next.content || [];
  // Tiptap inserts an empty paragraph so the cursor can leave the last list,
  // table or code block. It also remains when the final display is switched
  // back to inline. Serializing it adds a blank line on every autosave.
  const last = nodes.at(-2);
  if (last && (last.type !== 'paragraph' || last.content?.at(-1)?.type === 'inlineEquation') && sameBody(nodes.at(-1), empty())) {
    nodes = nodes.slice(0,-1);
  }
  if (!blocks.length && nodes.length === 1 && sameBody(nodes[0], empty())) return lines;
  // A display can move in the same edit that changes its expression. Match
  // its declarations by the IDs in the editor's previous saved projection.
  const displays = new Map(), retained = new Set();
  const previous = saved?.content?.filter(node => node.type === 'equation') || [];
  const oldKeys = blocks.map(b => {
    if (!b.display) return key(b.node);
    const id = previous[displays.size]?.attrs.referenceId || b.node.attrs.referenceId;
    if (links.inlineIds.has(id) && (b.node.attrs.orgBlockOnly || b.node.attrs.caption)) {
      unsupported('This equation has associated declarations. Keep it in display mode.');
    }
    displays.set(id,b.display);
    return key(b.node) + id;
  });
  const newKeys = nodes.map(node => {
    if (node.type !== 'equation') return links.needsName(node) ? 'add-name' : key(node);
    const id = node.attrs.referenceId;
    retained.add(displays.get(id));
    return links.required.has(id) ? 'add-name:' + id : key(node) + id;
  });
  let start = 0, a = blocks.length, b = nodes.length;
  while (start < a && oldKeys[start] === newKeys[start]) start++;
  while (start < a && start < b && oldKeys[a-1] === newKeys[b-1]) { a--; b--; }
  if (start === a && start === b) return lines;
  if (a > start && b > start && a - start <= 3 && b - start <= 3) {
    const switched = switchDisplay(lines,blocks.slice(start,a),nodes.slice(start,b),links,eol);
    if (switched) return lines.slice(0,blocks[start].at).concat(switched,lines.slice(blocks[a-1].end));
  }
  const output = [];
  let cursor = 0, i = start, j = start;
  let oldTables = blocks.slice(start,a).filter(block => block.table).length;
  let newTables = nodes.slice(start,b).filter(node => node.type === 'table').length;
  while (i < a || j < b) {
    let block = i < a && blocks[i], node = j < b && nodes[j];
    // An insertion or deletion can coincide with an edit farther down.
    // Keep unchanged blocks on the same side of any interleaved metadata.
    const extra = (b - j) - (a - i);
    if (block && extra > 0 && oldKeys[i] === newKeys[j + extra]) block = null;
    else if (node && extra < 0 && newKeys[j] === oldKeys[i - extra]) node = null;
    // Text may be inserted/deleted before an edited table within the same
    // autosave. Match that table to its own lines and attached declarations.
    else if (block?.table && node?.type !== 'table' && oldTables <= newTables) block = null;
    else if (node?.type === 'table' && !block?.table && newTables <= oldTables) node = null;
    const unchanged = block && node && oldKeys[i] === newKeys[j];
    const at = blocks[i]?.at ?? blocks.at(-1)?.end ?? lines.length;
    if (block?.table) oldTables--;
    if (node?.type === 'table') newTables--;
    if (block) i++;
    if (node) j++;
    if (lines[at-1]?.unclosed) unsupported('Close the unfinished Org block or drawer before adding notes.');
    output.push(...lines.slice(cursor, at));
    cursor = block ? block.end : at;
    if (unchanged) {
      output.push(...lines.slice(at, cursor));
      continue;
    }
    if (block?.protectedBlock) unsupported('This literal block, oversized equation or oversized table needs Org syntax.');
    if (block?.display && !retained.has(block.display)) patchDisplay(block.display,null,links,eol);
    if (block?.table || node?.type === 'table') {
      const table = patchTable(block?.table, node, links, eol);
      if (node?.type === 'table') {
        // Org treats adjacent pipe rows as a single table.
        const row = line => line && /^[ \t]*\|/.test(line.text);
        if (row(output.at(-1)) && row(table[0])) output.push({text:'',eol});
        output.push(...table);
        if (row(table.at(-1)) && row(lines[cursor])) output.push({text:'',eol});
        continue;
      }
    }
    if (!node) continue;
    if (node.type === 'equation') {
      output.push(...patchDisplay(displays.get(node.attrs.referenceId),node,links,eol));
      continue;
    }
    const raw = lines.slice(at, cursor);
    if (block && /List$/.test(block.node.type) && block.node.type === node.type) {
      output.push(...editList(raw, block.node, node, links, eol));
      continue;
    }
    let text;
    if (block && node.type === 'paragraph' && block.node.type === 'paragraph') {
      text = editParagraph(raw[0].text, block.node, node, links);
    } else {
      text = render(node, links);
    }
    output.push({text:text.replace(/\n/g, eol), eol:raw.at(-1)?.eol ?? eol});
  }
  return output.concat(lines.slice(cursor));
}
