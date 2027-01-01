import {StyledImage,CropDialog} from './image-style';
import {SettingsContext} from './settings';
import {EmacsKeys} from './emacs.mjs';
import {assetURL,appBase,desktopMode} from './client.mjs';
import {BorgLink} from './link-paths.mjs';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import {TaskList,TaskItem,Timestamp,DateHeading} from './note-tools.mjs';
import {TimestampPicker} from './timestamp-picker';
import {BorgBulletList} from './list-input.mjs';
import {ListDeleteBoundary} from './list-delete.mjs';
import {cleanPastedColours,copyRichSelection,desktopClipboardImage,pastedImageFiles} from './clipboard.mjs';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { ColourPicker } from './colour-picker';
import { ReferenceContext, ReferenceAnchors, Equation, InlineEquation, tableExtensions, TableDialog } from './rich-blocks';
import { EquationPicker } from './equation-picker';
import { DisplayMathInput } from './display-math.mjs';
import { LinkDialog } from './link-dialog';
import { linkedTarget } from '../lib/links.mjs';
import { BorgCodeBlock } from './code-block';
import { Bold, Italic, Underline, Strikethrough, List, ListOrdered, Quote, Code, Link, ImagePlus, Undo2, Redo2, Minus, AlignLeft, AlignCenter, AlignRight, AlignJustify, Palette, Highlighter, Table2, Sigma, ListChecks, CalendarPlus } from 'lucide-react';

export const OrgDocumentContext=createContext(false);
const FigureOffsetContext = createContext(0);
function ImageView({ node, updateAttributes, selected, editor, getPos }) {
  const references = useContext(ReferenceContext);
  const offset=useContext(FigureOffsetContext);
  const [,redraw]=useState(0);
  useEffect(()=>{const changed=()=>redraw(n=>n+1);editor.on('transaction',changed);return ()=>editor.off('transaction',changed);},[editor]);
  const caption=typeof node.attrs.caption==='string'?node.attrs.caption.trim():'';
  const position=getPos();let preceding=0;
  editor.state.doc.descendants((item,pos)=>{if(pos<position&&item.type.name==='image'&&typeof item.attrs.caption==='string'&&item.attrs.caption.trim())preceding++;});
  const figureNumber=references[node.attrs.referenceId]?.number || offset+preceding+1;
  const [cropping,setCropping]=useState(false);
  const [width, setWidth] = useState(null); const frame = useRef(); const cleanup = useRef(null);
  useEffect(() => () => cleanup.current?.(), []);
  function start(event, corner) {
    event.preventDefault(); event.stopPropagation();
    const startX = event.clientX, initial = frame.current.getBoundingClientRect().width;
    const max = frame.current.closest('.tiptap').clientWidth;
    let final = initial;
    const move = e => { final = Math.round(Math.min(max, Math.max(64, initial + (e.clientX - startX) * (corner.includes('w') ? -1 : 1)))); setWidth(final); };
    const stop = () => { cleanup.current?.(); updateAttributes({ width: final }); setWidth(null); };
    cleanup.current = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
  }
  return <NodeViewWrapper id={'reference-'+node.attrs.referenceId} className={'image-node align-' + (node.attrs.align || 'left') + ' ' + (selected ? 'selected' : '')}>
    <figure className="image-figure" style={{width:width||node.attrs.width||480}} contentEditable={false}><span className="image-frame" ref={frame} style={{ width: width || node.attrs.width || 480 }} contentEditable={false}>
      <StyledImage attrs={node.attrs} alt={caption||node.attrs.alt||''}/>
      {['nw','ne','sw','se'].map(c => <button key={c} type="button" className={'resize-handle ' + c} aria-label={`Resize image ${c} corner`} onPointerDown={e => start(e,c)}/>)}
    </span>{caption&&<figcaption className="image-caption">Figure {figureNumber}: {caption}</figcaption>}</figure>
    {selected && <span className="image-controls" contentEditable={false}><label>Width <input aria-label="Image width" type="number" min="64" max="1600" value={node.attrs.width || 480} onChange={e => updateAttributes({ width: Math.max(64, Math.min(1600, Number(e.target.value))) })}/></label><label className="caption-control">Caption <input aria-label="Image caption" placeholder="Optional caption" maxLength={2000} value={node.attrs.caption || ''} onChange={e => updateAttributes({ caption: e.target.value })}/></label><label>Border <input aria-label="Image border width" type="number" min="0" max="20" value={node.attrs.borderWidth||0} onChange={e=>updateAttributes({borderWidth:Math.max(0,Math.min(20,+e.target.value))})}/>px</label><input aria-label="Image border colour" type="color" value={node.attrs.borderColor||'#718398'} onChange={e=>updateAttributes({borderColor:e.target.value})}/><label>Corners <input aria-label="Image corner radius" type="number" min="0" max="150" value={node.attrs.cornerRadius||0} onChange={e=>updateAttributes({cornerRadius:Math.max(0,Math.min(150,+e.target.value))})}/>px</label><button onClick={()=>setCropping(true)}>Crop…</button>{node.attrs.crop&&<button onClick={()=>updateAttributes({crop:null})}>Reset crop</button>}</span>}
    {cropping&&<CropDialog attrs={node.attrs} close={()=>setCropping(false)} save={crop=>updateAttributes({crop})}/>}
  </NodeViewWrapper>;
}
const ResizableImage = Image.extend({
  addAttributes() { return { ...this.parent?.(), ...Object.fromEntries(Object.entries({borderWidth:0,borderColor:'#718398',cornerRadius:0,crop:null}).map(([key,value])=>[key,{default:value,parseHTML:el=>{try{return JSON.parse(el.getAttribute('data-'+key))??value;}catch{return value;}},renderHTML:attrs=>({['data-'+key]:JSON.stringify(attrs[key])})}])), width: { default: 480 }, align: { default: 'left', parseHTML: element=>element.getAttribute('data-align')||'left', renderHTML: attributes=>({'data-align':attributes.align}) }, caption: { default: '', parseHTML: element=>element.getAttribute('data-caption')||'', renderHTML: attributes=>attributes.caption?{'data-caption':attributes.caption}:{} } }; },
  addNodeView() { return ReactNodeViewRenderer(ImageView); },
});

