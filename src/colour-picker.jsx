import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
const ink = [['Ink','#263b53'],['Blue','#287fc1'],['Sky','#5b9bd5'],['Teal','#087f8c'],['Green','#278052'],['Purple','#7b4eb3'],['Rose','#c43a69'],['Red','#c63d3d'],['Orange','#b56912'],['Grey','#707b8b'],['Black','#111111'],['White','#ffffff']];
const paper = [['Yellow','#fff2a8'],['Blue','#cfe9ff'],['Mint','#c9efdd'],['Pink','#ffd4e2'],['Lavender','#e4d8ff'],['Peach','#ffe2c1'],['Grey','#e4e9ef'],['White','#ffffff']];
export function ColourPicker({ editor, kind, anchor, close }) {
  const ref = useRef(), selection = useRef({ from: editor.state.selection.from, to: editor.state.selection.to }), [colour, setColour] = useState(kind === 'text' ? '#287fc1' : '#fff2a8');
  useEffect(() => {
    const dismiss = e => { if (!ref.current?.contains(e.target) && !anchor.contains(e.target)) close(); };
    const key = e => { if (e.key === 'Escape') { close(); anchor.focus(); } };
    document.addEventListener('pointerdown', dismiss); window.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', dismiss); window.removeEventListener('keydown', key); };
  }, [anchor, close]);
  function apply(value) {
    if (!editor.isDestroyed) {
      const chain = editor.chain().focus().setTextSelection(selection.current);
      if (kind === 'text') value ? chain.setColor(value).run() : chain.unsetColor().run();
      else value ? chain.setHighlight({ color: value }).run() : chain.unsetHighlight().run();
    }
    close();
  }
  const box = anchor.getBoundingClientRect();
  return createPortal(<div className="colour-picker" ref={ref} role="dialog" aria-label={kind === 'text' ? 'Text colour' : 'Highlight colour'} style={{ left: Math.max(8, Math.min(box.left, innerWidth - 260)), top: Math.min(box.bottom + 6, innerHeight - 260) }}>
    <strong>{kind === 'text' ? 'Text colour' : 'Highlight colour'}</strong><div className="colour-swatches">{(kind === 'text' ? ink : paper).map(([label,value]) => <button key={value} type="button" title={label} aria-label={label + ' ' + (kind === 'text' ? 'text' : 'highlight')} style={{ backgroundColor: value }} onMouseDown={e => e.preventDefault()} onClick={() => apply(value)}/>)}</div>
    <div className="custom-colour"><label>Custom<input type="color" aria-label="Custom colour" value={colour} onChange={e => setColour(e.target.value)}/></label><button onClick={() => apply(colour)}>Apply</button></div><button className="reset-colour" onClick={() => apply(null)}>{kind === 'text' ? 'Default text colour' : 'Remove highlight'}</button>
  </div>, document.body);
}
