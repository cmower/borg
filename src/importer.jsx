import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, FileArchive, Files, FileText, FolderOpen, ImagePlus, Upload, X } from 'lucide-react';
import {zipSync} from 'fflate';

function TransferDialog({ title, action, busy, close, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  function cycleFocus(event) {
    if (event.key !== 'Tab') return;
    const buttons = ref.current.querySelectorAll('button:enabled');
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (!first || !ref.current.contains(document.activeElement) ||
        document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }
  return <dialog ref={ref} className="library-transfer" role="dialog" aria-modal="true" aria-labelledby="transfer-title"
    onKeyDown={cycleFocus}
    onCancel={e=>{e.preventDefault();if(!busy)close();}}
    onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}}>
    <div className="transfer-content">
      <h2 id="transfer-title">{title}</h2>
      {children}
      <button type="button" className="transfer-close" aria-label={'Close '+action} disabled={busy} onClick={close}><X size={19}/></button>
    </div>
  </dialog>;
}

function Choice({ icon: Icon, label, children, disabled, onClick }) {
  const description = useId();
  return <button type="button" className="transfer-choice" aria-label={label} aria-describedby={description} disabled={disabled} onClick={onClick}>
    <Icon size={20} aria-hidden="true"/>
    <span><strong>{label}</strong><small id={description}>{children}</small></span>
    <ChevronRight size={16} aria-hidden="true"/>
  </button>;
}

function Picker({ directory, accept, select, ...choice }) {
  const input = useRef(null);
  return <>
    <Choice {...choice} onClick={()=>input.current.click()}/>
    <input ref={input} type="file" hidden multiple accept={accept} webkitdirectory={directory ? '' : undefined}
      disabled={choice.disabled} onChange={e=>{
        const selection = [...e.target.files];
        e.target.value = '';
        if(selection.length)select(selection);
      }}/>
  </>;
}

export function LibraryExportDialog({ close, download, busy }) {
  const [error,setError] = useState('');
  async function save(org) {
    setError('');
    try { await download(org); close(); }
    catch(e) { setError(e.message || 'Could not download the library.'); }
  }
  return <TransferDialog title="Export library" action="export" busy={busy} close={close}>
    <p className="small muted">Includes the main folder and its subfolders. Separately connected folders stay out of the ZIP.</p>
    <Choice icon={FileArchive} label="Download library ZIP" disabled={busy} onClick={()=>save(false)}>
      Keep .borg and .org files, folders, pins and order.
    </Choice>
    <Choice icon={FileText} label="Export library as .org (ZIP)" disabled={busy} onClick={()=>save(true)}>
      Open a copy in Emacs with links between documents.
    </Choice>
    <p>Both include archived notes and available images. Trash and earlier revisions stay on this device.</p>
    {busy&&<p role="status">Preparing ZIP…</p>}
    {error&&<p role="alert">{error}</p>}
  </TransferDialog>;
}

const isDocument = file => /\.(org|borg)$/i.test(file.name);
const isImage = file => /\.(png|jpe?g|gif|webp)$/i.test(file.name);

export function ImportDialog({ close, importZip }) {
  const [files,setFiles]=useState([]),[assets,setAssets]=useState([]),[report,setReport]=useState([]),[busy,setBusy]=useState(false);
  const [folder,setFolder]=useState(false);
  function choose(selection, directory=false) {
    const documents=selection.filter(f=>isDocument(f)||(!directory&&/\.zip$/i.test(f.name)));
    setFolder(directory);
    setFiles(documents);
    setAssets(directory&&documents.length ? selection.filter(isImage) : []);
    setReport(documents.length ? [] : [{name:'Selection',ok:false,warnings:[
      directory ? 'No .org or .borg files found in this folder.' : 'Choose .org, .borg or .zip files.'
    ]}]);
  }
  async function run(){
    setBusy(true);const results=[];
    try {
      const documents=files.filter(f=>!/\.zip$/i.test(f.name));
      if(documents.length){
        const entries=Object.create(null);let total=0;
        for(const file of [...documents,...assets]){
          if(file.size>12*1024*1024)throw new Error(file.name+' exceeds 12 MB.');
          total+=file.size;if(total>256*1024*1024)throw new Error('Import exceeds 256 MB. Split it into smaller batches.');
          const name=file.webkitRelativePath||file.name;if(Object.hasOwn(entries,name))throw new Error('Two files have the same path: '+name);
          entries[name]=new Uint8Array(await file.arrayBuffer());
        }
        const packed=zipSync(entries);if(packed.length>64*1024*1024)throw new Error('Import ZIP exceeds 64 MB. Split it into smaller batches.');
        results.push(...await importZip(new Blob([packed],{type:'application/zip'})));setReport([...results]);
      }
      for(const file of files.filter(f=>/\.zip$/i.test(f.name))){
        try{if(file.size>64*1024*1024)throw new Error('ZIP exceeds 64 MB.');results.push(...await importZip(file));}
        catch(e){results.push({name:file.name,ok:false,warnings:[e.message]});}setReport([...results]);
      }
    }catch(e){results.push({name:'Import',ok:false,warnings:[e.message]});setReport(results);}
    finally{setBusy(false);setFiles([]);setAssets([]);}
  }
  return <TransferDialog title="Assimilate old ideas" action="import" busy={busy} close={close}>
    <Picker icon={Files} label="Choose files" accept=".org,.borg,.zip" disabled={busy} select={choose}>
      Open .org, .borg or ZIP files, including backups.
    </Picker>
    <Picker icon={FolderOpen} label="Choose a folder" directory disabled={busy} select={files=>choose(files,true)}>
      Import .org and .borg files with their images.
    </Picker>
    {!folder&&files.some(isDocument)&&<Picker icon={ImagePlus} label="Choose images" accept="image/png,image/jpeg,image/gif,image/webp" disabled={busy} select={setAssets}>
      Optionally add linked PNG, JPEG, GIF or WebP files.
    </Picker>}
    <p>Imports create local copies. Your existing documents stay unchanged.</p>
    {files.length>0&&<div className="transfer-selection">
      <span role="status">{files.length===1?files[0].name:files.length+' files selected'}
        {assets.length>0&&(' · '+assets.length+(assets.length===1?' image':' images'))}
      </span>
      <button type="button" className="primary" disabled={busy} onClick={run}>
        <Upload size={16}/>{busy?'Importing…':'Import'}
      </button>
    </div>}
    <div aria-live="polite" className="transfer-results">
      {report.map((r,i)=><div className={r.ok?'success':'failed'} key={i}>
        <strong>{r.ok?<Check size={15}/>:<X size={15}/>} {r.name} · {r.ok?'Imported':'Not imported'}</strong>
        {r.warnings.map((warning,j)=><p key={j}>{warning}</p>)}
      </div>)}
    </div>
  </TransferDialog>;
}
