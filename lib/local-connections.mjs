import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {changeRoots,connectionError,describeRoots,fileDetails,overlapMessage,primaryRoot,rootSettings} from './connections.mjs';

const normalized=value=>['win32','darwin'].includes(process.platform)?value.toLowerCase():value;
function contains(parent,child) {
  const relative=path.relative(normalized(parent),normalized(child));
  return relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative);
}
const overlaps=(a,b)=>contains(a,b)||contains(b,a);
const absolute=value=>typeof value==='string'&&path.isAbsolute(value)&&!(/[\0\r\n]/.test(value))&&
  (process.platform!=='win32'||path.parse(value).root.length>1);

// Resolve existing ancestors, including symlinks, without creating directories
// when a library has no local preferences yet.
async function configurationPath(dir) {
  try {return await fs.realpath(dir);}
  catch(error) {
    if(error.code!=='ENOENT'||dir===path.dirname(dir))throw error;
    return path.join(await configurationPath(path.dirname(dir)),path.basename(dir));
  }
}

async function isAvailable(target,kind) {
  try {
    // A moved file or directory replaced by a link must not grant access to
    // another tree. The canonical target is recorded at explicit connection.
    const stat=await fs.lstat(target);
    return (kind==='file'?stat.isFile():stat.isDirectory())&&(await fs.realpath(target))===target;
  } catch {return false;}
}

export async function localConnections(store,settingsDir) {
  await fs.mkdir(store.root,{recursive:true});
  const primary=await fs.realpath(store.root);
  store.libraryId=createHash('sha256').update(primary).digest('hex').slice(0,32);
  const directory=await configurationPath(path.resolve(settingsDir,'libraries',store.libraryId));
  if(overlaps(directory,primary))throw new Error('Choose a document folder separate from Borg’s application settings.');
  store.metadataRoot=directory;
  const filename=path.join(directory,'connections.json');
  const roots=[primaryRoot(primary,path.basename(primary)||primary,primary)];
  let savedFormat;

  function checkSeparate(folder) {
    if(overlaps(folder,directory)||folder===path.parse(folder).root)throw connectionError('Choose a folder separate from Borg’s application settings.');
    if(store.roots.some(item=>overlaps(item.root,folder)))throw connectionError(overlapMessage,409);
  }
  store.roots=roots;
  // Only this per-user file can restore folder access. No library, workspace,
  // archive or document is ever consulted for additional paths.
  try {
    if(!(await fs.lstat(filename)).isFile())throw new Error('Invalid settings file.');
    const saved=JSON.parse(await fs.readFile(filename,'utf8'));
    if(!Array.isArray(saved)||saved[0]?.id!==''||saved[0].path!==primary)throw new Error('Invalid primary folder.');
    Object.assign(roots[0],rootSettings(saved[0],roots[0]));
    savedFormat=roots[0].format;
    for(const item of saved.slice(1)){
      if(typeof item.id!=='string'||!/^[a-f0-9]{16}$/.test(item.id)||roots.some(root=>root.id===item.id)||!absolute(item.path))throw new Error('Invalid connected folder.');
      checkSeparate(item.path);
      const details=item.kind==='file'?fileDetails(path.basename(item.path)):{};
      roots.push({id:item.id,path:item.path,root:item.path,...details,...rootSettings(item,details)});
    }
  } catch(error){
    if(error.code!=='ENOENT')throw new Error('Could not read Borg folder settings at '+filename+'.',{cause:error});
  }

  async function refresh() {
    await Promise.all(store.roots.slice(1).map(async item=>{item.offline=!(await isAvailable(item.root,item.kind));}));
  }
  await refresh();
  await store.init();
  // The initial format inferred from the files is only a first-run default.
  if(savedFormat)roots[0].format=savedFormat;
  return async function rootsAPI(method,body) {
    return store.serial(async()=>{
      await refresh();
      if(method==='GET')return describeRoots(store.roots);
      let connected;
      if(body?.action==='connect'){
        const file=body.kind==='file';
        if(!absolute(body.path))throw connectionError('Enter the full path to an existing '+(file?'file.':'folder.'));
        let root;
        try {
          if(file&&!(await fs.lstat(body.path)).isFile())throw new Error('Not a regular file.');
          root=await fs.realpath(body.path);
        } catch {throw connectionError('Could not open that location. Check the path and permissions.');}
        checkSeparate(root);
        if(!(await isAvailable(root,body.kind)))throw connectionError('Choose an existing '+(file?'file.':'folder.'));
        const name=path.basename(root);
        connected={root,path:root,name,...(file?fileDetails(name):{})};
      }
      const next=changeRoots(store.roots,body,connected);
      if(next!==store.roots) {
        const data=next.map(({id,name,path,format,agenda,kind})=>({id,name,path,format,agenda,kind}));
        const temp=filename+'.'+randomUUID()+'.tmp';
        await fs.mkdir(directory,{recursive:true,mode:0o700});
        try {
          await fs.writeFile(temp,JSON.stringify(data),{flag:'wx',mode:0o600});
          await fs.rename(temp,filename);
        } finally {await fs.unlink(temp).catch(()=>{});}
        store.roots=next;
      }
      return describeRoots(store.roots);
    });
  };
}
