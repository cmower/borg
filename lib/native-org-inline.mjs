import {orgInline} from './org.mjs';
import {orgInlineMathMatches} from './org-math.mjs';
import {guardLocalVariables, orgBody} from './org-body.mjs';
import {visitBody} from './references.mjs';

export function unsupported(reason) {
  throw Object.assign(new Error(reason + ' Use Org source view to make this change.'), {status:400});
}

// Tiptap supplies default attributes, joins adjacent text and assigns reference
// IDs on the first keystroke. None of those changes is an edit to the Org text.
function comparable(node) {
  const attrs = {};
  for (const key of Object.keys(node.attrs || {}).sort()) {
    const value = node.attrs[key];
    if (value == null || key === 'referenceId' || key === 'textAlign' && value === 'left' ||
      key === 'pythonInterpreter' && !value || ['colspan','rowspan'].includes(key) && value === 1 ||
      key === 'partial' && !value || node.type === 'link' && key !== 'href') continue;
    attrs[key] = value;
  }
  const content = [];
  for (const child of node.content || []) {
    const next = comparable(child), previous = content.at(-1);
    if (next.type === 'text' && previous?.type === 'text' && JSON.stringify(previous.marks) === JSON.stringify(next.marks)) {
      previous.text += next.text;
    } else content.push(next);
  }
  return {type:node.type, text:node.text, attrs, marks:(node.marks || []).map(comparable), content};
}
export const key = node => JSON.stringify(comparable(node));
export const empty = () => ({type:'paragraph'});
export const paragraph = (text, links) => text ? {type:'paragraph', content:orgInline(text, links.read)} : empty();
export const sameBody = (a, b) => key(a) === key(b);

// During autosave the user may have typed just the first backslash of a
// command. A space keeps it from escaping the closing delimiter.
function inlineExpression(latex) {
  const gap = (latex.match(/\\+$/)?.[0].length || 0) % 2 ? ' ' : '';
  return '\\(' + latex + gap + '\\)';
}

export function render(node, links, cell = false, inlineMath) {
  visitBody(node, child => {
    if (child.type === 'inlineEquation') {
      const value = child.attrs.latex;
      const wrapped = inlineExpression(value);
      if (/[\r\n\u2028\u2029]/.test(value) || guardLocalVariables(value) !== value ||
          orgInlineMathMatches(wrapped)[0]?.text !== wrapped) {
        unsupported('Use a single line of LaTeX without delimiters for inline maths.');
      }
    }
    if (['image','heading'].includes(child.type) || child.attrs?.textAlign && child.attrs.textAlign !== 'left' ||
        child.marks?.some(mark => ['highlight','textStyle'].includes(mark.type))) {
      unsupported('This formatting cannot be saved as native Org.');
    }
    for (const mark of child.marks || []) {
      if (mark.type === 'link' && !links.write(mark.attrs?.href)) unsupported('This link needs an Org target in the same library.');
    }
  });
  // orgBody trims trailing whitespace for exported files. Keep it while
  // typing in an existing paragraph or in a checklist item.
  const options = {link:links.write, inlineMath:n=>{
    const name = links.hasBorgName(n.attrs.referenceId) ? '<<borg-ref-' + n.attrs.referenceId + '>>' : '';
    return inlineMath?.(n) ?? name + inlineExpression(n.attrs.latex);
  }};
  // A sentinel after a lone '*' or '#' masks the end of the line and
  // prevents orgBody from escaping an accidental heading or comment.
  const last = node.content?.at(-1);
  if (node.type !== 'paragraph' || (!cell && last?.type === 'text' && !/\s$/.test(last.text))) return orgBody(node, options);
  const content = [...(node.content || []), {type:'text', text:'\u0001'}];
  // Within a cell the structural prefix is already a pipe. Keep literals
  // such as "- 10" or "| value" from being escaped as a new Org line.
  if (cell) content.unshift({type:'text', text:'\u0001'});
  return orgBody({...node, content}, options).slice(cell ? 1 : 0, -1);
}

