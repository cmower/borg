import fs from 'node:fs/promises';
import {Buffer} from 'buffer';
import {createHash,randomUUID} from 'node:crypto';
import {validateDocument} from './model.mjs';

const digest=raw=>createHash('sha256').update(raw).digest('hex');
const conflict=()=>Object.assign(new Error('A document changed during the move. Reload Borg before trying again.'),{status:409});
const journalName='.pending-move.json';
async function writeAtomic(filename,raw) {
  const temp=filename+'.'+randomUUID()+'.tmp';
  try {const file=await fs.open(temp,'wx');try{await file.writeFile(raw);await file.sync();}finally{await file.close();}await fs.rename(temp,filename);}
  finally {await fs.unlink(temp).catch(()=>{});}
}
// A durable journal completes interrupted multi-document moves after restart.
// Never replace an independently changed file: leave the journal for recovery.
export async function recoverDocumentTransaction(store) {
  const filename=await store.safe(journalName,false);let raw;
  try {raw=await fs.readFile(filename,'utf8');}catch(e){if(e.code==='ENOENT'){store.pendingMove=false;return;}throw e;}
  store.pendingMove=true;
  const journal=JSON.parse(raw);
  if(journal.version!==1||!Array.isArray(journal.entries)||!journal.entries.length)throw new Error('Invalid pending move journal.');
  const entries=[],paths=new Set();
  for(const entry of journal.entries) {
    if(!entry.id?.endsWith('.borg')||entry.id.startsWith('@')||typeof entry.after!=='string'||typeof entry.before!=='string')throw new Error('Invalid pending move entry.');
    validateDocument(JSON.parse(entry.after));
    const target=await store.documentPath(entry.id),current=await fs.readFile(target,'utf8'),revision=digest(current);
    const key=process.platform==='win32'?target.toLowerCase():target;
    if(paths.has(key))throw new Error('Duplicate document in pending move journal.');paths.add(key);
    if(revision!==entry.before&&revision!==digest(entry.after))throw Object.assign(new Error('An interrupted section move needs recovery because a document changed outside Borg. The originals are in .history and the move is retained in .pending-move.json. No conflicting file was overwritten.'),{status:409});
    entries.push({...entry,target,done:revision===digest(entry.after)});
  }
  for(const entry of entries)if(!entry.done){
    if(digest(await fs.readFile(entry.target,'utf8'))!==entry.before)throw conflict();
    await writeAtomic(entry.target,entry.after);
  }
  await fs.unlink(filename);store.pendingMove=false;
}
// Call only while holding Store.serial. Structural moves deliberately do not
// apply task-completion transitions: moving a DONE task is not completing it.
export async function commitDocuments(store,changes) {
  const entries=[],paths=new Set();
  for(const change of changes) {
    validateDocument(change.document);
    const filename=await store.documentPath(change.id),old=await fs.readFile(filename,'utf8');
    const key=process.platform==='win32'?filename.toLowerCase():filename;
    if(paths.has(key))throw new Error('Duplicate document in move.');paths.add(key);
    if(digest(old)!==change.revision)throw conflict();
    if(JSON.parse(old).archived||change.document.archived)throw Object.assign(new Error('Archived documents are read-only. Restore them before moving sections.'),{status:409});
    const after=JSON.stringify(change.document);
    if(old!==after)entries.push({id:change.id,before:change.revision,after,old});
  }
  if(!entries.length)return changes.map(c=>({id:c.id,revision:c.revision,document:c.document}));
  const journal=JSON.stringify({version:1,entries:entries.map(({old,...entry})=>entry)});
  if(Buffer.byteLength(journal)>128*1024*1024)throw Object.assign(new Error('This move affects more than 128 MB of documents. Move a smaller section.'),{status:400});
  for(const entry of entries)await store.backupDocument(entry.id,entry.old);
  await writeAtomic(await store.safe(journalName,false),journal);store.pendingMove=true;
  await recoverDocumentTransaction(store);
  return changes.map(c=>({id:c.id,revision:digest(JSON.stringify(c.document)),document:c.document}));
}