export function RichEditor({ body, label, onChange, onActive, upload, onError, figureOffset=0, onNavigate }) {
  const settings=useContext(SettingsContext);
  const nativeOrg=useContext(OrgDocumentContext);
  const latest = useRef({ onChange, onActive, upload, onError, onNavigate }); latest.current = { onChange, onActive, upload, onError, onNavigate };
  const [timestampPicker,setTimestampPicker]=useState(null);
  async function insertFiles(editor, files) {
    for (const file of files) {
      try { const src = await latest.current.upload(file); if (!editor.isDestroyed) editor.chain().focus().setImage({ src, alt: file.name === 'image.png' ? '' : file.name, width: 480 }).run(); }
      catch (e) { latest.current.onError(e.message); }
    }
  }
  async function pasteDesktopImage() {
    const file=await desktopClipboardImage();
    if(!file)return false;
    if(!editor.isDestroyed)await insertFiles(editor,[file]);
    return true;
  }
  const editor = useEditor({
    extensions: [EmacsKeys, StarterKit.configure({ codeBlock:false, bulletList:false, link:false }), BorgLink.configure({base:appBase,openOnClick:true,HTMLAttributes:{rel:'noopener noreferrer',target:'_blank',tabindex:'0'}}), TextStyle, Color, Highlight.configure({multicolor:true}), ReferenceAnchors, Equation, InlineEquation, DisplayMathInput, ...tableExtensions, BorgCodeBlock, TextAlign.configure({types:['heading','paragraph'],alignments:['left','center','right','justify'],defaultAlignment:'left'}), ResizableImage, ListDeleteBoundary, BorgBulletList, TaskList, TaskItem, Timestamp.configure({onEdit:setTimestampPicker}),DateHeading.configure({onEdit:setTimestampPicker})],
    content: body,
    nativeOrg,
    editorProps: {
      attributes: { 'aria-label': label, class: 'writing-area', spellcheck: 'true' },
      handleDOMEvents: {
        copy:(view,event)=>copyRichSelection(view,event,{resolveURL:assetURL,onError:message=>latest.current.onError(message)}),
        cut:(view,event)=>copyRichSelection(view,event,{resolveURL:assetURL,onError:message=>latest.current.onError(message)}),
      },
      handleKeyDown(view,event) {
        if(!nativeOrg||event.key!=='Enter'||event.isComposing||!editor.isActive('table'))return false;
        // Org has one line per table row. Avoid creating paragraphs inside cells.
        if(event.shiftKey)editor.commands.goToPreviousCell();
        else if(!editor.commands.goToNextCell()&&editor.can().addRowAfter()){
          const cell=view.state.selection.$from;
          for(let depth=cell.depth;depth>0;depth--){
            const parent=cell.node(depth);
            if(parent.type.name!=='table')continue;
            if(parent.childCount<500)editor.chain().addRowAfter().goToNextCell().run();
            break;
          }
        }
        return true;
      },
      handleClick(view, pos, event) {
        const anchor=event.target.closest?.('a');const link=linkedTarget(anchor?.getAttribute('data-borg-href')||anchor?.getAttribute('href'));
        if(link){event.preventDefault();latest.current.onNavigate?.(link.id,link.sectionId,link.targetId);return true;}return false;
      },
      handlePaste(view, event) {
        if(nativeOrg&&editor.isActive('table')){
          const value=event.clipboardData?.getData('text/plain');
          if(value)view.dispatch(view.state.tr.insertText(value.replace(/[\t\r\n]+/g,' ')));
          return true;
        }
        const files = pastedImageFiles(event.clipboardData);
        if (files.length) { event.preventDefault(); insertFiles(editor, files); return true; }
        // Some desktop clipboard providers expose a bitmap without a browser File.
        if(desktopMode&&!event.clipboardData?.getData('text/html')&&!event.clipboardData?.getData('text/plain')){
          event.preventDefault();pasteDesktopImage().catch(error=>latest.current.onError(error.message));return true;
        }
        return false;
      },
      handleDrop(view, event) {
        const files = [...(event.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/'));
        if (files.length) { event.preventDefault(); const pos = view.posAtCoords({ left: event.clientX, top: event.clientY }); if (pos) editor.commands.setTextSelection(pos.pos); insertFiles(editor, files); return true; } return false;
      },
      transformPasted: cleanPastedColours,
      transformPastedHTML(html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        doc.querySelectorAll('img').forEach(img => { if (!/^\/assets-local\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(img.getAttribute('src') || '')) { img.remove(); latest.current.onError('To paste a web image, use “Copy image” on the website, or save and drop the image here.'); } });
        return doc.body.innerHTML;
      },
    },
    onUpdate: ({ editor }) => latest.current.onChange(editor.getJSON()),
    onFocus: ({ editor }) => latest.current.onActive(editor),
  }, []);
  useEffect(()=>{if(editor)editor.storage.emacsKeys.enabled=desktopMode&&!!settings.emacs;},[editor,settings.emacs]);
  useEffect(() => () => { latest.current.onActive(old => old === editor ? null : old); }, [editor]);
  return <FigureOffsetContext.Provider value={figureOffset}><EditorContent editor={editor}/>{timestampPicker&&!timestampPicker.editor.isDestroyed&&<TimestampPicker {...timestampPicker} close={()=>setTimestampPicker(null)}/>}</FigureOffsetContext.Provider>;
}

export function Toolbar({ org=false, editor, upload, onError, documents=[], workspace={}, loadDocument }) {
  const [, redraw] = useState(0); const picker = useRef(); const [linkEditor,setLinkEditor]=useState(null);
  const [equationPicker,setEquationPicker]=useState(null);
  const [colourPicker,setColourPicker]=useState(null),[tableEditor,setTableEditor]=useState(null),[timestampPicker,setTimestampPicker]=useState(null);
  useEffect(() => { if (!editor) return; const fn = () => redraw(n => n+1); editor.on('transaction',fn); return () => { editor.off('transaction',fn); }; }, [editor]);
  const ready = editor && !editor.isDestroyed;
  const action = (label, Icon, command, active) => <button key={label} title={label} aria-label={label} disabled={!ready||(org&&editor.isActive('table')&&['bulletList','orderedList','taskList'].includes(active))} aria-pressed={ready && active ? editor.isActive(active) : undefined} onMouseDown={e=>e.preventDefault()} onClick={() => command(editor.chain().focus()).run()}><Icon size={18}/></button>;
  const align = value => { const chain=editor.chain().focus(); if(editor.isActive('image'))chain.updateAttributes('image',{align:value}).run();else chain.setTextAlign(value).run(); };
  const alignment = ready ? editor.isActive('image') ? editor.getAttributes('image').align||'left' : editor.isActive({textAlign:'center'})?'center':editor.isActive({textAlign:'right'})?'right':editor.isActive({textAlign:'justify'})?'justify':'left' : null;
  return <><div className="toolbar" role="toolbar" aria-label="Text formatting">
    {!org&&<><select aria-label="Text style" disabled={!ready} value={ready && editor.isActive('heading') ? 'h'+editor.getAttributes('heading').level : 'p'} onChange={e => e.target.value === 'p' ? editor.chain().focus().setParagraph().run() : editor.chain().focus().toggleHeading({level:Number(e.target.value.slice(1))}).run()}><option value="p">Normal text</option><option value="h2">Heading</option><option value="h3">Subheading</option></select><span className="divider"/></>}
    {action('Bold (Ctrl+B)',Bold,c=>c.toggleBold(),'bold')}{action('Italic (Ctrl+I)',Italic,c=>c.toggleItalic(),'italic')}{action('Underline (Ctrl+U)',Underline,c=>c.toggleUnderline(),'underline')}{action('Strikethrough',Strikethrough,c=>c.toggleStrike(),'strike')}<span className="divider"/>
    {!org&&<>{[['text','Text colour',Palette],['highlight','Highlight colour',Highlighter]].map(([kind,label,Icon])=><button key={kind} title={label} aria-label={label} aria-expanded={colourPicker?.kind===kind} disabled={!ready} onMouseDown={e=>e.preventDefault()} onClick={e=>setColourPicker(colourPicker?.kind===kind?null:{kind,anchor:e.currentTarget,editor})}><Icon size={18}/></button>)}<span className="divider"/>
    {[['left','Align left',AlignLeft],['center','Centre',AlignCenter],['right','Align right',AlignRight],['justify','Justify',AlignJustify]].map(([value,label,Icon])=><button key={value} aria-label={label} title={label} disabled={!ready||(value==='justify'&&editor.isActive('image'))} aria-pressed={alignment===value} onMouseDown={e=>e.preventDefault()} onClick={()=>align(value)}><Icon size={18}/></button>)}<span className="divider"/>
    </>}
    {action('Bullet list',List,c=>c.toggleBulletList(),'bulletList')}{action('Numbered list',ListOrdered,c=>c.toggleOrderedList(),'orderedList')}{action('Checklist',ListChecks,c=>c.toggleTaskList(),'taskList')}{!org&&<><button aria-label="Insert timestamp (Ctrl+;)" title="Choose a timestamp; Ctrl+; inserts today" disabled={!ready} onMouseDown={e=>e.preventDefault()} onClick={e=>setTimestampPicker({editor,anchor:e.currentTarget,pos:['timestamp','dateHeading'].includes(editor.state.selection.node?.type.name)?editor.state.selection.from:undefined})}><CalendarPlus size={18}/></button>{action('Quote',Quote,c=>c.toggleBlockquote(),'blockquote')}{action('Code block',Code,c=>c.toggleCodeBlock(),'codeBlock')}</>}<span className="divider"/>
    <button aria-label="Add link" title="Add link (Ctrl+K)" disabled={!ready} onMouseDown={e=>e.preventDefault()} onClick={()=>setLinkEditor(editor)}><Link size={18}/></button>
    {!org&&<button aria-label="Insert image" title="Insert image" disabled={!ready} onMouseDown={e=>e.preventDefault()} onClick={()=>picker.current.click()}><ImagePlus size={18}/></button>}
    <button aria-label={ready&&editor.isActive('table')?'Table options':'Insert table'} title={ready&&editor.isActive('table')?'Table options':'Insert table'} disabled={!ready} onMouseDown={e=>e.preventDefault()} onClick={()=>setTableEditor(editor)}><Table2 size={18}/></button>
    <button aria-label="Insert equation" aria-haspopup="dialog" aria-expanded={!!equationPicker} title="Insert LaTeX equation" disabled={!ready||editor.isActive('codeBlock')} onMouseDown={e=>e.preventDefault()} onClick={e=>setEquationPicker(equationPicker?null:{editor,anchor:e.currentTarget})}><Sigma size={18}/></button>
    {!org&&action('Horizontal line',Minus,c=>c.setHorizontalRule())}<span className="divider"/>{action('Undo text edit',Undo2,c=>c.undo())}{action('Redo text edit',Redo2,c=>c.redo())}
    <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" multiple onChange={async e=>{ const target = editor; for (const file of e.target.files) { try { const src = await upload(file); if (!target.isDestroyed) target.chain().focus().setImage({src,alt:file.name,width:480}).run(); } catch(err) { onError(err.message); } } e.target.value=''; }}/>
    <span className="toolbar-hint">{org?'Edit advanced Org syntax in Source.':'Make room for your ideas.'}</span>
  </div>{linkEditor&&!linkEditor.isDestroyed&&<LinkDialog editor={linkEditor} documents={documents} workspace={workspace} loadDocument={loadDocument} close={()=>setLinkEditor(null)}/>}
  {equationPicker&&!equationPicker.editor.isDestroyed&&<EquationPicker {...equationPicker} close={()=>setEquationPicker(null)}/>}
  {colourPicker&&!colourPicker.editor.isDestroyed&&<ColourPicker {...colourPicker} close={()=>setColourPicker(null)}/>}
  {timestampPicker&&!timestampPicker.editor.isDestroyed&&<TimestampPicker {...timestampPicker} close={()=>setTimestampPicker(null)}/>}
  {tableEditor&&!tableEditor.isDestroyed&&<TableDialog editor={tableEditor} close={()=>setTableEditor(null)}/>}
  </>;
}
