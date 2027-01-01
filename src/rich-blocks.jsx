import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Extension, Node, InputRule, PasteRule, NodeViewWrapper, NodeViewContent, ReactNodeViewRenderer } from '@tiptap/react';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { TableMap } from '@tiptap/pm/tables';
import { Table, TableRow } from '@tiptap/extension-table';
import { BorgTableCell, BorgTableHeader } from './table-cells.mjs';
import { TableShadingControls, TableShadingPicker } from './table-shading.jsx';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { X, Pencil, Copy, Check, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Trash2, PaintBucket } from 'lucide-react';
import { inlineMathMatches, inlineMathAtEnd } from '../lib/inline-math.mjs';
import { EquationTypes } from './equation-types';
import { equationTypeRestriction, switchEquationType } from './equation-type.mjs';

export const ReferenceContext = createContext({});
export const ReferenceAnchors = Extension.create({
  name: 'referenceAnchors',
  addGlobalAttributes() { return [{ types: ['image','table','equation','inlineEquation','dateHeading'], attributes: { referenceId: {
    default: null, parseHTML: () => null,
    renderHTML: attrs => attrs.referenceId ? { id: 'reference-' + attrs.referenceId, 'data-reference-id': attrs.referenceId } : {},
  } } }]; },
  addProseMirrorPlugins() { return [new Plugin({ appendTransaction(transactions, oldState, state) {
    if (!transactions.some(t => t.docChanged)) return null;
    const seen = new Set(), tr = state.tr;
    state.doc.descendants((node, pos) => {
      if (!['image','table','equation','inlineEquation','dateHeading'].includes(node.type.name)) return;
      let id = node.attrs.referenceId;
      if (!id || seen.has(id)) { id = crypto.randomUUID(); tr.setNodeMarkup(pos, undefined, { ...node.attrs, referenceId: id }); }
      seen.add(id);
    });
    return tr.docChanged ? tr : null;
  } })]; },
});

