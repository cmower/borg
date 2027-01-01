import React from 'react';
import './equation-picker.css';

export function EquationTypes({display, onChange, inlineHint, displayHint}) {
  return <span className="equation-types" role="group" aria-label="Equation type">
    <button type="button" aria-pressed={!display} disabled={!!inlineHint} title={inlineHint || 'Place within the text'} onClick={()=>onChange(false)}><code>$x$</code> Inline</button>
    <button type="button" aria-pressed={display} disabled={!!displayHint} title={displayHint || 'Place on its own line'} onClick={()=>onChange(true)}><code>\[x\]</code> Display</button>
  </span>;
}
