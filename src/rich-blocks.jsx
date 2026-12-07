import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Extension, Node, NodeViewWrapper, NodeViewContent, ReactNodeViewRenderer } from '@tiptap/react';
import { Plugin } from '@tiptap/pm/state';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { X, Pencil } from 'lucide-react';

export const ReferenceContext = createContext({});
export const ReferenceAnchors = Extension.create({
  name: 'referenceAnchors',
  addGlobalAttributes() { return [{ types: ['image','table','equation'], attributes: { referenceId: {
    default: null, parseHTML: () => null,
    renderHTML: attrs => attrs.referenceId ? { id: 'reference-' + attrs.referenceId, 'data-reference-id': attrs.referenceId } : {},
  } } }]; },
  addProseMirrorPlugins() { return [new Plugin({ appendTransaction(transactions, oldState, state) {
    if (!transactions.some(t => t.docChanged)) return null;
    const seen = new Set(), tr = state.tr;
    state.doc.descendants((node, pos) => {
      if (!['image','table','equation'].includes(node.type.name)) return;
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
function EquationView({ node, updateAttributes }) {
  const refs = useContext(ReferenceContext), [editing, setEditing] = useState(!node.attrs.latex.trim()), root = useRef(), input = useRef();
  const number = refs[node.attrs.referenceId]?.number;
  useEffect(() => {
    if (!editing) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    const outside = event => { if (!root.current?.contains(event.target)) setEditing(false); };
    document.addEventListener('pointerdown', outside);
    return () => { cancelAnimationFrame(frame); document.removeEventListener('pointerdown', outside); };
  }, [editing]);
  return <NodeViewWrapper id={'reference-' + node.attrs.referenceId} className="equation-node" contentEditable={false}>
    <div ref={root} onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setEditing(false); }}>
      {editing ? <div className="equation-editor" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) { e.preventDefault(); setEditing(false); } }}>
        <div className="equation-editor-heading"><span>LaTeX</span><small>Click outside to finish</small></div>
        <textarea ref={input} aria-label={'LaTeX source for equation ' + (number || '')} spellCheck="false" rows={Math.min(10,Math.max(3,node.attrs.latex.split('\n').length))} maxLength={20000} placeholder={'E = mc^2\n\\frac{a}{b}'} value={node.attrs.latex} onChange={e => updateAttributes({latex:e.target.value})}/>
        <div className="equation-live-preview"><MathPreview latex={node.attrs.latex}/><span className="equation-number">({number || '…'})</span></div>
        <label className="equation-caption-input">Caption <input aria-label="Equation caption" placeholder="Optional caption" maxLength={2000} value={node.attrs.caption} onChange={e => updateAttributes({caption:e.target.value})}/></label>
      </div> : <button className="equation-content" title="Edit equation" aria-label={'Edit equation ' + (number || '')} onClick={() => setEditing(true)}>{node.attrs.latex.trim()?<MathPreview latex={node.attrs.latex}/>:<span className="equation-placeholder">Write an equation…</span>}<span className="equation-number">({number || '…'})</span><Pencil size={14} className="equation-pencil"/></button>}
      {!editing && node.attrs.caption && <div className="block-caption">Equation {number}: {node.attrs.caption}</div>}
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
