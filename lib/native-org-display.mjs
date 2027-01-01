import {guardLocalVariables} from './org-body.mjs';
import {orgInlineMathMatches, readDisplayMath} from './org-math.mjs';
import {affiliates, captions} from './native-org-affiliates.mjs';
import {paragraph, render, sameBody, unsupported} from './native-org-inline.mjs';

export function readDisplay(lines, first) {
  const math = readDisplayMath(lines, first);
  if (!math) return null;
  const {end, latex, numbered} = math, raw = lines.slice(first,end);
  const {at, before, caption, attrs, name} = affiliates(lines,first);
  if (latex.length > 20000) {
    const text = raw.map(line => line.text).join('\n');
    return {at, end, protectedBlock:true, node:{type:'codeBlock',attrs:{language:'plaintext'},content:[{type:'text',text}]}};
  }
  // Other affiliated declarations have no equivalent on an inline fragment.
  // Captions are already visible to the editor and independently block it.
  if (!attrs.caption && before.some(line => !/^[ \t]*#\+NAME:[ \t]*borg-ref-[\w-]{1,100}[ \t]*$/i.test(line.text))) {
    attrs.orgBlockOnly = true;
  }
  const node = {type:'equation', attrs:{...attrs, latex, numbered}};
  return {at, end, node, display:{...math, node, before, caption, name, raw}};
}

// An inline/display switch can split or rejoin a sentence. Retain the exact
// spelling of both sides, even if the visual editor would normalise Org links,
// other math delimiters or verbatim spans. Other edits use the ordinary patch.
export function switchDisplay(lines, old, next, links, eol) {
  if (old.some((b,i) => b.protectedBlock || i && b.at !== old[i-1].end)) return;
  const split = old.length === 1 && old[0].node.type === 'paragraph';
  if (!split && (next.length !== 1 || next[0].type !== 'paragraph')) return;
  const sentence = split ? old[0].node : next[0];
  const parts = split ? next : old.map(b => b.node);
  const at = parts.findIndex(node => node.type === 'equation');
  if (at < 0 || at > 1 || parts.length - at > 2 || parts.some((node,i) => i !== at && node.type !== 'paragraph')) return;
  const left = parts[at-1], right = parts[at+1];
  const ordinal = left?.content?.filter(n => n.type === 'inlineEquation').length || 0;
  const math = sentence.content?.filter(n => n.type === 'inlineEquation')[ordinal];
  if (!math) return;
  if (split) {
    const raw = lines[old[0].at], match = orgInlineMathMatches(raw.text)[ordinal];
    if (!match) return;
    const head = raw.text.slice(0,match.index), tail = raw.text.slice(match.index + match.text.length);
    if ((left ? !sameBody(paragraph(head,links),left) : !!head) ||
        (right ? !sameBody(paragraph(tail,links),right) : !!tail)) return;
    // A literal asterisk or comment marker next to the formula can acquire
    // structural meaning at a new line boundary. Use normal Org escaping.
    if (/^[ \t]*(?:\*+(?:\s|$)|#(?:\+|\s|$)|:[\w@#%.-]+:|\||-{5,}|(?:[-+]|\d+[.)])\s)/m.test(head + '\n' + tail)) return;
    const output = patchDisplay(null,parts[at],links,eol);
    if (left) output.unshift({text:head,eol});
    if (right) output.push({text:tail,eol:raw.eol});
    return output;
  }
  const {attrs} = parts[at];
  if (attrs.caption || attrs.orgBlockOnly || attrs.referenceId !== math.attrs.referenceId && links.hasBorgName(attrs.referenceId)) return;
  const formula = render({type:'paragraph',content:[math]},links);
  const text = (left ? lines[old[0].at].text : '') + formula + (right ? lines[old.at(-1).at].text : '');
  if (sameBody(paragraph(text,links),sentence)) return [{text,eol:lines[old.at(-1).end-1].eol}];
}

// Keep the existing notation, indentation, whitespace around the expression
// and line endings. A format toggle replaces just the outer delimiters.
function expression(display, latex, numbered, eol) {
  const sameStyle = display?.numbered === numbered;
  const open = sameStyle ? display.open : numbered ? '\\begin{equation}' : '\\[';
  const close = sameStyle ? display.close : numbered ? '\\end{equation}' : '\\]';
  if (!display) return open + eol + latex.replaceAll('\n',eol) + eol + close;
  const raw = display.raw.map((line,i) => (i ? display.raw[i-1].eol : '') + line.text).join('');
  const start = raw.indexOf(display.open), finish = raw.lastIndexOf(display.close);
  const inside = raw.slice(start + display.open.length, finish);
  const leading = inside.trim() ? inside.length - inside.trimStart().length : inside.match(/^[ \t]*(?:\r\n?|\n)?/)[0].length;
  const old = inside.trim();
  const endings = old.match(/\r\n?|\n/g) || [];
  let i = 0;
  const value = latex.replaceAll('\n', () => endings[i++] || eol);
  // A backslash typed immediately before a compact closing delimiter can
  // escape it between keystrokes. Leave a space until the command is finished.
  const tail = inside.slice(leading + old.length);
  const gap = !tail && (value.match(/\\+$/)?.[0].length || 0) % 2 ? ' ' : '';
  return raw.slice(0,start) + open + inside.slice(0,leading) + value +
    tail + gap + close + raw.slice(finish + display.close.length);
}

export function patchDisplay(display, next, links, eol) {
  if (next?.type !== 'equation') {
    if (display.before.some(line => line !== display.caption && !/^[ \t]*#\+NAME:[ \t]*borg-ref-[\w-]{1,100}[ \t]*$/i.test(line.text))) {
      unsupported('This equation has associated declarations. Remove them together in Org source.');
    }
    return [];
  }
  const {referenceId, caption = ''} = next.attrs;
  const numbered = next.attrs.numbered !== false;
  const before = [...captions(display, caption, eol, 'equation')];
  if (display?.name && links.required.has(referenceId)) unsupported('This equation name cannot be used in a local Org link.');
  if (!display?.name && (numbered && !display?.numbered || links.hasBorgName(referenceId))) {
    if (!/^[\w-]{1,100}$/.test(referenceId || '') || before.some(line => /^\s*#\+NAME:/i.test(line.text))) {
      unsupported('This equation needs a unique Org name.');
    }
    before.unshift({text:'#+NAME: borg-ref-' + referenceId, eol});
  }
  const latex = next.attrs.latex.replace(/\r\n?/g,'\n').trim();
  if (display?.latex === latex && display.numbered === numbered) return before.concat(display.raw);
  // A formula must remain one display. Never let a pasted line turn into a
  // heading, file directive, drawer, local variable or second block on save.
  if (guardLocalVariables(latex) !== latex || /[\0\u2028\u2029]|^(?:\*+(?:[ \t]|$)|[ \t]*(?:#(?:\+|[ \t]|$)|:[\w@#%.-]+:[ \t]*$))/m.test(latex)) {
    unsupported('This equation contains Org markup.');
  }
  const text = expression(display, latex, numbered, eol);
  const lines = text.split(/\r\n?|\n/), check = readDisplayMath(lines,0);
  if (check?.end !== lines.length || check.latex !== latex || check.numbered !== numbered) {
    unsupported('Check the delimiters in this equation.');
  }
  return [...before, {text, eol:display?.raw.at(-1).eol ?? eol}];
}
