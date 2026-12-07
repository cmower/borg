import fs from 'node:fs/promises';
import path from 'node:path';
import {capture} from './runtimes.mjs';

// The Linux supervisor bounds the process group even if its Windows client exits.
const supervisor=String.raw`import os,sys,subprocess,signal,json
pidfile,cancelfile,timeout,cwd,*command=sys.argv[1:]
if os.path.exists(cancelfile): sys.exit(130)
child=subprocess.Popen(command,cwd=cwd,start_new_session=True,stdin=subprocess.DEVNULL)
try:
    with open(pidfile,'w') as f: json.dump(child.pid,f)
    if os.path.exists(cancelfile): os.killpg(child.pid,signal.SIGKILL)
    try: result=child.wait(timeout=float(timeout))
    except subprocess.TimeoutExpired:
        os.killpg(child.pid,signal.SIGKILL)
        child.wait()
        result=124
finally:
    try: os.killpg(child.pid,signal.SIGKILL)
    except ProcessLookupError: pass
    try: os.unlink(pidfile)
    except FileNotFoundError: pass
sys.exit(result if result>=0 else 128-result)
`;
const cancel=String.raw`import os,sys,json,signal
try:
    with open(sys.argv[1]) as f: pid=json.load(f)
    if isinstance(pid,int) and pid>1: os.killpg(pid,signal.SIGKILL)
except (FileNotFoundError,ProcessLookupError,ValueError): pass
`;
export async function prepareWSL(job,toolchain){
  const result=await capture(toolchain.wsl,['-d',toolchain.distribution,'--exec','wslpath','-a','-u',job.dir]);
  if(result.code!==0||!result.output.trim().startsWith('/'))throw new Error('WSL could not access the temporary code folder.');
  job.linuxDir=result.output.trim();job.wsl=toolchain;
  await fs.writeFile(path.join(job.dir,'supervisor.py'),supervisor);
  job.cancelFile=path.join(job.dir,'cancelled');
}
export function wslInvocation(job,command,args,timeout){
  const translated=args.map(arg=>arg.startsWith(job.dir+path.sep)?job.linuxDir+'/'+path.basename(arg):arg);
  const executable=command.startsWith(job.dir+path.sep)?job.linuxDir+'/'+path.basename(command):command;
  job.linuxPidFile=job.linuxDir+'/process.json';
  return {command:job.wsl.wsl,args:['-d',job.wsl.distribution,'--exec','/usr/bin/python3',job.linuxDir+'/supervisor.py',job.linuxPidFile,job.linuxDir+'/cancelled',String(timeout/1000+2),job.linuxDir,executable,...translated]};
}
export async function stopWSL(job){
  await fs.writeFile(job.cancelFile,'stop');
  if(job.linuxPidFile)await capture(job.wsl.wsl,['-d',job.wsl.distribution,'--exec','/usr/bin/python3','-c',cancel,job.linuxPidFile],{timeout:3000});
}
