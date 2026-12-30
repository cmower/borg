import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FolderOpen,ArrowRight,ShieldCheck,RotateCcw,ArrowLeft} from 'lucide-react';
import {connection} from './connection.mjs';
import {closeLibrary,openLibrary} from './api.mjs';
import {appBase} from '../client.mjs';
import './web.css';

const page = document.documentElement.dataset.borgPage;

function Demo({App}) {
  const [ready,setReady] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    (async () => {
      const {demoLibrary} = await import('./demo.mjs');
      const {root, locks} = demoLibrary();
      await openLibrary(root, {locks});
      setReady(true);
    })().catch(() => setError('Could not start the demo. Please reload this page in an up-to-date browser.'));
    const restore = event => { if (event.persisted) location.reload(); };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  return <>
    <nav className="demo-bar" aria-label="Demo controls">
      <a href="/"><ArrowLeft size={15}/> Home</a>
      <span><strong>Demo</strong> · Edits reset on reload</span>
      <button onClick={() => { if (confirm('Reset the demo? Any edits to this sample library will be lost.')) location.reload(); }}>
        <RotateCcw size={14}/> Reset
      </button>
      <a href="/open/">Open Borg <ArrowRight size={15}/></a>
    </nav>
    {ready ? <App demo/> : <p className="demo-loading" role="status">{error || 'Opening sample documents…'}</p>}
  </>;
}

function BrowserStart({App}) {
  const supported=window.isSecureContext&&!!window.showDirectoryPicker&&!!navigator.locks&&!!window.indexedDB;
  const [handle,setHandle]=useState(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(supported),[error,setError]=useState('');
  async function connect(folder,remember=false) {
    setBusy(true);setError('');
    try {await openLibrary(folder);if(remember)await connection('set',folder);setHandle(folder);setReady(true);}
    catch(e){closeLibrary();setError(e.message);}finally{setBusy(false);}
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
    closeLibrary();setReady(false);setError('');window.history.replaceState(null,'',appBase);
  }
  if(ready)return <App disconnect={disconnect}/>;
  return <main className="web-welcome"><div className="web-welcome-card">
    {page === 'open' && <div className="web-links"><a href="/"><ArrowLeft size={15}/> Home</a><a href="/demo/">Try the demo <ArrowRight size={15}/></a></div>}
    <img className="web-logo" src={appBase+'borg.svg'} alt="Borg"/>
    <h1>Welcome aborg!</h1>
    {supported?<>
      <p>Choose your Borg folder or start with an empty one. Borg will save your notes directly in that folder.</p>
      {error&&<p className="web-error" role="alert">{error}</p>}
      {busy?<p role="status">Opening your local library…</p>:<div className="web-connect-actions">
        {handle&&<button className="primary" onClick={reconnect}><ArrowRight size={18}/>Reconnect to {handle.name}</button>}
        <button className={handle?'':'primary'} onClick={choose}><FolderOpen size={18}/>{handle?'Choose another folder':'Choose Borg folder'}</button>
        {handle&&<button onClick={()=>disconnect(true).catch(e=>setError(e.message))}>Forget this folder</button>}
      </div>}
      <div className="web-privacy">
        <ShieldCheck size={19} aria-hidden="true"/>
        <div>
          <p>Borg doesn’t upload your files or collect usage data.</p>
          <p>Your browser remembers your folder and may ask for permission again.{page === 'open' && <> <a href="/privacy/">Privacy details</a></>}</p>
        </div>
      </div>
    </>:<div className="web-unsupported"><h2>Open Borg in desktop Chrome or Edge</h2><p>This edition needs a secure HTTPS website (or localhost) and a browser that can read and edit a selected local folder. You can also use the installed Borg app with your usual browser.</p></div>}
  </div></main>;
}
export function start(App){
  const Start = page === 'demo' ? Demo : BrowserStart;
  createRoot(document.getElementById('root')).render(<Start App={App}/>);
}