export function MathPreview({ latex, display = true }) {
  let html, error;
  try { html = katex.renderToString(latex || '\\phantom{x}', { displayMode: display, throwOnError: true, trust: false, strict: 'warn', maxExpand: 1000, maxSize: 20, output: 'htmlAndMathml' }); }
  catch (e) { error = e.message.replace(/^KaTeX parse error:\s*/, ''); }
  return error ? <span className="math-error" role="status">{error}</span> : <span className="math-render" dangerouslySetInnerHTML={{ __html: html }}/>;
}
// A change of node type mounts a new React node view. Pass the open editor
// across that single replacement without reopening it on a subsequent undo.
const continuingEditors = new WeakMap();
function useEquationEditor(node) {
  const state = useState(() => continuingEditors.get(node) ?? (node.type.name === 'equation' && !node.attrs.latex.trim() ? {} : null));
  useLayoutEffect(() => { continuingEditors.delete(node); }, [node]);
  return state;
}
function EquationSource({ node, editor, getPos, editing, updateAttributes, number, finish }) {
  const {latex, numbered = true} = node.attrs, inline = node.type.name === 'inlineEquation';
  const hint = equationTypeRestriction(editor.state, getPos(), editor.options.nativeOrg);
  // React must receive the native input value synchronously. Driving this field
  // directly from node.attrs lets the node-view transaction briefly restore the
  // old value, moving the caret to the end on every keystroke.
  const [source, setSource] = useState(latex), [copyStatus, setCopyStatus] = useState(''), input = useRef();
  useLayoutEffect(() => { setSource(latex); }, [latex]);
  useEffect(() => {
    input.current?.focus();
    if (editing.selection) input.current?.setSelectionRange(...editing.selection);
  }, [editing]);
  function changeType(display) {
    if (display === (node.type.name === 'equation')) return input.current.focus();
    if (editor.isDestroyed) return;
    const pos = getPos();
    if (pos == null || pos >= editor.state.doc.content.size || editor.state.doc.nodeAt(pos) !== node) return;
    const change = switchEquationType(editor.state, pos, editor.options.nativeOrg, editing);
    if (!change) return;
    const {selectionStart, selectionEnd} = input.current;
    continuingEditors.set(change.replacement, {...change.continuation, selection:[selectionStart, selectionEnd]});
    editor.view.dispatch(change.tr);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(source); setCopyStatus('Copied'); }
    catch { setCopyStatus('Could not copy. Select the source and press Ctrl+C.'); }
  }
  return <span className={'equation-editor' + (inline ? ' inline-equation-editor' : '')} onKeyDown={e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return;
    e.stopPropagation();
    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) { e.preventDefault(); finish(); }
  }}>
    <span className="equation-editor-heading">
      <EquationTypes display={!inline} onChange={changeType} inlineHint={!inline && hint} displayHint={inline && hint}/>
      <small>Click outside to finish</small>
      <button type="button" aria-label="Copy LaTeX" onPointerDown={e => e.preventDefault()} onClick={copy}>{copyStatus === 'Copied' ? <Check size={14}/> : <Copy size={14}/>} {copyStatus === 'Copied' ? 'Copied' : 'Copy'}</button>
    </span>
    {hint && <small className="equation-type-hint">{hint}</small>}
    <textarea ref={input} aria-label={inline ? 'Inline LaTeX source' : 'LaTeX source for equation ' + (number || '')} spellCheck={false} rows={Math.min(10,Math.max(3,source.split('\n').length))} maxLength={20000} placeholder={'E = mc^2\n\\frac{a}{b}'} value={source} onChange={e => { const value = e.target.value; setSource(value); setCopyStatus(''); updateAttributes({latex:value}); }}/>
    {!inline && <label className="equation-number-option"><input type="checkbox" checked={numbered} onChange={e=>updateAttributes({numbered:e.target.checked})}/>Number equation</label>}
    <span className="equation-live-preview"><MathPreview latex={source} display={!inline}/>{!inline && numbered && <span className="equation-number">({number || '…'})</span>}</span>
    <span className="equation-copy-status" role="status">{copyStatus && copyStatus !== 'Copied' ? copyStatus : ''}</span>
  </span>;
}
function EquationView({ node, editor, getPos, updateAttributes }) {
  const refs = useContext(ReferenceContext), [editing, setEditing] = useEquationEditor(node), root = useRef();
  const number = refs[node.attrs.referenceId]?.number;
  useEffect(() => {
    if (!editing) return;
    const outside = event => { if (!root.current?.contains(event.target)) setEditing(false); };
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('pointerdown', outside); };
  }, [editing]);
  return <NodeViewWrapper id={'reference-' + node.attrs.referenceId} className="equation-node" contentEditable={false}>
    <div ref={root} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setEditing(false); }}>
      {editing ? <EquationSource node={node} editor={editor} getPos={getPos} editing={editing} updateAttributes={updateAttributes} number={number} finish={() => setEditing(false)}/> : <button className="equation-content" title="Edit equation" aria-label={number?'Edit equation '+number:'Edit unnumbered equation'} onClick={() => setEditing({})}>{node.attrs.latex.trim()?<MathPreview latex={node.attrs.latex}/>:<span className="equation-placeholder">Write an equation…</span>}{node.attrs.numbered&&<span className="equation-number">({number || '…'})</span>}<Pencil size={14} className="equation-pencil"/></button>}
    </div>
  </NodeViewWrapper>;
}
export const Equation = Node.create({
  name: 'equation', group: 'block', atom: true, draggable: true,
  addAttributes() { return {
    latex: { default: '', parseHTML: el => el.getAttribute('data-latex') || '' },
    caption: { default: '', parseHTML: el => el.getAttribute('data-caption') || '' },
    orgBlockOnly: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
    numbered: { default: true, parseHTML: el => el.getAttribute('data-numbered')!=='false', renderHTML: attrs=>({'data-numbered':String(attrs.numbered)}) }
  }; },
  parseHTML() { return [{ tag: 'div[data-equation]' }]; },
  renderHTML({ node, HTMLAttributes }) { return ['div', { ...HTMLAttributes, 'data-equation': '', 'data-latex': node.attrs.latex, 'data-caption': node.attrs.caption }, node.attrs.latex]; },
  addNodeView() { return ReactNodeViewRenderer(EquationView); },
});
function InlineEquationView({ node, editor, getPos, updateAttributes }) {
  const [editing,setEditing] = useEquationEditor(node), [offset,setOffset] = useState(0), root = useRef();
  useLayoutEffect(() => {
    if (!editing) return;
    const position = () => { const rect = root.current.getBoundingClientRect(); setOffset(Math.min(0, window.innerWidth - 16 - rect.left - Math.min(460, window.innerWidth - 32))); };
    position(); window.addEventListener('resize',position);
    const outside = e => { if (!root.current?.contains(e.target)) setEditing(false); };
    document.addEventListener('pointerdown',outside);
    return () => { window.removeEventListener('resize',position); document.removeEventListener('pointerdown',outside); };
  },[editing]);
  return <NodeViewWrapper as="span" id={'reference-'+node.attrs.referenceId} className="inline-equation-node" contentEditable={false}>
    <span ref={root} className="inline-equation-anchor" style={{'--equation-offset':offset+'px'}} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setEditing(false); }}>
      <button type="button" className="inline-equation-content" aria-label={'Edit inline equation: '+node.attrs.latex} title="Edit inline equation" onClick={() => setEditing({})}><MathPreview latex={node.attrs.latex} display={false}/></button>
      {editing && <EquationSource node={node} editor={editor} getPos={getPos} editing={editing} updateAttributes={updateAttributes} finish={() => setEditing(false)}/>}
    </span>
  </NodeViewWrapper>;
}
export const InlineEquation = Node.create({
  name:'inlineEquation', group:'inline', inline:true, atom:true,
  addAttributes() { return {latex:{default:'',parseHTML:el=>el.getAttribute('data-latex')||''}}; },
  parseHTML() { return [{tag:'span[data-inline-equation]'}]; },
  renderHTML({node,HTMLAttributes}) { return ['span',{...HTMLAttributes,'data-inline-equation':'','data-latex':node.attrs.latex},'$'+node.attrs.latex+'$']; },
  renderText({node}) { return '$'+node.attrs.latex+'$'; },
  addNodeView() { return ReactNodeViewRenderer(InlineEquationView,{as:'span'}); },
  addInputRules() { return [new InputRule({find:inlineMathAtEnd,handler:({state,range,match})=>{
    if (state.schema.marks.code && state.doc.rangeHasMark(range.from,range.to,state.schema.marks.code)) return null;
    state.tr.replaceWith(range.from,range.to,this.type.create({latex:match.data.latex,referenceId:crypto.randomUUID()}));
  }})]; },
  addPasteRules() { return [new PasteRule({find:inlineMathMatches,handler:({state,range,match,chain})=>{
    if (state.schema.marks.code && state.doc.rangeHasMark(range.from,range.to,state.schema.marks.code)) return null;
    chain().deleteRange(range).insertContentAt(range.from,{type:this.name,attrs:{latex:match.data.latex,referenceId:crypto.randomUUID()}}).run();
  }})]; },
});
function selectedTable(editor) {
  if (editor.isDestroyed) return null;
  const { selection } = editor.state;
  if (selection.node?.type.name === 'table') return { node: selection.node, pos: selection.from };
  for (let depth = selection.$from.depth; depth > 0; depth--) {
    const node = selection.$from.node(depth);
    if (node.type.name === 'table') return { node, pos: selection.$from.before(depth) };
  }
  return null;
}
function useTableSelection(editor) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const changed = () => redraw(value => value + 1);
    editor.on('transaction', changed);
    return () => editor.off('transaction', changed);
  }, [editor]);
  return selectedTable(editor);
}
const tableActions = [
  ['addRowBefore', 'Add row above', ArrowUp], ['addRowAfter', 'Add row below', ArrowDown], ['deleteRow', 'Delete row', Trash2],
  ['addColumnBefore', 'Add column left', ArrowLeft], ['addColumnAfter', 'Add column right', ArrowRight], ['deleteColumn', 'Delete column', Trash2],
];
const extraTableActions = [['mergeCells','Merge selected cells'],['splitCell','Split cell'],['deleteTable','Delete table']];
function extraActions(editor){
  return editor.options.nativeOrg?extraTableActions.filter(([name])=>name==='deleteTable'):extraTableActions;
}
function canTableAction(editor, name) {
  const table = selectedTable(editor);
  if (!table) return false;
  const { width, height } = TableMap.get(table.node);
  if (name.startsWith('addRow') && height >= 500 || name.startsWith('addColumn') && width >= 100) return false;
  if (name === 'deleteRow' && height === 1 || name === 'deleteColumn' && width === 1) return false;
  return editor.can()[name]();
}
function TableView({ node, editor, getPos }) {
  const refs = useContext(ReferenceContext), number = refs[node.attrs.referenceId]?.number;
  const table = useTableSelection(editor), [editing, setEditing] = useState(false), [menu, setMenu] = useState(null), [shading, setShading] = useState(null);
  const active = table?.pos === getPos();
  function options() {
    const position = getPos();
    if (typeof position !== 'number' || editor.isDestroyed) return;
    // Opening a caption must target this table, even if the caret was elsewhere.
    // Keep an existing cell selection so merge/delete commands use those cells.
    if (!active) editor.commands.setTextSelection(TextSelection.near(editor.state.doc.resolve(position + 1)).from);
    setEditing(true);
  }
  function contextMenu(event) {
    const cell = event.target.closest?.('td,th');
    if (!cell || editor.isDestroyed) return;
    event.preventDefault(); event.stopPropagation();
    // Use the cell that was right-clicked. Preserve a multi-cell selection when
    // opening the menu inside it, so merge/delete still act on that selection.
    if (!cell.classList.contains('selectedCell')) {
      const position = editor.view.posAtDOM(cell, 0);
      editor.commands.setTextSelection(TextSelection.near(editor.state.doc.resolve(position)).from);
    }
    setMenu({x:event.clientX,y:event.clientY});
  }
  return <NodeViewWrapper id={'reference-' + node.attrs.referenceId} className="borg-table-block" onContextMenu={contextMenu}>
    <div className="tableWrapper"><NodeViewContent as="table"/></div>
    {active && <div className="table-inline-tools" contentEditable={false} role="toolbar" aria-label={'Table ' + (number || '') + ' row and column controls'}>
      <span className="table-tool-group"><span>Rows</span>{tableActions.slice(0,3).map(([name,label,Icon]) => <button type="button" key={name} title={label} aria-label={label} disabled={!canTableAction(editor,name)} onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus()[name]().run()}><Icon size={15}/>{name === 'addRowBefore' ? 'Above' : name === 'addRowAfter' ? 'Below' : 'Delete'}</button>)}</span>
      <span className="table-tool-group"><span>Columns</span>{tableActions.slice(3).map(([name,label,Icon]) => <button type="button" key={name} title={label} aria-label={label} disabled={!canTableAction(editor,name)} onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus()[name]().run()}><Icon size={15}/>{name === 'addColumnBefore' ? 'Left' : name === 'addColumnAfter' ? 'Right' : 'Delete'}</button>)}</span>
      {!editor.options.nativeOrg&&<button type="button" aria-label="Cell shading" title="Shade selected cells, rows or columns" onMouseDown={e=>e.preventDefault()} onClick={e=>{const box=e.currentTarget.getBoundingClientRect();setShading({x:box.left,y:box.bottom+6});}}><PaintBucket size={15}/>Shading</button>}
    </div>}
    <div contentEditable={false} className="table-caption-row"><div className="block-caption">Table {number || '…'}{node.attrs.caption ? ': ' + node.attrs.caption : ''}</div><button type="button" className="table-edit-button" aria-label={'Edit table ' + (number || '') + ' caption and options'} onMouseDown={e => e.preventDefault()} onClick={options}><Pencil size={14}/>Edit table</button></div>
    {editing && <TableDialog editor={editor} close={() => setEditing(false)}/>}
    {shading && <TableShadingPicker editor={editor} position={shading} close={()=>setShading(null)}/>}
    {menu && <TableContextMenu editor={editor} position={menu} close={() => setMenu(null)} options={options} shade={setShading}/>}
  </NodeViewWrapper>;
}
function TableContextMenu({ editor, position, close, options, shade }) {
  const root = useRef();
  useTableSelection(editor);
  useLayoutEffect(() => {
    const element = root.current, rect = element.getBoundingClientRect();
    element.style.left = Math.max(8,Math.min(position.x,window.innerWidth-rect.width-8)) + 'px';
    element.style.top = Math.max(8,Math.min(position.y,window.innerHeight-rect.height-8)) + 'px';
    element.querySelector('button')?.focus({preventScroll:true});
  }, [position]);
  useEffect(() => {
    const outside = e => { if (!root.current?.contains(e.target)) close(); };
    document.addEventListener('pointerdown',outside,true);
    window.addEventListener('resize',close);
    return () => { document.removeEventListener('pointerdown',outside,true); window.removeEventListener('resize',close); };
  }, [close]);
  function key(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); editor.commands.focus(); }
    if (e.key === 'Tab') { close(); editor.commands.focus(); }
    if (['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
      e.preventDefault(); const items = [...root.current.querySelectorAll('button:not(:disabled)')], index = items.indexOf(document.activeElement);
      items[e.key === 'Home' ? 0 : e.key === 'End' ? items.length-1 : (index+(e.key === 'ArrowDown' ? 1 : -1)+items.length)%items.length]?.focus();
    }
  }
  return createPortal(<div ref={root} className="table-context-menu" role="menu" aria-label="Table actions" style={{left:position.x,top:position.y}} onKeyDown={key} onContextMenu={e => e.preventDefault()}>
    <button type="button" role="menuitem" onClick={() => { close(); options(); }}><Pencil size={15}/>Edit caption and table…</button>
    {!editor.options.nativeOrg&&<button type="button" role="menuitem" onClick={()=>{close();shade(position);}}><PaintBucket size={15}/>Cell shading…</button>}
    {[tableActions.slice(0,3),tableActions.slice(3),extraActions(editor)].map((group,index) => <div role="group" key={index}>{group.map(([name,label,Icon]) => <button type="button" role="menuitem" key={name} disabled={!canTableAction(editor,name)} onClick={() => { editor.chain().focus()[name]().run(); close(); }}>{Icon && <Icon size={15}/>}<span>{label}</span></button>)}</div>)}
  </div>,document.body);
}
export const BorgTable = Table.extend({
  addAttributes() { return { ...this.parent?.(), caption: { default: '', parseHTML: el => el.getAttribute('data-caption') || '', renderHTML: attrs => ({ 'data-caption': attrs.caption }) } }; },
  addNodeView() { return ReactNodeViewRenderer(TableView, {contentDOMElementTag:'tbody'}); },
}).configure({ resizable: false, allowTableNodeSelection: true });
export const tableExtensions = [BorgTable, TableRow, BorgTableCell, BorgTableHeader];

