import {Fragment} from '@tiptap/pm/model';
import {closeHistory} from '@tiptap/pm/history';
import {NodeSelection} from '@tiptap/pm/state';

// Check the actual equation's position, which may differ from the text selection
// when its editor is opened by clicking a rendered formula.
export function equationTypeRestriction(state, pos, nativeOrg) {
  if (!Number.isInteger(pos) || pos < 0 || pos >= state.doc.content.size) return 'Reopen the equation to change its type.';
  const $pos = state.doc.resolve(pos), node = $pos.nodeAfter;
  if (!node?.attrs.latex?.trim()) return 'Enter an expression before switching.';
  if (node.type.name === 'equation') {
    if (node.attrs.caption || node.attrs.orgBlockOnly) return 'Keep this equation in display mode to preserve its caption or Org declarations.';
    if (/[\r\n\u2028\u2029]/.test(node.attrs.latex)) return 'Use one line of LaTeX to switch to inline.';
  } else if (node.type.name === 'inlineEquation') {
    if (node.marks.some(mark => mark.type.name === 'link')) return 'Remove the link around this equation to use display mode.';
    if ($pos.parent.type.name !== 'paragraph' || (nativeOrg && $pos.depth !== 1)) {
      return 'Move this equation to a regular paragraph to use display mode.';
    }
    const parent = $pos.node(-1), index = $pos.index(-1);
    // Some containers (e.g. a list item) must start with a paragraph.
    const insertion = $pos.parentOffset ? index + 1 : index;
    if (!parent.canReplaceWith(insertion, index + 1, state.schema.nodes.equation)) {
      return 'Display equations are unavailable at this position.';
    }
  } else return 'Reopen the equation to change its type.';
  return '';
}

// One history step per switch. Keep split boundaries only while the editor is
// open, so switching back can restore a sentence without ever joining unrelated
// paragraphs. Never store editing state in a user's files.
export function switchEquationType(state, pos, nativeOrg, previous = {}) {
  if (equationTypeRestriction(state, pos, nativeOrg)) return null;
  const $pos = state.doc.resolve(pos), node = $pos.nodeAfter;
  const {latex, referenceId} = node.attrs;
  const {equation, inlineEquation, paragraph} = state.schema.nodes;
  const tr = closeHistory(state.tr);
  let replacement, continuation, target;
  if (node.type === inlineEquation) {
    const {parent, parentOffset} = $pos;
    const left = parentOffset ? parent.copy(parent.content.cut(0, parentOffset)) : null;
    const end = parentOffset + node.nodeSize;
    const right = end < parent.content.size ? parent.copy(parent.content.cut(end)) : null;
    replacement = equation.create({latex, referenceId, numbered:previous.numbered ?? false});
    tr.replaceWith($pos.before(), $pos.after(), [left, replacement, right].filter(Boolean));
    target = $pos.before() + (left?.nodeSize || 0);
    continuation = {left, right, attrs:parent.attrs, marks:node.marks};
  } else {
    const end = pos + node.nodeSize;
    const left = previous.left && $pos.nodeBefore === previous.left ? previous.left : null;
    const right = previous.right && state.doc.resolve(end).nodeAfter === previous.right ? previous.right : null;
    replacement = inlineEquation.create({latex, referenceId}, null, previous.marks);
    const content = (left?.content || Fragment.empty).append(Fragment.from(replacement)).append(right?.content || Fragment.empty);
    const from = pos - (left?.nodeSize || 0);
    tr.replaceWith(from, end + (right?.nodeSize || 0), paragraph.create(previous.attrs, content));
    target = from + 1 + (left?.content.size || 0);
    continuation = {numbered:node.attrs.numbered};
  }
  tr.setSelection(NodeSelection.create(tr.doc, target));
  return {tr, replacement, continuation};
}
