import React, { useState } from 'react';
import { X, Upload, FileText, ImagePlus, Check } from 'lucide-react';
import {zipSync} from 'fflate';
export function ImportDialog({ close, upload, create, importZip }) {
  const [files,setFiles]=useState([]),[assets,setAssets]=useState([]),[report,setReport]=useState([]),[busy,setBusy]=useState(false);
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
    finally{setBusy(false);setFiles([]);}
  }
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close();}}><div className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><button className="modal-close" aria-label="Close import" disabled={busy} onClick={close}><X/></button><div className="eyebrow">BRING YOUR NOTES WITH YOU</div><h2 id="import-title">Assimilate old ideas</h2><p>Import Org mode or Borg documents, or a ZIP containing them and their images. Existing documents are kept; imports get new filenames when needed.</p><label className="import-picker"><FileText size={19}/>Choose .org, .borg, or .zip files<input type="file" multiple accept=".org,.borg,.zip" disabled={busy} onChange={e=>setFiles([...e.target.files])}/></label>{files.length>0&&<p className="import-selection">{files.map(f=>f.name).join(', ')}</p>}<h3>Include your images <span>(optional)</span></h3><p>Select the images linked by your Org files, or select a folder containing your Org files and their images. PNG, JPEG, GIF, and WebP are supported.</p><label className="import-picker"><ImagePlus size={18}/>Choose images<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple disabled={busy} onChange={e=>setAssets([...e.target.files])}/></label><label className="import-picker">Or choose a folder<input type="file" webkitdirectory="" multiple disabled={busy} onChange={e=>{const selected=[...e.target.files];setAssets(selected.filter(f=>/\.(png|jpe?g|gif|webp)$/i.test(f.name)));setFiles(selected.filter(f=>/\.(org|borg)$/i.test(f.name)));}}/></label>{assets.length>0&&<p className="import-selection">{assets.length} image files selected</p>}<p className="import-detail">Headings, tasks, priorities, dates, tags, lists, links, and basic formatting are converted. Tables become editable tables. Checklists, note timestamps, and supported repeat schedules are converted. Links between selected documents are resolved together. Planning dates use calendar days; unsupported content stays visible as text.</p>{report.map((r,i)=><div className={'import-report '+(r.ok?'success':'failed')} key={i}><strong>{r.ok?<Check size={15}/>:<X size={15}/>} {r.name}: {r.ok?'imported':'not imported'}</strong>{r.warnings.map((w,j)=><p key={j}>{w}</p>)}</div>)}<button className="primary" disabled={busy||!files.length} onClick={run}><Upload size={16}/> {busy?'Importing…':`Import ${files.length||''} document${files.length===1?'':'s'}`}</button></div></div>;
}
