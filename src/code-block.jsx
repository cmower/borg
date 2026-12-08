import {browserMode} from './client.mjs';
import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {NodeViewWrapper,NodeViewContent,ReactNodeViewRenderer} from '@tiptap/react';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import {common,createLowlight} from 'lowlight';
import {Play,Hammer,Square,Copy,Check,RefreshCw} from 'lucide-react';
import {codeLanguages,codeLanguage,executableLanguages} from '../lib/code-languages.mjs';
import {PythonInterpreterDialog} from './python-interpreter-dialog';

export const CodeApiContext=createContext(null);
const lowlight=createLowlight(common);

function CodeBlockView({node,updateAttributes}) {
  const api=useContext(CodeApiContext),apiRef=useRef(api);apiRef.current=api;
  const language=codeLanguage(node.attrs.language),code=node.textContent;
  const [caps,setCaps]=useState(null),[job,setJob]=useState(null),[error,setError]=useState(''),[starting,setStarting]=useState(false),[built,setBuilt]=useState(null),[copied,setCopied]=useState(false);
  const mounted=useRef(true),activeJob=useRef(null),source=useRef(null),buildSource=useRef(null);
  const [choosingPython,setChoosingPython]=useState(false),[refreshing,setRefreshing]=useState(false);
  const pythonInterpreter=node.attrs.pythonInterpreter||'';
  useEffect(()=>{
    mounted.current=true;
    const changed=event=>setCaps(event.detail);window.addEventListener('borg:runtimes-changed',changed);
    apiRef.current('/api/code/capabilities').then(value=>{if(mounted.current)setCaps(value);}).catch(e=>{if(mounted.current)setError(e.message);});
    return ()=>{mounted.current=false;window.removeEventListener('borg:runtimes-changed',changed);if(activeJob.current)apiRef.current('/api/code/jobs/'+activeJob.current,{method:'DELETE'}).catch(()=>{});};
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
    setError('');setStarting(true);source.current={language,code,pythonInterpreter};
    if(action!=='run')buildSource.current={language,code};
    try{
      const value=await apiRef.current('/api/code/jobs',{method:'POST',body:JSON.stringify({language,code,action,buildId:built?.id,pythonInterpreter})});
      if(!mounted.current){if(value.status==='running')await apiRef.current('/api/code/jobs/'+value.id,{method:'DELETE'});return;}
      activeJob.current=value.status==='running'?value.id:null;setJob(value);
    }catch(e){if(mounted.current)setError(e.message);}finally{if(mounted.current)setStarting(false);}
  }
  async function stop(){try{await apiRef.current('/api/code/jobs/'+job.id,{method:'DELETE'});}catch(e){setError(e.message);}}
  async function refreshRuntimes(){setRefreshing(true);setError('');try{const value=await apiRef.current('/api/code/refresh',{method:'POST'});window.dispatchEvent(new CustomEvent('borg:runtimes-changed',{detail:value}));}catch(e){setError(e.message);}finally{setRefreshing(false);}}
  const compiled=language==='cpp'||language==='c',runnable=executableLanguages.has(language),running=starting||job?.status==='running';
  const interpreters=caps?.python?.interpreters||[],defaultPython=interpreters.find(p=>p.path===caps?.python?.defaultInterpreter);
  const missingPython=language==='python'&&pythonInterpreter&&!interpreters.some(p=>p.path===pythonInterpreter);
  const available=caps?.[language]?.available&&!missingPython,canRunBuilt=built?.code===code&&built?.language===language;
  const stale=job&&source.current&&(source.current.code!==code||source.current.language!==language||(language==='python'&&source.current.pythonInterpreter!==pythonInterpreter));
  return <NodeViewWrapper className="code-block">
    <div className="code-controls" contentEditable={false}>
      <select aria-label="Code language" value={language} disabled={running} onChange={e=>{updateAttributes({language:e.target.value});setError('');}}>
        {!codeLanguages.some(([id])=>id===language)&&<option value={language}>{language} (highlighting unavailable)</option>}
        {codeLanguages.map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
      <div className="code-actions">
        <button type="button" title="Copy code" aria-label="Copy code" onClick={async()=>{try{await navigator.clipboard.writeText(code);setCopied(true);setTimeout(()=>{if(mounted.current)setCopied(false);},1500);}catch{setError('The browser could not copy this code. Select it and copy manually.');}}}>{copied?<Check size={15}/>:<Copy size={15}/>}</button>
        {runnable&&!browserMode&&(running?<button type="button" className="stop-code" onClick={stop} disabled={!job||starting}><Square size={14}/>Stop</button>:<>
          {compiled&&<button type="button" disabled={!available||!code.trim()} onClick={()=>execute('build')}><Hammer size={14}/>Build</button>}
          <button type="button" disabled={!available||!code.trim()||(compiled&&!canRunBuilt)} title={compiled&&!canRunBuilt?'Build this version of the code first':'Run code locally'} onClick={()=>execute('run')}><Play size={14}/>Run</button>
          {compiled&&<button type="button" disabled={!available||!code.trim()} onClick={()=>execute('build-run')}><Play size={14}/>Build &amp; run</button>}
        </>)}
      </div>
    </div>
    {language==='python'&&!browserMode&&<div className="python-interpreter" contentEditable={false}><label>Interpreter<select aria-label="Python interpreter" title={pythonInterpreter||caps?.python?.defaultInterpreter||''} value={pythonInterpreter} disabled={running||refreshing} onChange={e=>{if(e.target.value==='__custom__')setChoosingPython(true);else{updateAttributes({pythonInterpreter:e.target.value});setError('');}}}>
      <option value="">{defaultPython?'Default · '+defaultPython.label+' (Python '+defaultPython.version+')':caps?'No default interpreter found':'Finding interpreters…'}</option>
      {missingPython&&<option value={pythonInterpreter}>Unavailable · {pythonInterpreter}</option>}
      {interpreters.map(item=><option key={item.path} value={item.path}>{item.label} · Python {item.version}</option>)}
      <option value="__custom__">Choose another interpreter…</option>
    </select></label><button type="button" aria-label="Refresh interpreters" title="Find newly installed environments" disabled={running||refreshing} onClick={refreshRuntimes}><RefreshCw size={15}/></button></div>}
    <pre spellCheck={false}><NodeViewContent as="code" className={'language-'+language}/></pre>
    <div className="code-feedback" contentEditable={false}>
      {browserMode&&<p className="code-runtime-note">Code execution requires the installed Borg app. Editing and highlighting work here.</p>}
      {runnable&&!browserMode&&<p className="code-runtime-note">{missingPython?'Choose an available interpreter; this environment is not on this computer.':caps&&!available?caps[language]?.message:<>{caps?.[language]?.description&&<>{caps[language].description} · </>}Runs locally with your account’s permissions. Only run code you trust.</>}</p>}
      {error&&<p className="code-error" role="alert">{error}</p>}
      {job&&<div className={'code-result result-'+job.status}><div className="code-result-heading" role="status">{job.status==='running'?(job.phase==='build'?'Building…':'Running…'):job.message}{job.runtimeLabel&&<span className="runtime-label">{job.runtimeLabel}</span>}{stale&&<span>Code or interpreter changed since this output.</span>}</div>{job.output&&<pre className="code-output" tabIndex={0} aria-label="Code output">{job.output}</pre>}</div>}
    </div>
    {choosingPython&&<PythonInterpreterDialog api={api} close={()=>setChoosingPython(false)} selected={(value,file)=>{window.dispatchEvent(new CustomEvent('borg:runtimes-changed',{detail:value}));updateAttributes({pythonInterpreter:file});}}/>}
  </NodeViewWrapper>;
}

export const BorgCodeBlock=CodeBlockLowlight.extend({addAttributes(){return {...this.parent?.(),pythonInterpreter:{default:'',parseHTML:element=>element.getAttribute('data-python-interpreter')||'',renderHTML:attrs=>attrs.pythonInterpreter?{'data-python-interpreter':attrs.pythonInterpreter}:{}}};},addNodeView(){return ReactNodeViewRenderer(CodeBlockView);}}).configure({lowlight,defaultLanguage:'plaintext',enableTabIndentation:true,tabSize:4});
