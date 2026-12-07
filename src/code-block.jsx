import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {NodeViewWrapper,NodeViewContent,ReactNodeViewRenderer} from '@tiptap/react';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import {common,createLowlight} from 'lowlight';
import {Play,Hammer,Square,Copy,Check} from 'lucide-react';
import {codeLanguages,codeLanguage,executableLanguages} from '../lib/code-languages.mjs';

export const CodeApiContext=createContext(null);
const lowlight=createLowlight(common);

function CodeBlockView({node,updateAttributes}) {
  const api=useContext(CodeApiContext),apiRef=useRef(api);apiRef.current=api;
  const language=codeLanguage(node.attrs.language),code=node.textContent;
  const [caps,setCaps]=useState(null),[job,setJob]=useState(null),[error,setError]=useState(''),[starting,setStarting]=useState(false),[built,setBuilt]=useState(null),[copied,setCopied]=useState(false);
  const mounted=useRef(true),activeJob=useRef(null),source=useRef(null),buildSource=useRef(null);
  useEffect(()=>{
    mounted.current=true;
    apiRef.current('/api/code/capabilities').then(value=>{if(mounted.current)setCaps(value);}).catch(e=>{if(mounted.current)setError(e.message);});
    return ()=>{mounted.current=false;if(activeJob.current)apiRef.current('/api/code/jobs/'+activeJob.current,{method:'DELETE'}).catch(()=>{});};
  },[]);
  useEffect(()=>{
    if(!job||job.status!=='running')return;
    let timer,cancelled=false;
    const poll=async()=>{try{
      const value=await apiRef.current('/api/code/jobs/'+job.id);
      if(cancelled)return;setJob(value);
      if(value.buildId){setBuilt({id:value.buildId,...buildSource.current});}
      if(value.status!=='running')activeJob.current=null;else timer=setTimeout(poll,300);
    }catch(e){if(!cancelled){setError(e.message);timer=setTimeout(poll,1500);}}};
    timer=setTimeout(poll,200);return ()=>{cancelled=true;clearTimeout(timer);};
  },[job?.id,job?.status]);
  async function execute(action) {
    setError('');setStarting(true);source.current={language,code};
    if(action!=='run')buildSource.current={language,code};
    try{
      const value=await apiRef.current('/api/code/jobs',{method:'POST',body:JSON.stringify({language,code,action,buildId:built?.id})});
      if(!mounted.current){if(value.status==='running')await apiRef.current('/api/code/jobs/'+value.id,{method:'DELETE'});return;}
      activeJob.current=value.status==='running'?value.id:null;setJob(value);
    }catch(e){if(mounted.current)setError(e.message);}finally{if(mounted.current)setStarting(false);}
  }
  async function stop(){try{await apiRef.current('/api/code/jobs/'+job.id,{method:'DELETE'});}catch(e){setError(e.message);}}
  const compiled=language==='cpp'||language==='c',runnable=executableLanguages.has(language),running=starting||job?.status==='running';
  const available=caps?.[language]?.available,canRunBuilt=built?.code===code&&built?.language===language;
  const stale=job&&source.current&&(source.current.code!==code||source.current.language!==language);
  return <NodeViewWrapper className="code-block">
    <div className="code-controls" contentEditable={false}>
      <select aria-label="Code language" value={language} disabled={running} onChange={e=>{updateAttributes({language:e.target.value});setError('');}}>
        {!codeLanguages.some(([id])=>id===language)&&<option value={language}>{language} (highlighting unavailable)</option>}
        {codeLanguages.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
      <div className="code-actions">
        <button type="button" title="Copy code" aria-label="Copy code" onClick={async()=>{try{await navigator.clipboard.writeText(code);setCopied(true);setTimeout(()=>{if(mounted.current)setCopied(false);},1500);}catch{setError('The browser could not copy this code. Select it and copy manually.');}}}>{copied?<Check size={15}/>:<Copy size={15}/>}</button>
        {runnable&&(running?<button type="button" className="stop-code" onClick={stop} disabled={!job||starting}><Square size={14}/>Stop</button>:<>
          {compiled&&<button type="button" disabled={!available||!code.trim()} onClick={()=>execute('build')}><Hammer size={14}/>Build</button>}
          <button type="button" disabled={!available||!code.trim()||(compiled&&!canRunBuilt)} title={compiled&&!canRunBuilt?'Build this version of the code first':'Run code locally'} onClick={()=>execute('run')}><Play size={14}/>Run</button>
          {compiled&&<button type="button" disabled={!available||!code.trim()} onClick={()=>execute('build-run')}><Play size={14}/>Build &amp; run</button>}
        </>)}
      </div>
    </div>
    <pre spellCheck={false}><NodeViewContent as="code" className={'language-'+language}/></pre>
    <div className="code-feedback" contentEditable={false}>
      {runnable&&<p className="code-runtime-note">{caps&&!available?caps[language]?.message:'Runs locally with your account’s permissions. Only run code you trust.'}</p>}
      {error&&<p className="code-error" role="alert">{error}</p>}
      {job&&<div className={'code-result result-'+job.status}><div className="code-result-heading" role="status">{job.status==='running'?(job.phase==='build'?'Building…':'Running…'):job.message}{stale&&<span>Code changed since this output.</span>}</div>{job.output&&<pre className="code-output" tabIndex={0} aria-label="Code output">{job.output}</pre>}</div>}
    </div>
  </NodeViewWrapper>;
}

export const BorgCodeBlock=CodeBlockLowlight.extend({addNodeView(){return ReactNodeViewRenderer(CodeBlockView);}}).configure({lowlight,defaultLanguage:'plaintext',enableTabIndentation:true,tabSize:4});
