import {affiliates, captions} from './native-org-affiliates.mjs';
import {editParagraph, key, paragraph, render, sameBody, unsupported} from './native-org-inline.mjs';

const formula = /^[ \t]*#\+TBLFM:/i;
const escapedPipe = /\\(?:\||vert(?:\{\}|(?![a-zA-Z])))/g;
const horizontalRule = /^[ \t]*\|(?:-|[ \t]+--)[-+| \t]*$/;

function readCell(raw, links) {
  const [,left,source,right] = raw.match(/^([ \t]*)(.*?)([ \t]*)$/s);
  const escapes = [];
  const value = source.replace(escapedPipe, token => { escapes.push(token); return '|'; });
  return {raw, left, right, value, escapes, node:paragraph(value,links)};
}

function readRow(line, links) {
  const prefix = line.text.match(/^[ \t]*\|/)[0], cells = [];
  let cursor = prefix.length, slash = false;
  for (let i = cursor; i < line.text.length; i++) {
    const char = line.text[i];
    if (char === '|' && !slash) {
      cells.push(readCell(line.text.slice(cursor,i), links));
      cursor = i + 1;
    }
    slash = char === '\\' && !slash;
  }
  const rest = line.text.slice(cursor);
  const closed = cells.length && !rest.trim();
  if (!closed) cells.push(readCell(rest,links));
  return {line, prefix, cells, suffix:closed ? '|' + rest : ''};
}

export function readTable(lines, first, links) {
  const {at, before, caption, attrs} = affiliates(lines, first);
  let end = first, width = 0;
  const rows = [], rules = [];
  while (end < lines.length && /^[ \t]*\|/.test(lines[end].text)) {
    const line = lines[end++];
    // A row made entirely of empty cells is data, not a horizontal rule.
    if (horizontalRule.test(line.text)) {
      rules.push({line, at:rows.length});
    } else {
      const row = readRow(line, links);
      rows.push(row);
      width = Math.max(width, row.cells.length);
    }
  }
  const after = [];
  while (end < lines.length && formula.test(lines[end].text)) after.push(lines[end++]);
  if (!rows.length || width > 100 || rows.length > 500) {
    return {at, end, node:paragraph(lines.slice(first,end).map(l => l.text).join('\n'), links), protectedBlock:true};
  }
  const header = rules.find(rule => rule.at > 0 && (rule.at < rows.length || rule.at === 1))?.at || 0;
  const node = {type:'table', attrs, content:rows.map((row,r) => ({
    type:'tableRow', content:Array.from({length:width},(_,c) => ({
      type:r < header ? 'tableHeader' : 'tableCell',
      content:[row.cells[c]?.node || {type:'paragraph'}]
    }))
  }))};
  return {at, end, node, table:{node, rows, width, rules, before, after, caption}};
}

// Match rows and columns independently using the existing cell values. Empty
// inserted cells do not disturb matching on the other axis. Only the excess
// rows/columns become insertions or deletions. Ordinary typing is positional.
function align(before, after) {
  if (before.length === after.length) return after.map((_,i) => i);
  const adding = before.length < after.length;
  const [short,long] = adding ? [before,after] : [after,before];
  const result = Array(after.length).fill(-1);
  const scores = Array.from({length:short.length + 1}, () => new Uint16Array(long.length + 1));
  const score = (i,j) => short[i] === long[j] ? 3 : long[j] ? 1 : 0;
  for (let i = short.length - 1; i >= 0; i--) {
    for (let j = long.length - short.length + i; j >= i; j--) {
      scores[i][j] = Math.max(scores[i][j+1], scores[i+1][j+1] + score(i,j));
    }
  }
  for (let i = 0, j = 0; i < short.length; j++) {
    if (scores[i][j] === scores[i+1][j+1] + score(i,j)) {
      if (adding) result[j] = i;
      else result[i] = j;
      i++;
    }
  }
  return result;
}

function axes(node) {
  const cells = node.content.map(row => row.content.map(cell => {
    const para = cell.content[0];
    return para.content?.length ? key(para) : '';
  }));
  const signature = values => values.filter(Boolean).join('\n');
  return {rows:cells.map(signature), cols:cells[0].map((_,i) => signature(cells.map(row => row[i])))};
}

