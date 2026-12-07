import React,{useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';

export function PythonInterpreterDialog({api,close,selected}){
  const [path,setPath]=useState(''),[makeDefault,setMakeDefault]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event){event.preventDefault();setBusy(true);setError('');try{const caps=await api('/api/code/python',{method:'POST',body:JSON.stringify({path,makeDefault})});selected(caps,caps.selectedInterpreter);close();}catch(e){setError(e.message);}finally{setBusy(false);}}
  return createPortal(<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}}><form className="modal interpreter-dialog" role="dialog" aria-modal="true" aria-labelledby="interpreter-title" onSubmit={submit} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close();}}>
    <button type="button" className="modal-close" aria-label="Close interpreter dialog" disabled={busy} onClick={close}><X/></button><h2 id="interpreter-title">Choose a Python environment</h2>
    <p>Enter the full path to its Python executable. Borg checks its version before adding it to the list.</p>
    <label>Interpreter path<input autoFocus disabled={busy} value={path} onChange={e=>setPath(e.target.value)} placeholder="C:\envs\project\Scripts\python.exe" maxLength={2000}/></label>
    <p className="interpreter-examples">For Conda, choose the environment’s python.exe. For a virtual environment, choose Scripts\python.exe on Windows or bin/python on Linux/macOS.</p>
    <label className="interpreter-default"><input type="checkbox" disabled={busy} checked={makeDefault} onChange={e=>setMakeDefault(e.target.checked)}/>Use as the default for new blocks</label>
    {error&&<p className="dialog-error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy||!path.trim()}>{busy?'Checking…':'Add & select'}</button></div>
  </form></div>,document.body);
}
