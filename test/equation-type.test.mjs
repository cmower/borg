import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema, Node} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState} from '@tiptap/pm/state';
import {history, redo, undo} from '@tiptap/pm/history';
import {equationTypeRestriction, switchEquationType} from '../src/equation-type.mjs';

const math = {latex:{default:''}, referenceId:{default:null}};
const schema = getSchema([StarterKit,
  Node.create({name:'inlineEquation', group:'inline', inline:true, atom:true, addAttributes:()=>math}),
  Node.create({name:'equation', group:'block', atom:true, addAttributes:()=>({
    ...math, numbered:{default:true}, caption:{default:''}, orgBlockOnly:{default:null},
  })}),
]);
const p = (...children) => schema.nodes.paragraph.create(null, children);
const attrs = {latex:'a^2 + b^2', referenceId:'sum'};
const inline = schema.nodes.inlineEquation.create(attrs);
const display = extra => schema.nodes.equation.create({...attrs, ...extra});
const editor = (...blocks) => EditorState.create({doc:schema.nodes.doc.create(null, blocks), plugins:[history()]});

test('switching splits a sentence at the chosen formula and restores it with formatting intact', () => {
  const bold = schema.marks.bold.create(), before = schema.text('See ', [bold]), after = schema.text(' here.');
  const original = editor(p(before, inline.mark([bold]), after));
  const change = switchEquationType(original, 5, true);
  const split = original.apply(change.tr);
  split.doc.check();
  assert.equal(split.doc.childCount, 3);
  assert.ok(split.doc.firstChild.eq(p(before)));
  assert.ok(split.doc.child(1).eq(display({numbered:false})));
  assert.ok(split.doc.lastChild.eq(p(after)));
  const back = switchEquationType(split, split.selection.from, true, change.continuation);
  assert.ok(split.apply(back.tr).doc.eq(original.doc));
});

test('display to inline keeps adjacent paragraphs separate, restores numbering on switching back, and supports undo', () => {
  const before = p(schema.text('Before')), after = p(schema.text('After'));
  let state = editor(before, display(), after);
  const original = state.doc, change = switchEquationType(state, before.nodeSize, false);
  const dispatch = tr => { state = state.apply(tr); state.doc.check(); };
  dispatch(change.tr);
  const converted = state.doc;
  assert.ok(converted.child(1).eq(p(inline)));
  assert.equal(converted.childCount, 3);
  dispatch(switchEquationType(state, state.selection.from, false, change.continuation).tr);
  assert.ok(state.doc.eq(original));
  assert.ok(undo(state, dispatch));
  assert.ok(state.doc.eq(converted));
  assert.ok(undo(state, dispatch));
  assert.ok(state.doc.eq(original));
  assert.ok(redo(state, dispatch));
  assert.ok(state.doc.eq(converted));
});

test('a switch back retains LaTeX edits and never absorbs a changed neighbour', () => {
  let state = editor(p(inline, schema.text(' after')));
  const split = switchEquationType(state, 1, false);
  state = state.apply(split.tr);
  state = state.apply(state.tr.setNodeMarkup(0, undefined, {...attrs, latex:'x'}).insertText('New', 2));
  const back = switchEquationType(state, 0, false, split.continuation);
  const doc = state.apply(back.tr).doc;
  assert.equal(doc.firstChild.firstChild.attrs.latex, 'x');
  assert.equal(doc.firstChild.firstChild.attrs.referenceId, attrs.referenceId);
  assert.equal(doc.lastChild.textContent, 'New after');
});

test('prevent lossy or structurally invalid switches and explain why', () => {
  for (const [extra, hint] of [[{latex:'x\ny'},/one line/], [{caption:'Energy'},/caption/], [{orgBlockOnly:true},/Org declarations/]]) {
    const state = editor(display(extra));
    assert.match(equationTypeRestriction(state, 0, true), hint);
    assert.equal(switchEquationType(state, 0, true), null);
  }
  const list = editor(schema.nodes.bulletList.create(null, schema.nodes.listItem.create(null, p(inline))));
  assert.equal(switchEquationType(list, 3, false), null);
  const linked = editor(p(inline.mark([schema.marks.link.create({href:'https://example.org/'})])));
  assert.match(equationTypeRestriction(linked, 1, false), /link/);
  const quote = editor(schema.nodes.blockquote.create(null, p(inline)));
  assert.equal(switchEquationType(quote, 2, true), null);
  quote.apply(switchEquationType(quote, 2, false).tr).doc.check();
});
