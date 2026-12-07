import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { shadeTable, shadingCells } from './table-shading.mjs';

const colours = [['Blue','#cfe9ff'],['Mint','#c9efdd'],['Yellow','#fff2a8'],['Peach','#ffe2c1'],['Pink','#ffd4e2'],['Lavender','#e4d8ff'],['Grey','#e4e9ef'],['White','#ffffff']];
export function TableShadingControls({editor,onApply}) {
  const [scope,setScope] = useState('cells'), [custom,setCustom] = useState('#cfe9ff'), customInput = useRef();
  const cells = shadingCells(editor.state,scope), current = cells.length && cells.every(c => c.node.attrs.backgroundColor === cells[0].node.attrs.backgroundColor) ? cells[0].node.attrs.backgroundColor : null;
  function apply(colour) { if (!editor.isDestroyed) { editor.commands.command(shadeTable(scope,colour)); onApply?.(); } }
  return <fieldset className="table-shading-controls"><legend>Cell shading</legend>
    <label>Apply to<select aria-label="Shading target" value={scope} onChange={e => setScope(e.target.value)}><option value="cells">Selected cells</option><option value="rows">Selected rows</option><option value="columns">Selected columns</option><option value="table">Whole table</option></select></label>
    <div className="colour-swatches">{colours.map(([name,value]) => <button type="button" key={value} title={name} aria-label={name+' cell shading'} aria-pressed={current===value} style={{backgroundColor:value}} disabled={!cells.length} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(value)}/>)}</div>
    <div className="custom-colour"><label>Custom<input ref={customInput} type="color" aria-label="Custom cell shading" value={custom} onInput={e=>setCustom(e.target.value)} onChange={e=>setCustom(e.target.value)}/></label><button type="button" disabled={!cells.length} onClick={()=>apply(customInput.current.value)}>Apply colour</button></div>
    <div className="table-shading-footer"><button type="button" className="reset-colour" disabled={!cells.length} onClick={()=>apply('transparent')}>No shading</button><span>{cells.length} cell{cells.length===1?'':'s'}</span></div>
  </fieldset>;
}

export function TableShadingPicker({editor,position,close}) {
  const root = useRef();
  useLayoutEffect(()=>{
    const el=root.current,rect=el.getBoundingClientRect();
    el.style.left=Math.max(8,Math.min(position.x,window.innerWidth-rect.width-8))+'px';
    el.style.top=Math.max(8,Math.min(position.y,window.innerHeight-rect.height-8))+'px';
    el.querySelector('select')?.focus({preventScroll:true});
  },[position]);
  useEffect(()=>{
    const outside=e=>{if(!root.current?.contains(e.target))close();};
    document.addEventListener('pointerdown',outside,true);window.addEventListener('resize',close);
    return()=>{document.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',close);};
  },[close]);
  return createPortal(<div ref={root} role="dialog" aria-label="Cell shading" className="table-shading-picker" style={{left:position.x,top:position.y}} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close();editor.commands.focus();}}}>
    <button type="button" className="shading-close" aria-label="Close cell shading" onClick={close}><X size={15}/></button>
    <TableShadingControls editor={editor} onApply={()=>{close();editor.commands.focus();}}/>
  </div>,document.body);
}
