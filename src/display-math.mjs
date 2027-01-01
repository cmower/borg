import {Extension, InputRule, getChangedRanges, combineTransactionSteps} from '@tiptap/react';
import {Plugin, TextSelection} from '@tiptap/pm/state';
import {readDisplayMath} from '../lib/org-math.mjs';

const opener = /^\s*(?:\\\[|\$\$|\\begin\{equation\*?\})/;
const closer = /(?:\\\]|\$\$|\\end\{equation\*?\})$/;
const maxLatex = 20000, maxSource = maxLatex + 100; // Allow for delimiters and whitespace.

function plainText(node) {
  if (node.type.name !== 'paragraph' || node.content.size > maxSource) return '';
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i);
    if (child.marks.length || (!child.isText && child.type.name !== 'hardBreak')) return '';
  }
  return node.textBetween(0, node.content.size, '', '\n');
}

// Only inspect consecutive plain paragraphs up to this closing delimiter.
// Never replace content from a list, code block, table or marked-up example.
function displayAt(doc, index, pos, pasted) {
  const last = doc.child(index), paragraphs = [];
  const closing = plainText(last).trimEnd();
  if (!closer.test(closing)) return null;
  const end = pos + 1 + closing.length;
  if (pasted && (end <= pasted.from || end > pasted.to)) return null;
  const to = pos + last.nodeSize;
  let size = 0;
  for (let i = index; i >= 0; i--) {
    const node = doc.child(i), text = i === index ? closing : plainText(node);
    size += text.length + 1;
    if (!text.trim() || size > maxSource) return null;
    if (i !== index) pos -= node.nodeSize;
    paragraphs.push(text);
    if (opener.test(text) && !(i === index && text.trim() === '$$')) {
      const lines = paragraphs.reverse().join('\n').split(/\r\n?|\n/);
      const math = readDisplayMath(lines, 0);
      if (!math?.latex || math.end !== lines.length || math.latex.length > maxLatex) return null;
      return {from:pos, to, latex:math.latex, numbered:math.numbered};
    }
    if (i !== index && closer.test(text.trimEnd())) return null;
  }
  return null;
}

function convert(tr, {from, to, latex, numbered}) {
  const {equation, paragraph} = tr.doc.type.schema.nodes;
  const node = equation.create({latex, numbered, referenceId:crypto.randomUUID()});
  const caret = tr.selection.empty && tr.selection.from > from && tr.selection.from < to;
  const needsLine = caret && tr.doc.resolve(to).nodeAfter?.type !== paragraph;
  tr.replaceWith(from, to, needsLine ? [node, paragraph.create()] : node);
  if (caret) tr.setSelection(TextSelection.create(tr.doc, from + node.nodeSize + 1));
}

export const DisplayMathInput = Extension.create({
  name:'displayMathInput',
  priority:120,
  addInputRules() {
    return [new InputRule({find:closer, handler:({state, range}) => {
      const tr = state.tr, end = tr.doc.resolve(range.to);
      if (end.depth !== 1 || end.parentOffset !== end.parent.content.size) return null;
      const match = displayAt(tr.doc, end.index(0), end.before());
      if (!match) return null;
      convert(tr, match);
    }})];
  },
  addProseMirrorPlugins() {
    return [new Plugin({appendTransaction(transactions, oldState, state) {
      const paste = transactions[0];
      if (paste.getMeta('uiEvent') !== 'paste') return null;
      // Work on the editor's parsed slice, never raw clipboard HTML. Keep the
      // replacements in the paste's history event and leave the rest intact.
      const matches = [];
      const edit = transactions.length === 1 ? paste : combineTransactionSteps(oldState.doc, transactions);
      for (const {newRange} of getChangedRanges(edit)) {
        state.doc.nodesBetween(newRange.from, newRange.to, (node, pos, parent, index) => {
          const match = displayAt(state.doc, index, pos, newRange);
          if (match && match.from >= (matches.at(-1)?.to ?? 0)) matches.push(match);
          return false;
        });
      }
      if (!matches.length) return null;
      const tr = state.tr;
      for (const match of matches.reverse()) convert(tr, match);
      return tr;
    }})];
  },
});