function writeCell(cell, next, links) {
  const attrs = next.attrs || {}, para = next.content[0];
  if (attrs.backgroundColor || attrs.colspan > 1 || attrs.rowspan > 1 || attrs.colwidth || attrs.align) {
    unsupported('Org tables cannot store cell shading, resizing or merged cells.');
  }
  if (next.content.length !== 1 || para.type !== 'paragraph' || para.content?.some(n => n.type === 'hardBreak')) {
    unsupported('Keep each Org cell on one line. Use Tab to move to another cell.');
  }
  if (cell && !links.needsName(para) && sameBody(cell.node, para)) return cell.raw;
  const value = cell ? editParagraph(cell.value, cell.node, para, links, true) : render(para, links, true);
  if (/[\r\n]/.test(value)) unsupported('Keep each Org cell on one line.');
  let i = 0;
  const text = value.replaceAll('|', (_,pos) => {
    const token = cell?.escapes[i++];
    if (token === '\\vert' && /[a-z]/i.test(value[pos+1] || '')) return '\\vert{}';
    return token || '\\vert{}';
  });
  if (!cell) return ' ' + text + ' ';
  if (!cell.value && cell.raw) return ' ' + text + ' '.repeat(Math.max(1, cell.raw.length - 1 - text.length));
  return cell.left + text + cell.right;
}

function writeRule(line, cols, width) {
  if (cols.length === width) return line;
  const [,prefix,value,suffix] = line.text.match(/^([ \t]*\|)(.*?)(\|?[ \t]*)$/);
  const join = value.includes('+') ? '+' : '|', parts = value.split(join);
  // A single rule spanning several columns need not be split up.
  if (parts.length !== width || parts.some(part => !/^[ \t]*-+[ \t]*$/.test(part))) return line;
  return {...line, text:prefix + cols.map(c => parts[c] ?? '---').join(join) + suffix};
}

export function patchTable(table, next, links, eol) {
  if (next?.type !== 'table') {
    if (table.after.length || table.before.some(line => line !== table.caption)) {
      unsupported('This table has associated formulas or declarations. Remove them together in Org source.');
    }
    return [];
  }
  const count = next.content.length, width = next.content[0].content.length;
  if (next.content.some(row => row.content.length !== width)) unsupported('Keep the same number of cells in every row.');
  const oldRows = table?.rows || [], oldWidth = table?.width || 0;
  const resized = table && (count !== oldRows.length || width !== oldWidth);
  const oldKeys = resized && axes(table.node), keys = resized && axes(next);
  const rows = resized ? align(oldKeys.rows, keys.rows) : next.content.map((_,i) => table ? i : -1);
  const cols = resized ? align(oldKeys.cols, keys.cols) : next.content[0].content.map((_,i) => table ? i : -1);
  const output = [...captions(table, next.attrs?.caption ?? table?.node.attrs.caption ?? '', eol, 'table')];
  const rules = Array.from({length:count+1}, () => []);
  for (const rule of table?.rules || []) {
    let boundary = rows.findLastIndex(i => i >= 0 && i < rule.at) + 1;
    if (rule.at === oldRows.length && rule.at !== 1) boundary = count;
    rules[boundary].push(writeRule(rule.line, cols, oldWidth));
  }
  if (!table && next.content[0].content.every(c => c.type === 'tableHeader')) {
    rules[1].push({text:'|' + Array(width).fill('---').join('+') + '|', eol});
  }
  for (let r = 0; r < count; r++) {
    output.push(...rules[r]);
    const old = oldRows[rows[r]], cells = next.content[r].content;
    const parts = cells.map((cell,c) => writeCell(old?.cells[cols[c]],cell,links));
    if (old && width === oldWidth) {
      // The visual editor pads short rows. Do not materialize that padding.
      while (parts.length > old.cells.length && !parts.at(-1).trim()) parts.pop();
    }
    if (old && parts.length === old.cells.length && parts.every((value,i) => value === old.cells[i].raw)) {
      output.push(old.line);
      continue;
    }
    const prefix = old?.prefix ?? oldRows[0]?.prefix ?? '|';
    let suffix = old?.suffix ?? '|';
    if (!suffix && !parts.at(-1).trim()) suffix = '|';
    for (let c = 0; c < parts.length; c++) {
      // A trailing backslash in a compact cell must not escape the next
      // delimiter. A space separates the literal text from the closing pipe.
      if ((c < parts.length - 1 || suffix) && parts[c].match(/\\+$/)?.[0].length % 2) parts[c] += ' ';
    }
    const text = prefix + parts.join('|') + suffix;
    if (horizontalRule.test(text) || readRow({text},links).cells.length !== parts.length) {
      unsupported('This edit would be read as an Org separator or change the column count.');
    }
    output.push({text, eol:old?.line.eol ?? eol});
  }
  return output.concat(rules[count],table?.after || []);
}
