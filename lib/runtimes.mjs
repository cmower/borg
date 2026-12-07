import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';

const fail=message=>Object.assign(new Error(message),{status:400});
export async function findExecutable(name) {
  if(!name)return null;
  const paths=path.isAbsolute(name)?[name]:(process.env.PATH||'').split(path.delimiter).flatMap(dir=>[path.join(dir,name),...(process.platform==='win32'&&!path.extname(name)?[path.join(dir,name+'.exe')]:[])]);
  for(const file of paths){if(/Microsoft[\\/]WindowsApps/i.test(file))continue;try{if((await fs.stat(file)).isFile())return path.resolve(file);}catch{}}
  return null;
}
export function capture(command,args,{timeout=6000,encoding='utf8',env=process.env}={}) {
  return new Promise(resolve=>{
    let output=[],size=0,done=false;
    const child=spawn(command,args,{windowsHide:true,shell:false,env,stdio:['ignore','pipe','pipe']});
    const finish=(code,error)=>{if(done)return;done=true;clearTimeout(timer);resolve({code,output:Buffer.concat(output).toString(encoding),error});};
    const timer=setTimeout(()=>{child.kill('SIGKILL');finish(null,'Timed out');},timeout);
    const data=chunk=>{size+=chunk.length;if(size>128*1024){child.kill('SIGKILL');finish(null,'Output limit');}else output.push(chunk);};
    child.stdout.on('data',data);child.stderr.on('data',data);child.once('error',e=>finish(null,e.message));child.once('close',code=>finish(code));
  });
}
export function pythonEnvironment(executable) {
  const env={...process.env},directory=path.dirname(executable),prefix=path.basename(directory).toLowerCase()==='scripts'?path.dirname(directory):directory;
  const key=Object.keys(env).find(k=>k.toLowerCase()==='path')||'PATH';
  env[key]=[directory,prefix,path.join(prefix,'Scripts'),path.join(prefix,'Library','bin'),env[key]||''].join(path.delimiter);
  delete env.PYTHONHOME;delete env.PYTHONPATH;
  return env;
}
export async function probePython(file,label='Python') {
  const executable=await findExecutable(file);if(!executable)return null;
  const result=await capture(executable,['-I','-c','import sys,json; print(json.dumps({"version":sys.version.split()[0],"major":sys.version_info.major,"prefix":sys.prefix}))'],{env:pythonEnvironment(executable)});
  if(result.code!==0)return null;
  try{const info=JSON.parse(result.output.trim().split(/\r?\n/).at(-1));if(info.major!==3)return null;return {path:executable,label,version:info.version,prefix:info.prefix};}catch{return null;}
}

