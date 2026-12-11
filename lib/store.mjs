import fs from 'node:fs/promises';
import {Buffer} from 'buffer';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { validateDocument, flatten, welcomeDocument } from './model.mjs';
import { completionDates } from './review.mjs';
import { arrangeDocuments } from './workspace.mjs';
import {validateTemplates} from './templates.mjs';
import {validateSettings} from './settings.mjs';
import { validateFolders } from './folders.mjs';
import { recoverDocumentTransaction } from './document-transaction.mjs';

export const hash = data => createHash('sha256').update(data).digest('hex');
const error = (message, status = 400) => Object.assign(new Error(message), { status });
export class Store {
  constructor(root) { this.root = path.resolve(root); this.queue = Promise.resolve(); }
  async init() {
    await fs.mkdir(this.root, { recursive: true }); this.root = await fs.realpath(this.root);
    for (const dir of ['assets', '.history', '.trash']) { await fs.mkdir(path.join(this.root, dir), { recursive: true }); await this.safe(dir); }
    await recoverDocumentTransaction(this);
    const marker = await this.safe('.initialized', false);
    try { await fs.access(marker); }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      const library = await this.list();
      const trash = await fs.readdir(await this.safe('.trash'));
      if (!library.documents.length && !library.errors.length && !trash.length) await this.save('welcome.borg', welcomeDocument(), null);
      await fs.writeFile(marker, 'borg\n', { flag: 'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
    }
  }
  async safe(relative, mustExist = true) {
    if (typeof relative !== 'string' || !relative || relative.includes('\\') || relative.split('/').some(p => p === '..' || p === '.' || !p) || path.isAbsolute(relative) || relative.includes(':')) throw error('Invalid path.');
    const candidate = path.resolve(this.root, relative);
    const checked = await fs.realpath(mustExist ? candidate : path.dirname(candidate));
    if (checked !== this.root && !checked.startsWith(this.root + path.sep)) throw error('Path is outside the document folder.', 403);
    // Reject links even if their target happens to be inside the folder.
    let current = this.root;
    for (const part of relative.split('/')) {
      current = path.join(current, part);
      try { if ((await fs.lstat(current)).isSymbolicLink()) throw error('Linked paths are not supported.', 403); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return candidate;
  }
  documentPath(id) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9 _./-]*\.borg$/.test(id) || id.split('/').some(x => x.startsWith('.'))) throw error('Invalid document name.');
    return this.safe(id, false);
  }
  async read(id) {
    const filename = await this.documentPath(id); const raw = await fs.readFile(filename, 'utf8');
    return { id, revision: hash(raw), document: validateDocument(JSON.parse(raw)) };
  }
  async list() {
    const documents = [], errors = [];
    const walk = async (dir = '') => {
      for (const entry of await fs.readdir(path.join(this.root, dir), { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink() || entry.name === 'assets') continue;
        const id = dir + entry.name;
        if (entry.isDirectory()) await walk(id + '/');
        else if (entry.name.endsWith('.borg')) {
          try { const { document, revision } = await this.read(id); const sections = flatten(document.sections); const plain = node => [node.text || '', node.attrs?.caption || node.attrs?.value || '', ...(node.content || []).map(plain)].join(' '); documents.push({ id, title: document.title, archived:document.archived===true, quickInbox:document.quickInbox===true, revision, tasks: sections.filter(s => s.status || s.completions?.length).map(({id,title,status,priority,deadline,scheduled,tags,completedOn,cancelledOn,repeat,completions}) => ({id,title,status,priority,deadline,scheduled,tags,completedOn,cancelledOn,repeat,completions})), text: sections.map(s => s.title + ' ' + s.tags.join(' ') + ' ' + plain(s.body)).join(' ').toLowerCase() }); }
          catch { errors.push({ id, message: 'This file could not be opened. It has been left untouched.' }); }
        }
      }
    };
    await walk();
    let workspace;
    try { workspace=await this.workspace(); }
    catch { workspace={order:[],pinned:[],revision:null};errors.push({id:'.workspace.json',message:'Document order could not be read.'}); }
    return { documents: arrangeDocuments(documents,workspace), errors, workspace };
  }
  async workspace() {
    let raw;try{raw=await fs.readFile(await this.safe('.workspace.json',false),'utf8');}catch(e){if(e.code!=='ENOENT')throw e;return {order:[],pinned:[],revision:null};}
    const value=JSON.parse(raw);this.validateWorkspace(value);return {...value,...validateFolders(value),revision:hash(raw)};
  }
  validateWorkspace(value) {
    validateTemplates(value?.templates);
    validateFolders(value || {}); if(value?.settings!==undefined)validateSettings(value.settings);
    for(const key of ['order','pinned'])if(!Array.isArray(value?.[key])||value[key].length>20000||value[key].some(id=>typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9 _./-]*\.borg$/.test(id)||id.split('/').some(p=>!p||p.startsWith('.')))||new Set(value[key]).size!==value[key].length)throw error('Invalid document order.');
  }
  saveWorkspace(value,revision) {
    return this.serial(async()=>{
      this.validateWorkspace(value);const current=await this.workspace();
      if(current.revision!==revision)throw error('Document order changed in another tab. Try again.',409);
      const next={order:value.order,pinned:value.pinned,...((value.settings??current.settings)!==undefined?{settings:validateSettings(value.settings??current.settings)}:{}),...validateFolders({folders:value.folders??current.folders,documentFolders:value.documentFolders??current.documentFolders})};
      next.templates=validateTemplates(value.templates??current.templates);
      const raw=JSON.stringify(next),filename=await this.safe('.workspace.json',false),temp=filename+'.'+randomUUID()+'.tmp';
      try {const handle=await fs.open(temp,'wx');try{await handle.writeFile(raw);await handle.sync();}finally{await handle.close();}await fs.rename(temp,filename);}
      finally{await fs.unlink(temp).catch(()=>{});}
      return {...next,revision:hash(raw)};
    });
  }
  serial(fn) { const next = this.queue.then(async()=>{if(this.pendingMove)await recoverDocumentTransaction(this);return fn();}); this.queue = next.catch(() => {}); return next; }
  save(id, document, revision) {
    return this.serial(() => this.saveUnlocked(id, document, revision));
  }
  // Internal: the caller must hold this store’s serial queue.
  async saveUnlocked(id, document, revision, archiveChange=false) {
      validateDocument(document); const filename = await this.documentPath(id);
      let old = null; try { old = await fs.readFile(filename, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if ((old === null ? null : hash(old)) !== revision) throw error('This document changed elsewhere. Download your edits, then reload the disk version.', 409);
      if(old!==null&&!archiveChange&&(JSON.parse(old).archived||!!document.archived!==!!JSON.parse(old).archived))throw error('Archived documents are read-only. Restore the document before editing.',409);
      completionDates(document,old===null?null:JSON.parse(old));
      validateDocument(document);
      const raw = JSON.stringify(document);
      if (old === raw) return { id, revision: hash(raw) };
      if (old !== null) await this.backupDocument(id,old);
      const temp = filename + '.' + randomUUID() + '.tmp';
      try {
        const handle = await fs.open(temp, 'wx'); try { await handle.writeFile(raw); await handle.sync(); } finally { await handle.close(); }
        await fs.rename(temp, filename);
      } finally { await fs.unlink(temp).catch(() => {}); }
      return { id, revision: hash(raw) };
  }


  setArchived(id,archived,revision) {
    return this.serial(async()=>{if(typeof archived!=='boolean')throw error('Invalid archive state.');const loaded=await this.read(id);if(loaded.revision!==revision)throw error('This document changed elsewhere. Reload before archiving.',409);loaded.document.archived=archived;return {...await this.saveUnlocked(id,loaded.document,revision,true),document:loaded.document};});
  }

  async backupDocument(id,old) {
        const history = await this.safe('.history');
        const prefix = hash(id).slice(0, 16) + '-';
        await fs.writeFile(path.join(history, prefix + Date.now() + '-' + randomUUID() + '.borg'), old, { flag: 'wx' });
        const backups = (await fs.readdir(history)).filter(f => f.startsWith(prefix)).sort();
        for (const f of backups.slice(0, -20)) await fs.unlink(path.join(history, f));
  }

  async batchTasks(groups, status) {
    if (!['TODO','DONE','CANCELLED'].includes(status) || !Array.isArray(groups) || !groups.length || groups.length>200) throw error('Invalid batch task update.');
    const files=new Set();
    for (const group of groups) {
      if (!group || typeof group.id!=='string' || files.has(group.id) || typeof group.revision!=='string' || !Array.isArray(group.sectionIds) || !group.sectionIds.length || group.sectionIds.length>5000 || group.sectionIds.some(id=>typeof id!=='string')) throw error('Invalid task selection.');
      files.add(group.id);
    }
    const updated=[], errors=[];
    // Each document is a single optimistic save. Report partial success across files.
    for (const group of groups) {
      try {
        const current=await this.read(group.id);
        if (current.revision!==group.revision) throw error('This document changed elsewhere. Refresh the agenda and try again.',409);
        const selected=new Set(group.sectionIds), tasks=flatten(current.document.sections).filter(s=>selected.has(s.id));
        if (tasks.length!==selected.size || tasks.some(s=>!s.status)) throw error('A selected task changed or no longer exists. Refresh the agenda.',409);
        tasks.forEach(s=>{s.status=status;});
        await this.save(group.id,current.document,current.revision);
        updated.push(...tasks.map(s=>({file:group.id,id:s.id})));
      } catch(e) { errors.push({id:group.id,message:e.status?e.message:e.code==='ENOENT'?'Document not found.':'Could not save this document.'}); }
    }
    return {updated,errors};
  }

  async purgeBatch(ids,confirm) {
    if(confirm!==true||!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)throw error('Invalid Trash selection.');
    const deleted=[],errors=[];for(const id of ids){try{await this.purge(id,true);deleted.push(id);}catch(e){errors.push({id,message:e.status?e.message:'Could not delete this entry.'});}}return {deleted,errors};
  }
  trashPath(trashId) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(trashId)) throw error('Invalid trash entry.');
    return this.safe('.trash/' + trashId);
  }
  async listTrash() {
    const entries = [], errors = [];
    for (const item of await fs.readdir(await this.safe('.trash'), { withFileTypes: true })) {
      if (!item.isDirectory() || item.isSymbolicLink()) continue;
      try {
        const dir = await this.trashPath(item.name);
        const metadata = JSON.parse(await fs.readFile(await this.safe('.trash/' + item.name + '/metadata.json'), 'utf8'));
        const doc = validateDocument(JSON.parse(await fs.readFile(await this.safe('.trash/' + item.name + '/document.borg'), 'utf8')));
        entries.push({ trashId: item.name, title: doc.title, originalId: metadata.originalId, deletedAt: metadata.deletedAt });
      } catch { errors.push({ trashId: item.name, message: 'This trash entry could not be read. Its files are untouched.' }); }
    }
    return { entries: entries.sort((a,b) => String(b.deletedAt).localeCompare(String(a.deletedAt))), errors };
  }
  trash(id, revision) {
    return this.serial(async () => {
      const current = await this.read(id);
      if (current.revision !== revision) throw error('This document changed elsewhere. Reopen it before moving it to Trash.', 409);
      const trashId = randomUUID(), deletedAt = new Date().toISOString();
      const parent = await this.safe('.trash');
      const dir = path.join(parent, trashId);
      await fs.mkdir(dir);
      await fs.writeFile(path.join(dir, 'metadata.json'), JSON.stringify({ originalId: id, deletedAt }), { flag: 'wx' });
      await fs.rename(await this.documentPath(id), path.join(dir, 'document.borg'));
      return { trashId, title: current.document.title, originalId: id, deletedAt };
    });
  }
  restore(trashId) {
    return this.serial(async () => {
      const dir = await this.trashPath(trashId);
      const metadataFile = await this.safe('.trash/' + trashId + '/metadata.json');
      const file = await this.safe('.trash/' + trashId + '/document.borg');
      const metadata = JSON.parse(await fs.readFile(metadataFile, 'utf8'));
      const raw = await fs.readFile(file, 'utf8');
      const document = validateDocument(JSON.parse(raw));
      let id = metadata.originalId, target;
      try { target = await this.documentPath(id); }
      catch(e) { if (e.code !== 'ENOENT') throw e; }
      if (target) {
        try { await fs.copyFile(file, target, fs.constants.COPYFILE_EXCL); }
        catch(e) { if (e.code !== 'EEXIST') throw e; target = null; }
      }
      if (!target) {
        // Preserve an existing file at the original path, or a missing parent folder.
        id = 'restored-' + randomUUID() + '.borg';
        target = await this.documentPath(id);
        await fs.copyFile(file, target, fs.constants.COPYFILE_EXCL);
      }
      await fs.unlink(file);
      await fs.unlink(metadataFile);
      await fs.rmdir(dir);
      return { id, revision: hash(raw), document };
    });
  }

