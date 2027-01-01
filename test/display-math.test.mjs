import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema, Node, inputRulesPlugin} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState, TextSelection} from '@tiptap/pm/state';
import {Fragment, Slice} from '@tiptap/pm/model';
import {history, redo, undo} from '@tiptap/pm/history';
import {DisplayMathInput} from '../src/display-math.mjs';

const Equation = Node.create({
  name:'equation', group:'block', atom:true,
  addAttributes() { return {latex:{default:''}, numbered:{default:true}, referenceId:{default:null}}; }
});
const schema = getSchema([StarterKit, Equation]);
const p = (text = '', marks = []) => schema.nodes.paragraph.create(null, text ? schema.text(text, marks) : null);

// Exercise Tiptap's actual input rule plugin and ProseMirror's paste and history
// transactions without a browser or a React node view.
function editor(content, pos) {
  const doc = schema.nodes.doc.create(null, content);
  const view = {dispatch(tr) { view.state = view.state.apply(tr); view.state.doc.check(); }};
  const input = inputRulesPlugin({editor:{view, extensionManager:{commands:{}}}, rules:DisplayMathInput.config.addInputRules()});
  view.state = EditorState.create({
    doc, selection:TextSelection.create(doc, pos ?? doc.content.size - 1),
    plugins:[input, ...DisplayMathInput.config.addProseMirrorPlugins(), history()]
  });
  view.type = text => {
    const {from, to} = view.state.selection;
    if (!input.props.handleTextInput(view, from, to, text)) view.dispatch(view.state.tr.insertText(text));
  };
  view.paste = nodes => view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.from(nodes), 1, 1))
    .setMeta('paste', true).setMeta('uiEvent', 'paste'));
  return view;
}

test('typing a closing bracket replaces only the complete display and undo restores the literal lines', () => {
  const lines = [p('Above'), p('\\['), p('E = m'), p('\\')];
  const view = editor(lines);
  view.type(']');
  const {doc, selection} = view.state;
  assert.equal(doc.childCount, 3);
  assert.equal(doc.child(0).textContent, 'Above');
  assert.equal(doc.child(1).type.name, 'equation');
  assert.equal(doc.child(1).attrs.latex, 'E = m');
  assert.equal(doc.child(1).attrs.numbered, false);
  assert.match(doc.child(1).attrs.referenceId, /^[\da-f-]{36}$/);
  assert.equal(selection.$cursor.parent, doc.child(2));
  assert.equal(selection.$cursor.parentOffset, 0);
  assert.ok(undo(view.state, view.dispatch));
  assert.equal(view.state.doc.child(3).textContent, '\\]');
  assert.equal(view.state.doc.child(2).textContent, 'E = m');
  assert.ok(redo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(doc));
  view.type('Next');
  assert.equal(view.state.doc.lastChild.textContent, 'Next');
});

test('typed single lines, equation environments and hard breaks choose the expected numbering', () => {
  for (const [raw, numbered] of [
    ['\\[ x^2 \\]', false], ['$$x^2$$', false],
    ['\\begin{equation}x^2\\end{equation}', true], ['\\begin{equation*}x^2\\end{equation*}', false]
  ]) {
    const view = editor([p()]);
    for (const ch of raw) view.type(ch);
    assert.equal(view.state.doc.firstChild.attrs.latex, 'x^2');
    assert.equal(view.state.doc.firstChild.attrs.numbered, numbered);
  }
  const br = schema.nodes.hardBreak.create();
  const view = editor([schema.nodes.paragraph.create(null, [schema.text('\\['), br, schema.text('a + b'), br, schema.text('\\')])]);
  view.type(']');
  assert.equal(view.state.doc.firstChild.attrs.latex, 'a + b');
});

test('paste converts multiple complete displays, preserves surrounding paragraphs and undoes as one paste', () => {
  const start = [p('$$literal$$'), p()];
  const view = editor(start), initial = view.state.doc;
  view.paste([p('Before'), p('$$'), p('x ='), p('y + 1'), p('$$'), p('\\[z\\]'), p('After')]);
  const {doc, selection} = view.state;
  assert.equal(doc.childCount, 5);
  assert.equal(doc.child(0).textContent, '$$literal$$');
  assert.equal(doc.child(1).textContent, 'Before');
  assert.equal(doc.child(2).attrs.latex, 'x =\ny + 1');
  assert.equal(doc.child(3).attrs.latex, 'z');
  assert.notEqual(doc.child(2).attrs.referenceId, doc.child(3).attrs.referenceId);
  assert.equal(doc.lastChild.textContent, 'After');
  assert.equal(selection.$cursor.parent, doc.lastChild);
  assert.equal(selection.$cursor.parentOffset, 5);
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(initial));
});

test('pasted equations keep source as data, leave a caret and respect following paragraphs', () => {
  const view = editor([p(), p('Following')], 1);
  const literal = '<b>x</b>';
  view.paste([p('\\begin{equation}'), p(literal), p('\\end{equation}')]);
  assert.equal(view.state.doc.firstChild.attrs.latex, literal);
  assert.equal(view.state.doc.firstChild.attrs.numbered, true);
  assert.equal(view.state.doc.lastChild.textContent, 'Following');
  assert.equal(view.state.selection.$cursor.parentOffset, 0);
  const trailing = editor([p()]);
  trailing.paste([p('$$x$$')]);
  assert.equal(trailing.state.doc.firstChild.attrs.latex, 'x');
  assert.equal(trailing.state.selection.$cursor.parent.type.name, 'paragraph');
  const unchanged = editor([p('$$literal$$')]);
  unchanged.paste([p(' ')]);
  assert.equal(unchanged.state.doc.textContent, '$$literal$$ ');
});

test('delimiters in code, prose, lists, escaped input, currency and incomplete displays stay literal', () => {
  for (const raw of ['$$', '$10 and $20', '\\$\\$x$$', '\\\\[x\\]', '\\[x\\\\]', '$$x$$ and $$y$$',
    '\\[\\]', 'See \\[x\\]', '$$x$$ example', '\\[a$$', '$$' + 'x'.repeat(20001) + '$$']) {
    const view = editor([p(raw.slice(0, -1))]);
    view.type(raw.at(-1));
    assert.equal(view.state.doc.textContent, raw);
  }
  for (const node of [p('$$x$', [schema.marks.code.create()]), schema.nodes.codeBlock.create(null, schema.text('$$x$')),
    schema.nodes.bulletList.create(null, schema.nodes.listItem.create(null, p('$$x$')))]) {
    const view = editor([node], node.type.name === 'bulletList' ? 7 : undefined);
    view.type('$');
    assert.equal(view.state.doc.textContent, '$$x$$');
  }
  const view = editor([p('\\['), p('unrelated'), p(), p('later'), p('\\')]);
  view.type(']');
  assert.equal(view.state.doc.childCount, 5);
});