export class RuntimeCatalog {
  constructor(store){this.store=store;this.cached=null;this.settings={customPython:[],pythonDefault:''};}
  async readSettings(){if(!this.store)return this.settings;try{const value=JSON.parse(await fs.readFile(await this.store.safe('.runtimes.json',false),'utf8'));if(Array.isArray(value.customPython)&&value.customPython.every(v=>typeof v==='string')&&typeof value.pythonDefault==='string')this.settings=value;}catch(e){if(e.code!=='ENOENT')throw fail('Could not read runtime settings. Check .runtimes.json in your library.');}return this.settings;}
  async saveSettings(){if(!this.store)return;const file=await this.store.safe('.runtimes.json',false),temp=file+'.'+randomUUID()+'.tmp';try{await fs.writeFile(temp,JSON.stringify(this.settings),{flag:'wx'});await fs.rename(temp,file);}finally{await fs.unlink(temp).catch(()=>{});}}
  async discover(refresh=false){if(refresh)this.cached=null;if(!this.cached)this.cached=this.scan().catch(e=>{this.cached=null;throw e;});return this.cached;}
  async scan(){
    const settings=await this.readSettings(),candidates=[];
    const add=(file,label)=>{if(file)candidates.push({file,label});};
    const envPython=prefix=>path.join(prefix,process.platform==='win32'?'python.exe':'bin/python');
    add(process.env.BORG_PYTHON,'Configured Python');
    for(const key of ['VIRTUAL_ENV','CONDA_PREFIX'])if(process.env[key])add(key==='VIRTUAL_ENV'&&process.platform==='win32'?path.join(process.env[key],'Scripts','python.exe'):envPython(process.env[key]),'Active environment');
    add(await findExecutable('python3'),'System Python');add(await findExecutable('python'),'System Python');
    for(const name of ['miniconda3','anaconda3','miniforge3','mambaforge']){
      const base=path.join(os.homedir(),name);add(envPython(base),name+' · base');
      try{for(const entry of await fs.readdir(path.join(base,'envs'),{withFileTypes:true}))if(entry.isDirectory())add(envPython(path.join(base,'envs',entry.name)),entry.name+' · '+name);}catch{}
    }
    try{for(const prefix of (await fs.readFile(path.join(os.homedir(),'.conda','environments.txt'),'utf8')).split(/\r?\n/).filter(Boolean))add(envPython(prefix),path.basename(prefix)+' · Conda');}catch{}
    for(const parent of [path.join(os.homedir(),'.virtualenvs'),process.platform==='win32'?path.join(process.env.LOCALAPPDATA||os.homedir(),'Programs','Python'):null].filter(Boolean)){
      try{for(const item of await fs.readdir(parent,{withFileTypes:true}))if(item.isDirectory()){const prefix=path.join(parent,item.name);add(envPython(prefix),item.name);if(process.platform==='win32')add(path.join(prefix,'Scripts','python.exe'),item.name);}}catch{}
    }
    if(this.store)for(const name of ['.venv','venv'])add(path.join(this.store.root,name,process.platform==='win32'?'Scripts/python.exe':'bin/python'),'Library '+name);
    for(const file of settings.customPython)add(file,'Custom · '+path.basename(path.dirname(file)));
    add(path.resolve(path.dirname(process.execPath),'../../python/python.exe'),'Bundled Python');
    const seen=new Set(),python=[];
    // Bounded batches keep startup responsive without launching many interpreters at once.
    const unique=candidates.filter(({file})=>{const key=process.platform==='win32'?file.toLowerCase():file;if(seen.has(key))return false;seen.add(key);return true;}).slice(0,60);
    for(let i=0;i<unique.length;i+=4){const results=await Promise.all(unique.slice(i,i+4).map(c=>probePython(c.file,c.label)));python.push(...results.filter(Boolean));}
    const defaultPython=python.find(p=>p.path===settings.pythonDefault)?.path||python[0]?.path||'';
    const cpp=await this.compiler('cpp'),c=await this.compiler('c');
    return {python,defaultPython,cpp,c};
  }
  async addPython(input,makeDefault=false){
    if(typeof input!=='string'||input.length>2000)throw fail('Enter the full path to a Python executable.');
    const file=input.trim().replace(/^"(.*)"$/,'$1');if(!path.isAbsolute(file))throw fail('Use a full executable path, such as C:\\envs\\project\\Scripts\\python.exe.');
    const found=await probePython(file,'Custom · '+path.basename(path.dirname(file)));if(!found)throw fail('That executable did not respond as Python 3. Check the interpreter path.');
    await this.discover();this.settings.customPython=[...new Set([...this.settings.customPython,found.path])].slice(-60);if(makeDefault)this.settings.pythonDefault=found.path;
    await this.saveSettings();return {...await this.discover(true),selectedInterpreter:found.path};
  }
  async compiler(language){
    const names=language==='cpp'?['g++','clang++']:['gcc','clang'];
    const candidates=[process.env[language==='cpp'?'BORG_CXX':'BORG_CC'],...names];
    if(process.platform==='win32')for(const prefix of ['C:/msys64/ucrt64/bin','C:/msys64/mingw64/bin','C:/mingw64/bin','C:/MinGW/bin'])for(const name of names)candidates.push(path.join(prefix,name+'.exe'));
    for(const candidate of candidates){const file=await findExecutable(candidate);if(file){const result=await capture(file,['--version']);if(result.code===0)return {kind:'native',command:file,label:path.basename(file),version:result.output.split(/\r?\n/)[0]};}}
    if(process.platform!=='win32')return null;
    const wsl=await findExecutable(path.join(process.env.SystemRoot||'C:/Windows','System32','wsl.exe'));if(!wsl)return null;
    if(!this.distributions){const listed=await capture(wsl,['--list','--quiet'],{encoding:'utf16le'});this.distributions=listed.code===0?listed.output.replace(/\0/g,'').split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('docker-')).slice(0,4):[];}
    for(const distribution of this.distributions){
      const python=await capture(wsl,['-d',distribution,'--exec','/usr/bin/python3','--version']);if(python.code!==0)continue;
      for(const name of names){const command='/usr/bin/'+name,result=await capture(wsl,['-d',distribution,'--exec',command,'--version']);if(result.code===0)return {kind:'wsl',wsl,distribution,command,label:name+' · '+distribution+' (WSL)',version:result.output.split(/\r?\n/)[0]};}
    }
    return null;
  }
}
