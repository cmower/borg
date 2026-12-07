import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Extension, Node, InputRule, PasteRule, NodeViewWrapper, NodeViewContent, ReactNodeViewRenderer } from '@tiptap/react';
import { Plugin } from '@tiptap/pm/state';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { X, Pencil, Copy, Check } from 'lucide-react';
import { inlineMathMatches, inlineMathAtEnd } from '../lib/inline-math.mjs';

export const ReferenceContext = createContext({});
export const ReferenceAnchors = Extension.create({
  name: 'referenceAnchors',
  addGlobalAttributes() { return [{ types: ['image','table','equation','inlineEquation'], attributes: { referenceId: {
    default: null, parseHTML: () => null,
    renderHTML: attrs => attrs.referenceId ? { id: 'reference-' + attrs.referenceId, 'data-reference-id': attrs.referenceId } : {},
  } } }]; },
  addProseMirrorPlugins() { return [new Plugin({ appendTransaction(transactions, oldState, state) {
    if (!transactions.some(t => t.docChanged)) return null;
    const seen = new Set(), tr = state.tr;
    state.doc.descendants((node, pos) => {
      if (!['image','table','equation','inlineEquation'].includes(node.type.name)) return;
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
function EquationSource({ latex, updateAttributes, number, inline = false, finish }) {
  // React must receive the native input value synchronously. Driving this field
  // directly from node.attrs lets the node-view transaction briefly restore the
  // old value, moving the caret to the end on every keystroke.
  const [source, setSource] = useState(latex), [copyStatus, setCopyStatus] = useState(''), input = useRef();
  useLayoutEffect(() => { setSource(latex); }, [latex]);
  useEffect(() => { input.current?.focus(); }, []);
  async function copy() {
    try { await navigator.clipboard.writeText(source); setCopyStatus('Copied'); }
    catch { setCopyStatus('Could not copy. Select the source and press Ctrl+C.'); }
  }
  return <span className={'equation-editor' + (inline ? ' inline-equation-editor' : '')} onKeyDown={e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') return;
    e.stopPropagation();
    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) { e.preventDefault(); finish(); }
  }}>
    <span className="equation-editor-heading"><span>{inline ? 'Inline LaTeX' : 'LaTeX'}</span><small>Click outside to finish</small><button type="button" aria-label="Copy LaTeX" onPointerDown={e => e.preventDefault()} onClick={copy}>{copyStatus === 'Copied' ? <Check size={14}/> : <Copy size={14}/>} {copyStatus === 'Copied' ? 'Copied' : 'Copy'}</button></span>
    <textarea ref={input} aria-label={inline ? 'Inline LaTeX source' : 'LaTeX source for equation ' + (number || '')} spellCheck={false} rows={Math.min(10,Math.max(3,source.split('\n').length))} maxLength={20000} placeholder={'E = mc^2\n\\frac{a}{b}'} value={source} onChange={e => { const value = e.target.value; setSource(value); setCopyStatus(''); updateAttributes({latex:value}); }}/>
    <span className="equation-live-preview"><MathPreview latex={source} display={!inline}/>{!inline && <span className="equation-number">({number || '…'})</span>}</span>
    <span className="equation-copy-status" role="status">{copyStatus && copyStatus !== 'Copied' ? copyStatus : ''}</span>
  </span>;
}
function EquationView({ node, updateAttributes }) {
  const refs = useContext(ReferenceContext), [editing, setEditing] = useState(!node.attrs.latex.trim()), root = useRef();
  const number = refs[node.attrs.referenceId]?.number;
  useEffect(() => {
    if (!editing) return;
    const outside = event => { if (!root.current?.contains(event.target)) setEditing(false); };
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('pointerdown', outside); };
  }, [editing]);
  return <NodeViewWrapper id={'reference-' + node.attrs.referenceId} className="equation-node" contentEditable={false}>
    <div ref={root} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setEditing(false); }}>
      {editing ? <EquationSource latex={node.attrs.latex} updateAttributes={updateAttributes} number={number} finish={() => setEditing(false)}/> : <button className="equation-content" title="Edit equation" aria-label={'Edit equation ' + (number || '')} onClick={() => setEditing(true)}>{node.attrs.latex.trim()?<MathPreview latex={node.attrs.latex}/>:<span className="equation-placeholder">Write an equation…</span>}<span className="equation-number">({number || '…'})</span><Pencil size={14} className="equation-pencil"/></button>}
    </div>
  </NodeViewWrapper>;
}
export const Equation = Node.create({
  name: 'equation', group: 'block', atom: true, draggable: true,
  addAttributes() { return { latex: { default: '', parseHTML: el => el.getAttribute('data-latex') || '' }, caption: { default: '', parseHTML: el => el.getAttribute('data-caption') || '' } }; },
  parseHTML() { return [{ tag: 'div[data-equation]' }]; },
  renderHTML({ node, HTMLAttributes }) { return ['div', { ...HTMLAttributes, 'data-equation': '', 'data-latex': node.attrs.latex, 'data-caption': node.attrs.caption }, node.attrs.latex]; },
  addNodeView() { return ReactNodeViewRenderer(EquationView); },
});
function InlineEquationView({ node, updateAttributes }) {
  const [editing,setEditing] = useState(false), [offset,setOffset] = useState(0), root = useRef();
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
      <button type="button" className="inline-equation-content" aria-label={'Edit inline equation: '+node.attrs.latex} title="Edit inline equation" onClick={() => setEditing(true)}><MathPreview latex={node.attrs.latex} display={false}/></button>
      {editing && <EquationSource latex={node.attrs.latex} updateAttributes={updateAttributes} inline finish={() => setEditing(false)}/>}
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
function TableView({ node }) {
  const refs = useContext(ReferenceContext), number = refs[node.attrs.referenceId]?.number;
  return <NodeViewWrapper id={'reference-' + node.attrs.referenceId} className="borg-table-block">
    <div className="tableWrapper"><NodeViewContent as="table"/></div>
    <div contentEditable={false} className="block-caption">Table {number || '…'}{node.attrs.caption ? ': ' + node.attrs.caption : ''}</div>
  </NodeViewWrapper>;
}
export const BorgTable = Table.extend({
  addAttributes() { return { ...this.parent?.(), caption: { default: '', parseHTML: el => el.getAttribute('data-caption') || '', renderHTML: attrs => ({ 'data-caption': attrs.caption }) } }; },
  addNodeView() { return ReactNodeViewRenderer(TableView, {contentDOMElementTag:'tbody'}); },
}).configure({ resizable: false, allowTableNodeSelection: true });
export const tableExtensions = [BorgTable, TableRow, TableCell, TableHeader];

export function TableDialog({ editor, close }) {
  const [rows, setRows] = useState(3), [cols, setCols] = useState(3), [caption, setCaption] = useState(editor.getAttributes('table').caption || ''), [header, setHeader] = useState(true);
  const existing = editor.isActive('table');
  const command = name => { if (!editor.isDestroyed) editor.chain().focus()[name]().run(); close(); };
  function submit(e) {
    e.preventDefault(); if (editor.isDestroyed) return close();
    if (existing) editor.chain().focus().updateAttributes('table', { caption }).run();
    else editor.chain().focus().insertTable({ rows: Number(rows), cols: Number(cols), withHeaderRow: header }).updateAttributes('table', { caption }).run();
    close();
  }
  return createPortal(<div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) close(); }} onKeyDown={e => { if (e.key === 'Escape') close(); }}><form className="modal table-dialog" role="dialog" aria-modal="true" aria-labelledby="table-title" onSubmit={submit}>
    <button type="button" className="modal-close" aria-label="Close table options" onClick={close}><X/></button><h2 id="table-title">{existing ? 'Table options' : 'Insert a table'}</h2>
    {!existing && <><div className="table-size"><label>Rows<input autoFocus type="number" min="1" max="50" required value={rows} onChange={e => setRows(e.target.value)}/></label><label>Columns<input type="number" min="1" max="20" required value={cols} onChange={e => setCols(e.target.value)}/></label></div><label className="check-label"><input type="checkbox" checked={header} onChange={e => setHeader(e.target.checked)}/>Header row</label></>}
    <label>Caption (optional)<input value={caption} maxLength={2000} onChange={e => setCaption(e.target.value)}/></label>
    {existing && <div className="table-actions">{[['addRowBefore','Add row above'],['addRowAfter','Add row below'],['addColumnBefore','Add column left'],['addColumnAfter','Add column right'],['deleteRow','Delete row'],['deleteColumn','Delete column'],['toggleHeaderRow','Toggle header row'],['mergeCells','Merge selected cells'],['splitCell','Split cell'],['deleteTable','Delete table']].map(([name,label]) => <button type="button" key={name} disabled={!editor.can()[name]()} onClick={() => command(name)}>{label}</button>)}</div>}
    <p className="small muted">Tab moves between cells and adds a row at the end. Select cells by dragging to merge them.</p><div className="dialog-actions"><button type="button" onClick={close}>Cancel</button><button className="primary">{existing ? 'Save caption' : 'Insert table'}</button></div>
  </form></div>, document.body);
}
