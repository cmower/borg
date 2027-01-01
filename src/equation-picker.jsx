import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {MathPreview} from './rich-blocks';
import {EquationTypes} from './equation-types';

// Keep the draft outside the document until Insert. Dismissing the picker
// shouldn't delete a selection or leave an empty equation in an Org file.
export function EquationPicker({editor, anchor, close}) {
  const panel=useRef(), input=useRef();
  const [selection]=useState(()=>editor.state.selection);
  const {from,to,$from,$to}=selection;
  const [latex,setLatex]=useState(()=>selection.empty?'E = mc^2':editor.state.doc.textBetween(from,to,'\n'));
  const canDisplay=!editor.options.nativeOrg || ($from.depth===1 && $to.depth===1);
  const [display,setDisplay]=useState(()=>canDisplay&&/[\r\n]/.test(latex.trim()));
  const [numbered,setNumbered]=useState(false);
  const value=latex.trim();
  const invalid=!display&&/[\r\n]/.test(value);
  // The example is ready to insert. Typing replaces it in one keystroke.
  useLayoutEffect(()=>{if(selection.empty)input.current.select();},[selection]);
  useEffect(()=>{
    const dismiss=e=>{if(!panel.current?.contains(e.target)&&!anchor.contains(e.target))close();};
    const escape=e=>{if(e.key==='Escape'){e.preventDefault();close();anchor.focus();}};
    document.addEventListener('pointerdown',dismiss);
    window.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',dismiss);window.removeEventListener('keydown',escape);};
  },[anchor,close]);
  function insert(event) {
    event.preventDefault();
    if(!value||invalid||editor.isDestroyed)return;
    const attrs={latex:value,referenceId:crypto.randomUUID()};
    if(display)attrs.numbered=numbered;
    editor.chain().focus().insertContentAt({from,to},{type:display?'equation':'inlineEquation',attrs}).run();
    close();
  }
  const box=anchor.getBoundingClientRect();
  return createPortal(<form ref={panel} role="dialog" aria-label="Insert equation" className="equation-picker"
    style={{left:Math.max(8,Math.min(box.left,innerWidth-368)),top:Math.max(8,Math.min(box.bottom+6,innerHeight-310))}}
    onSubmit={insert}>
    <EquationTypes display={display} displayHint={!canDisplay && 'Use a paragraph outside the table or list'}
      onChange={value=>{setDisplay(value);input.current.focus();}}/>
    <textarea ref={input} autoFocus aria-label="LaTeX expression" spellCheck={false} rows={display?3:2} maxLength={20000} placeholder="Type a LaTeX expression…" value={latex}
      onChange={e=>setLatex(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&(!display||e.ctrlKey||e.metaKey)){e.stopPropagation();insert(e);}}}/>
    {invalid?<small>Use a single line for inline maths.</small>:value&&<div className="equation-picker-preview"><MathPreview latex={value} display={display}/></div>}
    <div className="equation-picker-actions">
      {display&&<label className="equation-number-option"><input type="checkbox" checked={numbered} onChange={e=>setNumbered(e.target.checked)}/>Number equation</label>}
      <button type="submit" className="primary" disabled={!value||invalid}>Insert</button>
    </div>
  </form>,document.body);
}
