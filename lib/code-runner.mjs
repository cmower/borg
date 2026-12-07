import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {codeLanguage,executableLanguages} from './code-languages.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const digest=(language,code)=>createHash('sha256').update(language+'\0'+code).digest('hex');

async function executable(name) {
  if(!name)return null;
  const paths=path.isAbsolute(name)?[name]:(process.env.PATH||'').split(path.delimiter).flatMap(dir=>[path.join(dir,name),...(process.platform==='win32'&&!path.extname(name)?['.exe'].map(ext=>path.join(dir,name+ext)):[])]);
  for(const file of paths) {
    // Windows app-execution aliases can open the Store instead of running Python.
    if(/Microsoft[\\/]WindowsApps/i.test(file))continue;
    try { if((await fs.stat(file)).isFile())return file; } catch {}
  }
  return null;
}

export class CodeRunner {
  constructor({runTimeout=10000,buildTimeout=30000,outputLimit=128*1024}={}) {
    this.jobs=new Map();this.runTimeout=runTimeout;this.buildTimeout=buildTimeout;this.outputLimit=outputLimit;
    this.active=null;this.preparing=false;this.folder=null;this.capabilityPromise=null;
  }
  async capabilities() {
    if(!this.capabilityPromise)this.capabilityPromise=(async()=>{
      const bundledPython=path.resolve(path.dirname(process.execPath),'../../python/python.exe');
      const python=await executable(process.env.BORG_PYTHON)||await executable('python3')||await executable('python')||await executable(bundledPython);
      const cpp=await executable(process.env.BORG_CXX)||await executable('g++')||await executable('clang++');
      const c=await executable(process.env.BORG_CC)||await executable('gcc')||await executable('clang');
      this.commands={python,cpp,c,javascript:process.execPath};
      return Object.fromEntries(['python','javascript','cpp','c'].map(language=>[language,{available:!!this.commands[language],message:this.commands[language]?'':language==='python'?'Install Python 3, or set BORG_PYTHON to its executable and restart Borg.':`Install GCC or Clang, or set ${language==='cpp'?'BORG_CXX':'BORG_CC'} to its executable and restart Borg.`}]));
    })();
    return this.capabilityPromise;
  }
  get(id) { const job=this.jobs.get(id);if(!job)throw fail('This code job has expired. Build or run the block again.',404);return job; }
  view(job) { const {id,language,action,status,output,exitCode,phase,buildId,message}=job;return {id,language,action,status,output,exitCode,phase,buildId,message}; }
  async start({language,code,action,buildId}) {
    language=codeLanguage(language);
    if(!executableLanguages.has(language)||!['run','build','build-run'].includes(action)||typeof code!=='string'||!code.trim()||Buffer.byteLength(code)>128*1024)throw fail('Choose a runnable language and a nonempty code block up to 128 KB.');
    const compiled=language==='cpp'||language==='c';
    if(!compiled&&action!=='run')throw fail('This language runs without a build step.');
    if(this.active||this.preparing)throw fail('Another code block is running. Stop it or wait for it to finish.',409);
    this.preparing=true;
    try {
      const caps=await this.capabilities();if(!caps[language].available)throw fail(caps[language].message);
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
      this.jobs.set(id,job);this.active=job;
      job.promise=this.execute(job,built).catch(e=>{job.status='failed';job.message=e.message;}).finally(()=>{if(this.active===job)this.active=null;});
      return this.view(job);
    } finally {this.preparing=false;}
  }
  async execute(job,built) {
    const compiled=job.language==='cpp'||job.language==='c';
    if(compiled&&job.action!=='run') {
      job.binary=path.join(job.dir,process.platform==='win32'?'snippet.exe':'snippet');
      const result=await this.process(job,this.commands[job.language],[job.language==='cpp'?'-std=c++17':'-std=c11','-O0','-Wall','-Wextra',job.source,'-o',job.binary],this.buildTimeout);
      if(result!==0||job.cancelled){this.finish(job,result);return;}
      job.buildId=job.id;
      if(job.action==='build'){this.finish(job,0);job.message='Build succeeded.';return;}
    }
    if(job.cancelled){this.finish(job,null);return;}
    job.phase='run';
    const command=compiled?(built?.binary||job.binary):this.commands[job.language];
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
      const child=spawn(command,args,{cwd:job.dir,windowsHide:true,shell:false,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']});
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
