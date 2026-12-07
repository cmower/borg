import React, { useState } from 'react';
import { X, Upload, FileText, ImagePlus, Check } from 'lucide-react';
import { importOrg, orgImagePaths } from '../lib/org.mjs';
export function ImportDialog({ close, upload, create, importZip }) {
  const [files,setFiles]=useState([]),[assets,setAssets]=useState([]),[report,setReport]=useState([]),[busy,setBusy]=useState(false);
  const normalize=p=>decodeURI(p).replaceAll('\\','/').replace(/^file:/,'').replace(/^\.\//,'');
  async function run(){
    setBusy(true);const results=[];
    for(const file of files){
      try{
        if(/\.zip$/i.test(file.name)){if(file.size>64*1024*1024)throw new Error('ZIP exceeds 64 MB.');results.push(...await importZip(file));setReport([...results]);continue;}
        if(file.size>12*1024*1024)throw new Error('Document exceeds 12 MB.');
        const source=await file.text();let document,warnings=[];
        if(/\.org$/i.test(file.name)){
          const images={};
          for(const reference of orgImagePaths(source)){
            const target=normalize(reference);let matches=assets.filter(a=>{const p=normalize(a.webkitRelativePath||a.name);return p===target||p.endsWith('/'+target);});
            if(!matches.length){const name=target.split('/').at(-1);matches=assets.filter(a=>a.name===name);}
            if(matches.length===1)images[reference]=await upload(matches[0]);
          }
          ({document,warnings}=importOrg(source,{filename:file.name,images}));
        }else document=JSON.parse(source);
        await create(document);
        results.push({name:file.name,ok:true,warnings});
      }catch(e){results.push({name:file.name,ok:false,warnings:[e.message]});}
      setReport([...results]);
    }
    setBusy(false);setFiles([]);
  }
  return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close();}}><div className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><button className="modal-close" aria-label="Close import" disabled={busy} onClick={close}><X/></button><div className="eyebrow">BRING YOUR NOTES WITH YOU</div><h2 id="import-title">Assimilate old ideas</h2><p>Import Org mode or Borg documents, or a ZIP containing them and their images. Existing documents are kept; imports get new filenames when needed.</p><label className="import-picker"><FileText size={19}/>Choose .org, .borg, or .zip files<input type="file" multiple accept=".org,.borg,.zip" disabled={busy} onChange={e=>setFiles([...e.target.files])}/></label>{files.length>0&&<p className="import-selection">{files.map(f=>f.name).join(', ')}</p>}<h3>Include your images <span>(optional)</span></h3><p>Select the images linked by your Org files, or select a folder containing your Org files and their images. PNG, JPEG, GIF, and WebP are supported.</p><label className="import-picker"><ImagePlus size={18}/>Choose images<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple disabled={busy} onChange={e=>setAssets([...e.target.files])}/></label><label className="import-picker">Or choose a folder<input type="file" webkitdirectory="" multiple disabled={busy} onChange={e=>{const selected=[...e.target.files];setAssets(selected.filter(f=>/\.(png|jpe?g|gif|webp)$/i.test(f.name)));setFiles(selected.filter(f=>/\.(org|borg)$/i.test(f.name)));}}/></label>{assets.length>0&&<p className="import-selection">{assets.length} image files selected</p>}<p className="import-detail">Headings, tasks, priorities, dates, tags, lists, links, and basic formatting are converted. Tables become editable tables. Drawers and other unsupported content remain as text; times and recurrence rules are not activated.</p>{report.map((r,i)=><div className={'import-report '+(r.ok?'success':'failed')} key={i}><strong>{r.ok?<Check size={15}/>:<X size={15}/>} {r.name}: {r.ok?'imported':'not imported'}</strong>{r.warnings.map((w,j)=><p key={j}>{w}</p>)}</div>)}<button className="primary" disabled={busy||!files.length} onClick={run}><Upload size={16}/> {busy?'Importing…':`Import ${files.length||''} document${files.length===1?'':'s'}`}</button></div></div>;
}