export function TableDialog({ editor, close }) {
  const [rows, setRows] = useState(3), [cols, setCols] = useState(3), [caption, setCaption] = useState(editor.getAttributes('table').caption || ''), [header, setHeader] = useState(true);
  const [existing] = useState(() => !!selectedTable(editor)), table = useTableSelection(editor), form = useRef();
  const dimensions = table ? TableMap.get(table.node) : null;
  useEffect(() => {
    const previous = document.activeElement;
    form.current?.querySelector('input')?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  function finish() { close(); }
  const command = name => {
    if (editor.isDestroyed || !canTableAction(editor,name)) return;
    // Keep focus in the dialog so several operations can be performed in a row.
    const targetId = selectedTable(editor)?.node.attrs.referenceId;
    editor.commands[name]();
    if (name === 'deleteTable' || !selectedTable(editor) || selectedTable(editor).node.attrs.referenceId !== targetId) close();
  };
  function changeCaption(value) {
    setCaption(value);
    if (existing && !editor.isDestroyed) editor.commands.updateAttributes('table', { caption: value });
  }
  function submit(e) {
    e.preventDefault(); if (editor.isDestroyed) return close();
    if (!existing) editor.chain().focus().insertTable({ rows: Number(rows), cols: Number(cols), withHeaderRow: header }).updateAttributes('table', { caption }).run();
    close();
  }
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
    if (e.key === 'Tab') {
      const items = [...form.current.querySelectorAll('button,input,select')].filter(el => !el.disabled);
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1)?.focus(); }
      else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0]?.focus(); }
    }
  }
  return createPortal(<div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) finish(); }}><form ref={form} className="modal table-dialog" role="dialog" aria-modal="true" aria-labelledby="table-title" onSubmit={submit} onKeyDown={key}>
    <button type="button" className="modal-close" aria-label="Close table options" onClick={finish}><X/></button><h2 id="table-title">{existing ? 'Edit table' : 'Insert a table'}</h2>
    {!existing && <><div className="table-size"><label>Rows<input autoFocus type="number" min="1" max="50" required value={rows} onChange={e => setRows(e.target.value)}/></label><label>Columns<input type="number" min="1" max="20" required value={cols} onChange={e => setCols(e.target.value)}/></label></div><label className="check-label"><input type="checkbox" checked={header} onChange={e => setHeader(e.target.checked)}/>Header row</label></>}
    <label>Caption (optional)<input value={caption} maxLength={2000} onChange={e => changeCaption(e.target.value)}/></label>
    {existing && <>{!editor.options.nativeOrg&&<TableShadingControls editor={editor}/>}<p className="table-dimensions" role="status">{dimensions?.height} rows · {dimensions?.width} columns</p><div className="table-actions">{[...tableActions,...extraActions(editor)].map(([name,label,Icon]) => <button type="button" key={name} disabled={!canTableAction(editor,name)} onClick={() => command(name)}>{Icon && <Icon size={15}/>} {label}</button>)}</div><p className="small muted">Row and column changes use the selected cell(s). Changes save automatically; use Undo in the editor to reverse them.</p></>}
    <p className="small muted">{editor.options.nativeOrg?'Tab or Enter moves between cells. Borg keeps Org formulas as written.':'Tab moves between cells and adds a row at the end. Select cells by dragging to merge them.'}</p><div className="dialog-actions">{!existing && <button type="button" onClick={finish}>Cancel</button>}<button className="primary">{existing ? 'Done' : 'Insert table'}</button></div>
  </form></div>, document.body);
}
