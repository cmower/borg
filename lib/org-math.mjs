import {inlineMathMatches} from './inline-math.mjs';

const displays = [
  ['\\[', '\\]', false],
  ['$$', '$$', false],
  ['\\begin{equation}', '\\end{equation}', true],
  ['\\begin{equation*}', '\\end{equation*}', false]
];

function escaped(text, at) {
  let first = at;
  while (first > 0 && text[first-1] === '\\') first--;
  return (at-first) % 2 === 1;
}

// Accept both the plain lines of an import and the source units of native
// editing. A display must occupy whole lines, never part of a paragraph.
export function readDisplayMath(lines, start) {
  const first = lines[start];
  if (first == null || first.kind) return null;
  const text = (first.text ?? first).trimStart();
  const pair = displays.find(([open]) => text.startsWith(open));
  if (!pair) return null;
  const [open, close, numbered] = pair, parts = [];
  for (let i=start; i<lines.length; i++) {
    const line = lines[i];
    if (line.kind) return null;
    const value = i === start ? text.slice(open.length) : line.text ?? line;
    const delimiters = /\$\$|\\(?:\[|\]|(?:begin|end)\{equation\*?\})/g;
    let match;
    while ((match = delimiters.exec(value))) {
      const at = match.index;
      if (escaped(value,at)) { delimiters.lastIndex = at + 1; continue; }
      if (match[0] !== close || value.slice(at+close.length).trim()) return null;
      parts.push(value.slice(0,at));
      return {end:i+1, latex:parts.join('\n').trim(), open, close, numbered};
    }
    parts.push(value);
  }
  return null;
}

// Reuse Borg's single-dollar rules. Org also accepts \(...\), including
// spaces just inside the delimiters. Earlier outer delimiters take priority.
function expressions(text) {
  const candidates = inlineMathMatches(text);
  let start = -1;
  for (const match of text.matchAll(/\\[()]|[\r\n]/g)) {
    const at = match.index;
    if (match[0].length === 1) { start = -1; continue; }
    if (escaped(text,at)) continue;
    if (match[0] === '\\(') start = at;
    else if (start >= 0) {
      const latex = text.slice(start+2,at);
      if (latex.length <= 20000) candidates.push({index:start,text:text.slice(start,at+2),data:{latex}});
      start = -1;
    }
  }
  return candidates.sort((a,b)=>a.index-b.index);
}

// Match inline math outside verbatim spans, code and links. Return the same
// offsets as inlineMathMatches so native editing can retain source spelling.
export function orgInlineMathMatches(text) {
  if (!text.includes('$') && !text.includes('\\(')) return [];
  const protectedText = /\[\[[^\]\r\n]+\](?:\[[^\]\r\n]*\])?\]|(?:^|[\s(])([~=])(?=\S)[^\r\n]+?\1(?=$|[\s).,;:!?])/g;
  const matches = [];
  let start = 0;
  function scan(end) {
    const part = text.slice(start,end);
    let cursor = 0;
    for (const match of expressions(part)) {
      if (match.index < cursor) continue;
      cursor = match.index + match.text.length;
      // Only a Borg-generated name immediately before math is consumed.
      const maxName = '<<borg-ref->>'.length + 100;
      const name = part.slice(Math.max(0,match.index-maxName),match.index).match(/<<borg-ref-([\w-]{1,100})>>$/);
      if (name) {
        match.index -= name[0].length;
        match.text = name[0] + match.text;
        match.data.referenceId = name[1];
      }
      match.index += start;
      matches.push(match);
    }
  }
  for (const token of text.matchAll(protectedText)) {
    scan(token.index);
    start = token.index + token[0].length;
  }
  scan(text.length);
  return matches;
}
