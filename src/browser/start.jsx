import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FolderOpen,ArrowRight,ShieldCheck} from 'lucide-react';
import {connection} from './connection.mjs';
import {openLibrary} from './api.mjs';
import {appBase,resetLibrary} from '../client.mjs';
import './web.css';

function BrowserStart({App}) {
  const supported=window.isSecureContext&&!!window.showDirectoryPicker&&!!navigator.locks&&!!window.indexedDB;
  const [handle,setHandle]=useState(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(supported),[error,setError]=useState('');
  async function connect(folder,remember=false) {
    setBusy(true);setError('');
    try {await openLibrary(folder);if(remember)await connection('set',folder);setHandle(folder);setReady(true);}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  useEffect(()=>{if(!supported)return;let alive=true;
    (async()=>{try {const saved=await connection('get');if(!alive)return;setHandle(saved||null);if(saved&&await saved.queryPermission({mode:'readwrite'})==='granted')await connect(saved);else setBusy(false);}catch(e){if(alive){setError('Could not restore the folder connection. Choose your folder again.');setBusy(false);}}})();
    return()=>{alive=false;};
  },[]);
  async function choose() {
    try {const picked=await window.showDirectoryPicker({id:'borg-library',mode:'readwrite',startIn:'documents'});await connect(picked,true);}
    catch(e){if(e.name!=='AbortError')setError(e.message);}
  }
  async function reconnect() {
    try {if(await handle.requestPermission({mode:'readwrite'})==='granted')await connect(handle);else setError('Allow folder access to open your library.');}catch(e){setError(e.message);}
  }
  async function disconnect(forget=false) {
    if(forget){await connection('delete');setHandle(null);}
    resetLibrary();setReady(false);setError('');window.history.replaceState(null,'',appBase);
  }
  if(ready)return <App disconnect={disconnect}/>;
  return <main className="web-welcome"><div className="web-welcome-card">
    <img className="web-logo" src={appBase+'borg.svg'} alt="Borg"/>
    <div className="eyebrow">BROWSER ORG</div><h1>Welcome aborg<span>!</span></h1>
    <p className="web-intro">Your notes. Your computer. A little more collective thinking.</p>
    {supported?<>
      <p>Choose a folder for your <strong>.borg</strong> files. Use your existing Borg folder, or an empty folder to start fresh. Edits save directly into that folder.</p>
      {error&&<p className="web-error" role="alert">{error}</p>}
      {busy?<p role="status">Opening your local library…</p>:<div className="web-connect-actions">
        {handle&&<button className="primary" onClick={reconnect}><ArrowRight size={18}/>Reconnect to {handle.name}</button>}
        <button className={handle?'':'primary'} onClick={choose}><FolderOpen size={18}/>{handle?'Choose another folder':'Choose Borg folder'}</button>
        {handle&&<button onClick={()=>disconnect(true).catch(e=>setError(e.message))}>Forget this folder</button>}
      </div>}
      <div className="web-privacy"><ShieldCheck size={23}/><p>Files stay on your computer. No accounts, uploads, or analytics. This browser remembers only your folder connection; it may ask you to allow access again.</p></div>
      <p className="web-footnote">Close the tab when you’re finished. Wait for “Saved locally” first. Code execution is available in the installed app.</p>
    </>:<div className="web-unsupported"><h2>Open Borg in desktop Chrome or Edge</h2><p>This edition needs a secure HTTPS website (or localhost) and a browser that can read and edit a selected local folder. You can also use the installed Borg app with your usual browser.</p></div>}
  </div></main>;
}
export function start(App){createRoot(document.getElementById('root')).render(<BrowserStart App={App}/>);}
