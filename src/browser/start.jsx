import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FolderOpen,ArrowRight,ShieldCheck,RotateCcw,ArrowLeft,BookOpen,Upload} from 'lucide-react';
import {connection,browserDirectory,storageMode} from './connection.mjs';
import {closeLibrary,openLibrary,pickRoot} from './api.mjs';
import {forgetLibrary} from './connections.mjs';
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
      <a href="/#home"><ArrowLeft size={15}/> Home</a>
      <span><strong>Demo</strong> · Edits reset on reload</span>
      <button onClick={() => { if (confirm('Reset the demo? Any edits to this sample library will be lost.')) location.reload(); }}>
        <RotateCcw size={14}/> Reset
      </button>
      <a href="/open/">Open Borg <ArrowRight size={15}/></a>
    </nav>
    {ready ? <App demo/> : <p className="demo-loading" role="status">{error || 'Opening sample documents…'}</p>}
  </>;
}

function Welcome({children}) {
  return <main className="web-welcome"><div className="web-welcome-card">
    {page === 'open' && <div className="web-links"><a href="/#home"><ArrowLeft size={15}/> Home</a><a href="/demo/">Try the demo <ArrowRight size={15}/></a></div>}
    <img className="web-logo" src={appBase+'borg.svg'} alt="Borg"/>
    <h1>Welcome aborg!</h1>
    {children}
  </div></main>;
}

function BrowserLibrary({App}) {
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(true);
  const [error,setError]=useState(''),[importing,setImporting]=useState(false);
  async function open(create, showImport=false) {
    setBusy(true);
    setError('');
    try {
      const folder=await browserDirectory(navigator.storage,create);
      if (!folder) return;
      await openLibrary(folder,{mode:'browser'});
      setImporting(showImport);
      setReady(true);
    } catch {
      closeLibrary();
      setError('Borg could not open browser storage. Check free space and site permissions, then try a normal browsing window.');
    } finally { setBusy(false); }
  }
  useEffect(()=>{open(false);},[]);
  function close() {
    closeLibrary();
    setReady(false);
    window.history.replaceState(null,'',appBase);
  }
  if(ready)return <App browserLibrary startImport={importing} disconnect={close}/>;
  if(busy)return <main className="web-welcome" role="status">Opening your library…</main>;
  return <Welcome>
    <p>Keep your notes in this browser on this device. Borg saves edits here automatically. Imported files stay unchanged.</p>
    {error&&<p className="web-error" role="alert">{error}</p>}
    <div className="web-connect-actions">
      <button className="primary" onClick={()=>open(true)}><BookOpen size={18}/>Open browser library</button>
      <button onClick={()=>open(true,true)}><Upload size={18}/>Import files</button>
    </div>
    <div className="web-privacy">
      <ShieldCheck size={19} aria-hidden="true"/>
      <div>
        <p>Borg doesn’t upload your files or collect usage data.</p>
        <p>Use <strong>Export</strong> → <strong>Download library ZIP</strong> for backups. Clearing site data or ending a private session can erase this library.{page === 'open' && <> <a href="/privacy/">Privacy details</a></>}</p>
      </div>
    </div>
  </Welcome>;
}

function FolderLibrary({App}) {
  const [handle,setHandle]=useState(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState('');
  async function connect(folder,remember=false) {
    setBusy(true);setError('');
    try {await openLibrary(folder,{mode:'folder'});if(remember)await connection('set',folder);setHandle(folder);setReady(true);}
    catch(e){closeLibrary();setError(e.message);}finally{setBusy(false);}
  }
  useEffect(()=>{let alive=true;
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
    if(forget){
      if(!window.confirm('Forget this folder and its linked locations? Your files stay on disk. You will lose access to drafts, history and Trash saved only in this browser for this folder.'))return;
      await forgetLibrary(handle);
      setHandle(null);
    }
    closeLibrary();setReady(false);setError('');window.history.replaceState(null,'',appBase);
  }
  if(ready)return <App disconnect={disconnect} pickRoot={pickRoot}/>;
  if(busy)return <main className="web-welcome" role="status">Opening your local library…</main>;
  return <Welcome>
      <p>Choose a folder with .borg or .org files, or start with an empty one. Borg saves your edits directly to those files.</p>
      {error&&<p className="web-error" role="alert">{error}</p>}
      <div className="web-connect-actions">
        {handle&&<button className="primary" onClick={reconnect}><ArrowRight size={18}/>Reconnect to {handle.name}</button>}
        <button className={handle?'':'primary'} onClick={choose}><FolderOpen size={18}/>{handle?'Choose another folder':'Choose folder'}</button>
        {handle&&<button onClick={()=>disconnect(true).catch(e=>setError(e.message))}>Forget this folder</button>}
      </div>
      <div className="web-privacy">
        <ShieldCheck size={19} aria-hidden="true"/>
        <div>
          <p>Borg doesn’t upload your files or collect usage data.</p>
          <p>Your browser remembers your folder and may ask for permission again.{page === 'open' && <> <a href="/privacy/">Privacy details</a></>}</p>
        </div>
      </div>
  </Welcome>;
}

function BrowserStart({App}) {
  const mode=storageMode(window);
  if(mode==='folder')return <FolderLibrary App={App}/>;
  if(mode==='browser')return <BrowserLibrary App={App}/>;
  return <Welcome><div className="web-unsupported"><h2>Local storage unavailable</h2><p>Open this site over HTTPS or localhost in a current version of Firefox, Chrome or Edge. You can also use the installed Borg app.</p></div></Welcome>;
}
export function start(App){
  const Start = page === 'demo' ? Demo : BrowserStart;
  createRoot(document.getElementById('root')).render(<Start App={App}/>);
}