  purge(trashId,confirmed) {
    return this.serial(async()=>{
      if(confirmed!==true)throw error('Confirm permanent deletion first.');
      const dir=await this.trashPath(trashId),file=await this.safe('.trash/'+trashId+'/document.borg'),metadataFile=await this.safe('.trash/'+trashId+'/metadata.json');
      const metadata=JSON.parse(await fs.readFile(metadataFile,'utf8'));
      const deletedAt=Date.parse(metadata.deletedAt);
      if(typeof metadata.originalId!=='string'||!Number.isFinite(deletedAt))throw error('This trash entry has invalid metadata.');
      if((await fs.readdir(dir)).some(name=>!['document.borg','metadata.json'].includes(name)))throw error('This trash entry contains unexpected files. It was left untouched.');
      const prefix=hash(metadata.originalId).slice(0,16)+'-';
      for(const name of await fs.readdir(await this.safe('.history')))if(name.startsWith(prefix)&&name.endsWith('.borg')) {
        const backup=await this.safe('.history/'+name);
        if((await fs.stat(backup)).mtimeMs<=deletedAt)await fs.unlink(backup);
      }
      await fs.unlink(file);await fs.unlink(metadataFile);await fs.rmdir(dir);
      return {deleted:true};
    });
  }

  async image(buffer, type) {
    const types = { 'image/png': ['png', b => b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))], 'image/jpeg': ['jpg', b => b[0] === 255 && b[1] === 216 && b[2] === 255], 'image/gif': ['gif', b => /^GIF8[79]a/.test(b.toString('ascii',0,6))], 'image/webp': ['webp', b => b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP'] };
    if (!types[type] || !types[type][1](buffer)) throw error('Choose a PNG, JPEG, GIF, or WebP image.');
    const name = hash(buffer) + '.' + types[type][0];
    const target = await this.safe('assets/' + name, false);
    try { await fs.writeFile(target, buffer, { flag: 'wx' }); } catch(e) { if (e.code !== 'EEXIST') throw e; }
    return { src: '/assets-local/' + name };
  }
}
