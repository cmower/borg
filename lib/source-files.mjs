import fs from 'node:fs/promises';
import path from 'node:path';
import { Buffer } from 'buffer';
import { randomUUID } from 'node:crypto';
import { parseNativeOrg } from './native-org.mjs';
import { validateDocument } from './model.mjs';
import { isOrg } from './locations.mjs';

export const problem=(message,status=400)=>Object.assign(new Error(message),{status});
export const conflict=()=>problem('The file changed outside Borg. Review both versions before saving.',409);
export async function utf8(filename) {
  const bytes=await fs.readFile(filename), raw=bytes.toString('utf8');
  if(!Buffer.from(raw).equals(bytes)||raw.includes('\0'))throw problem('Open this file as UTF-8 before editing it in Borg.');
  return raw;
}
export function decode(id,raw) {
  if(!isOrg(id))return {document:validateDocument(JSON.parse(raw))};
  const {document,warnings}=parseNativeOrg(raw,{id});
  return {document:validateDocument(document),source:raw,warnings};
}
async function stat(filename) {
  try{return await fs.lstat(filename);}
  catch(e){if(e.code!=='ENOENT')throw e;return null;}
}
export const autoName=filename=>path.join(path.dirname(filename),'#'+path.basename(filename)+'#');
export async function emacsState(filename) {
  // Emacs locks can be dangling symlinks. Never follow or remove them.
  const [lock,auto,file]=await Promise.all([stat(path.join(path.dirname(filename),'.#'+path.basename(filename))),stat(autoName(filename)),stat(filename)]);
  return {lock:!!lock,emacsRecovery:!!(auto?.isFile()&&auto.mtimeMs>=(file?.mtimeMs??0))};
}
export async function checkWriter(filename) {
  const {lock,emacsRecovery}=await emacsState(filename);
  if(lock)throw problem('Emacs may have unsaved edits. Save or close the file there, then review changes.',409);
  if(emacsRecovery)throw problem('Found a recent Emacs auto-save. Review it in Emacs or save a separate copy.',409);
}

// Stage on the destination volume. Compare again after backup and staging,
// just before commit. Every replacement has a recovery copy.
export async function writeChecked(store,id,filename,old,raw) {
  // A browser file picker grants access to the selected file only. Stage in
  // private storage and let createWritable atomically commit that handle.
  const stage=process.platform==='browser'&&store.location(id).root.kind==='file'?store.metadataRoot:path.dirname(filename);
  const temp=path.join(stage,'.borg-'+randomUUID()+'.tmp');
  const mode=old===null?undefined:(await fs.stat(filename)).mode;
  const handle=await fs.open(temp,'wx',mode==null?0o600:mode&0o777);
  try {
    try{await handle.writeFile(raw);await handle.sync();}finally{await handle.close();}
    if(old!==null)await store.backupDocument(id,old);
    if(isOrg(id)&&old!==null)await store.backupDocument(id,raw);
    if(filename!==await store.documentPath(id))throw conflict();
    if(isOrg(id))await checkWriter(filename);
    if(old===null) {
      await fs.copyFile(temp,filename,fs.constants.COPYFILE_EXCL);
    } else {
      const latest=await utf8(filename).catch(e=>{if(e.code==='ENOENT')throw conflict();throw e;});
      if(latest!==old)throw conflict();
      await fs.rename(temp,filename);
    }
  } finally {await fs.unlink(temp).catch(()=>{});}
}