export function editParagraph(raw, old, next, links, cell = false) {
  let text = patchParagraph(raw,old,next,links,cell);
  // A new reference can point to an otherwise unchanged formula. Insert
  // its anchor directly into the original line, retaining $...$ or \(...\).
  const equations = next.content?.filter(node => node.type === 'inlineEquation') || [];
  if (!equations.some(node => links.hasBorgName(node.attrs.referenceId))) return text;
  const matches = orgInlineMathMatches(text);
  if (matches.length !== equations.length) unsupported('Check the inline equation delimiters.');
  for (let i=equations.length-1; i>=0; i--) {
    const id = equations[i].attrs.referenceId, {index,data} = matches[i];
    if (links.hasBorgName(id) && !data.referenceId) text = text.slice(0,index) + '<<borg-ref-' + id + '>>' + text.slice(index);
  }
  return text;
}

function patchParagraph(raw, old, next, links, cell) {
  if (sameBody(old, next)) return raw;
  // Preserve the spelling of unedited tokens on the same line, including
  // ./relative links, =verbatim= and timestamps without English day names.
  const before = comparable(old).content, after = comparable(next).content;
  const math = orgInlineMathMatches(raw);
  const mathAt = new Map(math.map(match => [match.index, match]));
  // A change immediately before or after $...$ can split or join text nodes.
  // Keep unchanged maths in its original spelling, including named targets.
  const renderMath = (match, node) => {
    if (!match) return;
    if (node.attrs.latex === match.data.latex) return match.text;
    const name = match.data.referenceId ? '<<borg-ref-' + match.data.referenceId + '>>' : '';
    const latex = node.attrs.latex;
    const dollar = '$' + latex + '$';
    if (match.text.slice(name.length).startsWith('$') && orgInlineMathMatches(dollar)[0]?.text === dollar) return name + dollar;
    return name + inlineExpression(latex);
  };
  if (before.length === after.length && (!next.attrs?.textAlign || next.attrs.textAlign === 'left')) {
    let cursor = 0, candidate = '';
    for (let i = 0; i < before.length; i++) {
      const a = before[i], b = after[i];
      const link = a.marks[0]?.type === 'link';
      const size = link ? raw.slice(cursor).match(/^\[\[[^\]]+\](?:\[[^\]]*\])?\]/)?.[0].length :
        a.type === 'inlineEquation' ? mathAt.get(cursor)?.text.length ?? 0 :
        a.type === 'timestamp' ? raw.indexOf(']', cursor) - cursor + 1 : (a.text?.length || 0) + (a.marks.length ? 2 : 0);
      const expression = mathAt.get(cursor);
      const token = raw.slice(cursor, cursor + size);
      cursor += size;
      if (sameBody(a, b)) candidate += token;
      else if (link && a.marks[0].attrs.href === b.marks[0]?.attrs.href && !/[\[\]\n\r]/.test(b.text)) {
        candidate += token.slice(0,token.indexOf(']') + 1) + '[' + b.text + ']]';
      } else candidate += render({type:'paragraph',content:[b]}, links, cell, node=>renderMath(expression,node));
    }
    if (cursor === raw.length && guardLocalVariables(candidate) === candidate && sameBody(paragraph(candidate, links), next) &&
        (cell || !/^\s*(?:\*+(?:\s|$)|#(?:\+|\s|$)|:[\w.-]+:)/.test(candidate))) return candidate;
  }
  let index = 0;
  if (render(old, links, cell, node=>renderMath(math[index++],node)) !== raw) unsupported('This line contains Org syntax that needs to be preserved.');
  const byId = new Map((old.content||[]).filter(n=>n.type==='inlineEquation').map((n,i)=>[n.attrs.referenceId,math[i]]));
  index = 0;
  const sameCount = math.length === after.filter(n=>n.type==='inlineEquation').length;
  return render(next, links, cell, node=>{
    const previous = byId.get(node.attrs.referenceId) || (sameCount ? math[index] : undefined);
    index++;
    return renderMath(previous,node);
  });
}
