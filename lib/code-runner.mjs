import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {codeLanguage,executableLanguages} from './code-languages.mjs';
import {RuntimeCatalog,pythonEnvironment} from './runtimes.mjs';
import {prepareWSL,wslInvocation,stopWSL} from './wsl-runner.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const digest=(language,code)=>createHash('sha256').update(language+'\0'+code).digest('hex');

export class CodeRunner {
  constructor({runTimeout=10000,buildTimeout=30000,outputLimit=128*1024,store}={}) {
    this.catalog=new RuntimeCatalog(store);this.jobs=new Map();this.runTimeout=runTimeout;this.buildTimeout=buildTimeout;this.outputLimit=outputLimit;
    this.active=null;this.preparing=false;this.folder=null;this.capabilityPromise=null;
  }
  async capabilities(refresh=false) {
    if(refresh)this.capabilityPromise=null;
    if(!this.capabilityPromise)this.capabilityPromise=(async()=>{
      const found=await this.catalog.discover(refresh);this.toolchains={cpp:found.cpp,c:found.c};
      this.commands={python:found.defaultPython,cpp:found.cpp?.command,c:found.c?.command,javascript:process.execPath};
      const result=Object.fromEntries(['python','javascript','cpp','c'].map(language=>[language,{available:!!this.commands[language],message:this.commands[language]?'':language==='python'?'Choose a Python 3 interpreter to run this block.':'Install GCC or Clang, or use an existing WSL compiler.',description:this.toolchains[language]?.label||''}]));
      result.python.interpreters=found.python;result.python.defaultInterpreter=found.defaultPython;return result;
    })().catch(e=>{this.capabilityPromise=null;throw e;});
    return this.capabilityPromise;
  }
  async addPython(file,makeDefault=false){const result=await this.catalog.addPython(file,makeDefault);this.capabilityPromise=null;return {...await this.capabilities(),selectedInterpreter:result.selectedInterpreter};}
  get(id) { const job=this.jobs.get(id);if(!job)throw fail('This code job has expired. Build or run the block again.',404);return job; }
  view(job) { const {id,language,action,status,output,exitCode,phase,buildId,message,runtimeLabel}=job;return {id,language,action,status,output,exitCode,phase,buildId,message,runtimeLabel}; }
  async start({language,code,action,buildId,pythonInterpreter}) {
    language=codeLanguage(language);
    if(!executableLanguages.has(language)||!['run','build','build-run'].includes(action)||typeof code!=='string'||!code.trim()||Buffer.byteLength(code)>128*1024)throw fail('Choose a runnable language and a nonempty code block up to 128 KB.');
    const compiled=language==='cpp'||language==='c';
    if(!compiled&&action!=='run')throw fail('This language runs without a build step.');
    if(this.active||this.preparing)throw fail('Another code block is running. Stop it or wait for it to finish.',409);
    this.preparing=true;
    try {
      const caps=await this.capabilities();if(!caps[language].available)throw fail(caps[language].message);
      let interpreter;
      if(language==='python'){
        const selected=pythonInterpreter||caps.python.defaultInterpreter;interpreter=caps.python.interpreters.find(p=>p.path===selected);
        if(!interpreter)throw fail('The selected Python interpreter is unavailable. Choose another interpreter or add its path.');
      }
      const key=digest(language,code);let built;
      if(compiled&&action==='run') {
        built=this.get(buildId);
        if(built.key!==key||!built.buildId||Date.now()-built.created>30*60*1000)throw fail('This code changed, its build expired, or it has not built successfully. Use Build & run.',409);
      }
      await this.prune(built?.id);
      if(!this.folder)this.folder=await fs.mkdtemp(path.join(os.tmpdir(),'borg-code-'));
      const id=randomUUID(),dir=await fs.mkdtemp(path.join(this.folder,'job-'));
      const source=path.join(dir,'snippet.'+({cpp:'cpp',c:'c',python:'py',javascript:'mjs'}[language]));
      await fs.writeFile(source,code,{flag:'wx'});
      const job={id,key,dir,source,language,action,status:'running',phase:compiled&&action!=='run'?'build':'run',output:'',exitCode:null,message:'',buildId:null,bytes:0,created:Date.now(),child:null,cancelled:false};
      job.interpreter=interpreter;job.toolchain=built?.toolchain||this.toolchains?.[language];job.runtimeLabel=interpreter?interpreter.label+' · Python '+interpreter.version:job.toolchain?.label||'Node.js';
      this.jobs.set(id,job);this.active=job;
      job.promise=this.execute(job,built).catch(e=>{job.status='failed';job.message=e.message;}).finally(()=>{if(this.active===job)this.active=null;});
      return this.view(job);
    } finally {this.preparing=false;}
  }
  async execute(job,built) {
    const compiled=job.language==='cpp'||job.language==='c';
    if(job.toolchain?.kind==='wsl')await prepareWSL(job,job.toolchain);
    if(job.cancelled){this.finish(job,null);return;}
    if(compiled&&job.action!=='run') {
      job.binary=path.join(job.dir,process.platform==='win32'?'snippet.exe':'snippet');
      const result=await this.process(job,job.toolchain?.command||this.commands[job.language],[job.language==='cpp'?'-std=c++17':'-std=c11','-O0','-Wall','-Wextra',job.source,'-o',job.binary],this.buildTimeout);
      if(result!==0||job.cancelled){this.finish(job,result);return;}
      job.buildId=job.id;
      if(job.action==='build'){this.finish(job,0);job.message='Build succeeded.';return;}
    }
    if(job.cancelled){this.finish(job,null);return;}
    job.phase='run';
    const command=compiled?(built?.wsl?built.linuxDir+'/'+path.basename(built.binary):built?.binary||job.binary):job.interpreter?.path||this.commands[job.language];
    const args=compiled?[]:job.language==='python'?['-u',job.source]:[job.source];
    const result=await this.process(job,command,args,this.runTimeout);
    this.finish(job,result);
  }
  finish(job,code) {
    job.exitCode=code;
    job.status=job.cancelled?'stopped':code===0?'succeeded':'failed';
    if(!job.message)job.message=job.cancelled?'Stopped.':code===0?'Finished.':`Exited with code ${code ?? 'unknown'}.`;
  }
  process(job,command,args,timeout) {
    return new Promise((resolve,reject)=>{
      // No command strings or shell interpolation. Snippets still have the user's OS permissions.
      if(job.wsl){const invocation=wslInvocation(job,command,args,timeout);command=invocation.command;args=invocation.args;}
      const child=spawn(command,args,{cwd:job.dir,windowsHide:true,shell:false,env:job.interpreter?pythonEnvironment(job.interpreter.path):process.env,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']});
      job.child=child;
      const timer=setTimeout(()=>{job.message=`Stopped after ${timeout/1000} seconds.`;this.stop(job.id);},timeout);
      const append=data=>{
        const remaining=this.outputLimit-job.bytes;
        if(remaining>0){const part=data.subarray(0,remaining);job.output+=part.toString('utf8');job.bytes+=part.length;}
        if(data.length>remaining&&!job.cancelled){job.message='Stopped at the 128 KB output limit.';this.stop(job.id);}
      };
      child.stdout.on('data',append);child.stderr.on('data',append);
      child.once('error',error=>{clearTimeout(timer);job.child=null;reject(fail('Could not start the runtime: '+error.message));});
      child.once('close',code=>{clearTimeout(timer);job.child=null;resolve(code);});
    });
  }
  stop(id) {
    const job=this.get(id);if(job.status!=='running')return this.view(job);
    job.cancelled=true;
    const child=job.child;
    if(job.wsl){stopWSL(job).catch(()=>{});return this.view(job);}
    if(child?.pid) {
      if(process.platform==='win32') {
        const killer=spawn(path.join(process.env.SystemRoot||'C:\\Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,shell:false,stdio:'ignore'});
        killer.on('error',()=>child.kill('SIGKILL'));
      } else {try{process.kill(-child.pid,'SIGKILL');}catch{child.kill('SIGKILL');}}
    }
    return this.view(job);
  }
  async prune(protectedId) {
    for(const job of this.jobs.values())if(job.id!==protectedId&&job.status!=='running'&&(Date.now()-job.created>30*60*1000||this.jobs.size>=20)) {
      await this.removeDirectory(job.dir);this.jobs.delete(job.id);
    }
  }
  async removeDirectory(dir) {
    if(!this.folder||path.dirname(path.resolve(dir))!==path.resolve(this.folder)||!path.basename(dir).startsWith('job-'))throw new Error('Invalid code workspace.');
    await fs.rm(dir,{recursive:true,force:true,maxRetries:3});
  }
  async close() {
    if(this.active){this.stop(this.active.id);await this.active?.promise;}
    for(const job of this.jobs.values())await this.removeDirectory(job.dir).catch(()=>{});
    if(this.folder)await fs.rmdir(this.folder).catch(()=>{});
    this.jobs.clear();
  }
}
