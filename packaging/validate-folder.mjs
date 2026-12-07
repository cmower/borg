import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
export async function validateFolder(folder,app) {
  if(!folder || !path.isAbsolute(folder) || /[\0\r\n]/.test(folder)) throw new Error('Choose an absolute folder path.');
  const root=path.resolve(folder), install=path.resolve(app);
  const normalize=p=>process.platform==='win32'?p.toLowerCase():p;
  const contains=(parent,child)=>normalize(parent)===normalize(child)||normalize(child).startsWith(normalize(parent)+path.sep);
  // Neither may contain the other: this also rejects the home/drive root.
  if(contains(install,root)||contains(root,install)) throw new Error('Choose a document folder separate from the application folder, such as your home folder’s borg directory.');
  await fs.mkdir(root,{recursive:true});
  const real=await fs.realpath(root);
  let realApp; try{realApp=await fs.realpath(install);}catch(e){if(e.code!=='ENOENT')throw e;realApp=install;}
  if(contains(realApp,real)||contains(real,realApp)) throw new Error('This folder links to the application folder. Please choose another location.');
  const check=path.join(real,'.borg-install-check-'+randomUUID());
  await fs.writeFile(check,'',{flag:'wx'});await fs.unlink(check);
  return real;
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {await validateFolder(...process.argv.slice(2));}
  catch(e) {console.error(e.message);process.exitCode=1;}
}
