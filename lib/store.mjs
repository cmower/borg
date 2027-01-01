import {fileId,validRelative,splitDocumentId,isOrg} from './locations.mjs';
import {patchNativeOrg} from './native-org.mjs';
import {bodyText} from './references.mjs';
import {utf8,decode,checkWriter,autoName,emacsState,conflict,writeChecked} from './source-files.mjs';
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
    this.roots??=[{id:'',root:this.root,name:path.basename(this.root),format:'borg',agenda:true}];
    this.roots[0].root=this.root;
    // A directory of existing Org notes must not acquire Borg housekeeping
    // files. Installed and hosted adapters provide private storage for these.
    const entries=await fs.readdir(this.root,{withFileTypes:true});
    if(this.metadataRoot&&!entries.some(e=>['.initialized','.workspace.json'].includes(e.name))) {
      const known=await fs.access(path.join(this.metadataRoot,'.initialized')).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e;});
      const containsOrg=async (items,base)=>{
        for(const item of items)if(!item.isSymbolicLink()&&!item.name.startsWith('.')&&item.name!=='assets') {
          if(item.isFile()&&isOrg(item.name))return true;
          if(item.isDirectory()){
            const folder=path.join(base,item.name);
            if(await containsOrg(await fs.readdir(folder,{withFileTypes:true}),folder))return true;
          }
        }
        return false;
      };
      if(known||(!entries.some(e=>/\.borg$/i.test(e.name))&&await containsOrg(entries,this.root))){
        await fs.mkdir(this.metadataRoot,{recursive:true});
        this.metadata=await fs.realpath(this.metadataRoot);
        this.roots[0].format='org';
      }
    }
    for(const dir of this.metadata?['.history','.trash']:['assets','.history','.trash']){
      await fs.mkdir(await this.safe(dir,false),{recursive:true});await this.safe(dir);
    }
    await recoverDocumentTransaction(this);
    const marker = await this.safe('.initialized', false);
    try { await fs.access(marker); }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      const library = await this.list({primary:true});
      const trash = await fs.readdir(await this.safe('.trash'));
      if (!this.metadata && !library.documents.length && !library.errors.length && !trash.length) await this.save('welcome.borg', welcomeDocument(), null);
      await fs.writeFile(marker, 'borg\n', { flag: 'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
    }
  }
  async safe(relative, mustExist = true, base) {
    base??=this.metadata&&typeof relative==='string'&&relative.startsWith('.')?this.metadata:this.root;
    if (typeof relative !== 'string' || !relative || relative.includes('\\') || relative.split('/').some(p => p === '..' || p === '.' || !p) || path.isAbsolute(relative) || relative.includes(':')) throw error('Invalid path.');
    const candidate = path.resolve(base, relative);
    const checked = await fs.realpath(mustExist ? candidate : path.dirname(candidate));
    if (checked !== base && !checked.startsWith(base + path.sep)) throw error('Path is outside the document folder.', 403);
    // Reject links even if their target happens to be inside the folder.
    let current = base;
    for (const part of relative.split('/')) {
      current = path.join(current, part);
      try { if ((await fs.lstat(current)).isSymbolicLink()) throw error('Linked paths are not supported.', 403); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return candidate;
  }
  location(id) {
    const parts=splitDocumentId(id);
    if(!parts)throw error('Invalid document name.');
    const root=this.roots.find(r=>r.id===parts.rootId);
    if(!root||root.offline)throw error('Reconnect this file or folder to open the document.',404);
    if(root.kind==='file'&&parts.relative!==root.filename)throw error('Only the selected file is connected.',403);
    return {...parts,root};
  }
  async documentPath(id) {
    const {relative,root}=this.location(id);
    if(root.kind==='file'){
      // The grant names one regular file. Never treat its parent as a root.
      if(!(await fs.lstat(root.root)).isFile()||(await fs.realpath(root.root))!==root.root)throw error('The connected file changed location. Reconnect it.',403);
      return root.root;
    }
    return this.safe(relative,false,root.root);
  }
  async read(id) {
    const filename=await this.documentPath(id),raw=await utf8(filename);
    return {id,revision:hash(raw),...decode(id,raw),...(isOrg(id)?await emacsState(filename):{})};
  }
  // Use a content revision, never just the modification time. Emacs can
  // replace a file without changing its size or its timestamp granularity.
  async indexFile(id) {
    const raw=await utf8(await this.documentPath(id)),revision=hash(raw);
    this.index??=new Map();
    const cached=this.index.get(id);
    if(cached?.revision===revision)return cached;
    const {document}=decode(id,raw);
    const sections=flatten(document.sections);
    const text=sections.map(s=>s.title+' '+s.tags.join(' ')+' '+bodyText(s.body));
    if(document.body)text.unshift(bodyText(document.body));
    const tasks=sections.filter(s=>s.status||s.completions?.length)
      .map(({id,title,status,priority,deadline,scheduled,tags,completedOn,cancelledOn,repeat,completions})=>
        ({id,title,status,priority,deadline,scheduled,tags,completedOn,cancelledOn,repeat,completions}));
    const info={id,revision,title:document.title,archived:document.archived===true,quickInbox:document.quickInbox===true,
      tasks,text:text.join(' ').toLowerCase()};
    this.index.set(id,info);
    return info;
  }
  async list({primary=false}={}) {
    const documents=[],errors=[],directories=[];
    const record=async(root,relative)=>{
      const id=fileId(root.id,relative);
      try {documents.push({...await this.indexFile(id),rootId:root.id,relative,agenda:root.agenda!==false});}
      catch {errors.push({id,message:'This file could not be opened. It has been left untouched.'});}
    };
    const walk=async(root,dir='')=>{
      if(root.kind==='file')return record(root,root.filename);
      let entries;
      try{if(!dir&&(await fs.realpath(root.root))!==root.root)throw error('Folder changed.');
        entries=await fs.readdir(dir?await this.safe(dir,true,root.root):root.root,{withFileTypes:true});}
      catch{errors.push({id:fileId(root.id,dir||root.name),message:'Folder unavailable. Check access or reconnect it.'});return;}
      for(const entry of entries) {
        if(!validRelative(entry.name)||entry.isSymbolicLink()||entry.name==='assets')continue;
        const relative=(dir?dir+'/':'')+entry.name, id=fileId(root.id,relative);
        if(splitDocumentId(id)?.rootId!==root.id&&/\.b?org$/i.test(relative))continue;
        if(entry.isDirectory()){
          if(/^@[0-9a-f]{16}$/.test(entry.name)&&!dir)continue;
          directories.push({rootId:root.id,relative});await walk(root,relative);
        } else if(entry.isFile()&&splitDocumentId(id))await record(root,relative);
      }
    };
    for(const root of this.roots)if(!root.offline&&(!primary||!root.id))await walk(root);
    if(!primary&&this.index){
      const live=new Set(documents.map(d=>d.id));
      for(const id of this.index.keys())if(!live.has(id))this.index.delete(id);
    }
    let workspace;
    try { workspace=await this.workspace(); }
    catch { workspace={order:[],pinned:[],revision:null};errors.push({id:'.workspace.json',message:'Document order could not be read.'}); }
    return { documents: arrangeDocuments(documents,workspace), errors, workspace, directories };
  }
  async workspace() {
    let raw;try{raw=await fs.readFile(await this.safe('.workspace.json',false),'utf8');}catch(e){if(e.code!=='ENOENT')throw e;return {order:[],pinned:[],revision:null};}
    const value=JSON.parse(raw);this.validateWorkspace(value);return {...value,...validateFolders(value),revision:hash(raw)};
  }
  validateWorkspace(value) {
    validateTemplates(value?.templates);
    validateFolders(value || {}); if(value?.settings!==undefined)validateSettings(value.settings);
    for(const key of ['order','pinned'])if(!Array.isArray(value?.[key])||value[key].length>20000||value[key].some(id=>!splitDocumentId(id))||new Set(value[key]).size!==value[key].length)throw error('Invalid document order.');
  }
  saveWorkspace(value,revision) {
    return this.serial(()=>this.saveWorkspaceUnlocked(value,revision));
  }
  async saveWorkspaceUnlocked(value,revision) {
    this.validateWorkspace(value);const current=await this.workspace();
    if(current.revision!==revision)throw error('Document order changed in another tab. Try again.',409);
    const next={order:value.order,pinned:value.pinned,...((value.settings??current.settings)!==undefined?{settings:validateSettings(value.settings??current.settings)}:{}),...validateFolders({folders:value.folders??current.folders,documentFolders:value.documentFolders??current.documentFolders})};
    next.templates=validateTemplates(value.templates??current.templates);
    const raw=JSON.stringify(next),filename=await this.safe('.workspace.json',false),temp=filename+'.'+randomUUID()+'.tmp';
    try {const handle=await fs.open(temp,'wx');try{await handle.writeFile(raw);await handle.sync();}finally{await handle.close();}await fs.rename(temp,filename);}
    finally{await fs.unlink(temp).catch(()=>{});}
    return {...next,revision:hash(raw)};
  }
  serial(fn) { const next = this.queue.then(async()=>{if(this.pendingMove)await recoverDocumentTransaction(this);return fn();}); this.queue = next.catch(() => {}); return next; }
  save(id,document,revision,options={}) {
    return this.serial(()=>this.saveUnlocked(id,document,revision,false,options));
  }
  async saveUnlocked(id,document,revision,archiveChange=false,{source,baseDocument}={}) {
    if(revision===null&&this.location(id).root.kind==='file')throw error('Choose a folder for the new document.');
    const filename=await this.documentPath(id);
    let old=null;
    try{old=await utf8(filename);}catch(e){if(e.code!=='ENOENT')throw e;}
    if((old===null?null:hash(old))!==revision)throw conflict();
    let raw,projection;
    if(isOrg(id)){
      if(archiveChange)throw error('Archive is available for Borg documents only.');
      if(source!==undefined){
        if(typeof source!=='string'||source.includes('\0')||Buffer.from(source).toString('utf8')!==source)throw error('Invalid Org source.');
        raw=source;
      }else{
        if(old===null)throw error('Create an Org document with source text.');
        const previous=baseDocument?validateDocument(baseDocument):decode(id,old).document;
        validateDocument(document);
        completionDates(document,previous);
        raw=patchNativeOrg(old,previous,document,{id});
      }
      projection=decode(id,raw);
    }else{
      validateDocument(document);
      const previous=old===null?null:JSON.parse(old);
      if(previous&&!archiveChange&&(previous.archived||!!document.archived!==!!previous.archived))throw error('Archived documents are read-only. Restore the document before editing.',409);
      completionDates(document,previous);
      raw=JSON.stringify(validateDocument(document));
    }
    if(old!==raw) {
      if(isOrg(id))await checkWriter(filename);
      await writeChecked(this,id,filename,old,raw);
    }
    return {id,revision:hash(raw),...projection};
  }
  setArchived(id,archived,revision) {
    return this.serial(async()=>{if(typeof archived!=='boolean')throw error('Invalid archive state.');const loaded=await this.read(id);if(loaded.revision!==revision)throw error('This document changed elsewhere. Reload before archiving.',409);loaded.document.archived=archived;return {...await this.saveUnlocked(id,loaded.document,revision,true),document:loaded.document};});
  }

  async historyFolder(id) {
    if(!this.location(id).rootId||!this.metadataRoot)return this.safe('.history');
    // A linked directory may be private even when the main library is shared.
    const folder=await this.safe('linked-history',false,this.metadataRoot);
    await fs.mkdir(folder,{recursive:true,mode:0o700});
    return this.safe('linked-history',true,this.metadataRoot);
  }
  async versionEntries(id,history) {
    const prefix=hash(id).slice(0,16)+'-';
    return (await fs.readdir(history))
      .filter(n=>n.startsWith(prefix)&&/^[a-f0-9]{16}-\d+-(?:[a-f0-9-]{36}\.borg|[a-f0-9]{64}\.org|[a-f0-9-]{36}\.org)$/.test(n))
      .sort().reverse().map(key=>({key,time:Number(key.split('-')[1]),kind:'backup'}));
  }
  async backupDocument(id,raw) {
    const history=await this.historyFolder(id),prefix=hash(id).slice(0,16)+'-';
    const entries=await this.versionEntries(id,history),org=isOrg(id);
    const suffix=org?hash(raw)+'.org':randomUUID()+'.borg';
    if(org&&entries[0]?.key.endsWith(suffix))return;
    const time=Math.max(Date.now(),(entries[0]?.time||0)+1);
    await fs.writeFile(path.join(history,prefix+time+'-'+suffix),raw,{flag:'wx',mode:0o600});
    // Org also retains Borg's latest text. If Emacs subsequently saves an
    // older buffer over it, that text is still available after a restart.
    for(const {key} of entries.slice(org?20:19))await fs.unlink(path.join(history,key));
  }
  async versions(id) {
    const entries=await this.versionEntries(id,await this.historyFolder(id));
    if(isOrg(id)&&entries.length){
      const raw=await utf8(await this.documentPath(id)).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});
      if(raw!==null&&entries[0].key.endsWith(hash(raw)+'.org'))entries.shift();
    }
    return entries.slice(0,20);
  }
  async version(id,key) {
    let filename;
    if(key==='emacs'&&isOrg(id)){
      filename=autoName(await this.documentPath(id));
      if(!(await fs.lstat(filename)).isFile())throw error('Cannot open this auto-save.');
    }else{
      if(!(await this.versions(id)).some(item=>item.key===key))throw error('That version is no longer available.',404);
      filename=await this.safe(key,true,await this.historyFolder(id));
    }
    const raw=await utf8(filename);
    return {id,revision:hash(raw),...decode(id,raw)};
  }
  async assetPath(name) {
    if(!/^[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(name))throw error('Invalid image name.');
    for(const root of this.roots.filter(r=>!r.offline&&r.kind!=='file')){
      try{return await this.safe('assets/'+name,true,root.root);}catch(e){if(e.code!=='ENOENT')throw e;}
    }
    throw error('Image unavailable.',404);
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
      if(isOrg(id)||this.location(id).rootId)throw error('Use your file manager to remove a linked or Org file.');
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
      if(!splitDocumentId(id)||isOrg(id)||splitDocumentId(id).rootId)throw error('Invalid Trash destination.');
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

  // Attachments travel with the folder containing the edited document. A
  // single-file grant never implies permission to write into another folder.
  documentImage(buffer, type, id) {
    return this.serial(async()=>{
      if(id===null&&this.roots.length===1)return this.image(buffer,type);
      const {root}=this.location(id);
      if(isOrg(id))throw error('Use a file link in Org source, or save as Borg to embed images.');
      if(root.kind==='file')throw error('To insert images, disconnect this file and connect its containing folder.',403);
      await fs.access(await this.documentPath(id));
      return this.image(buffer,type,root);
    });
  }

  async image(buffer, type, root=this.roots[0]) {
    const types = { 'image/png': ['png', b => b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))], 'image/jpeg': ['jpg', b => b[0] === 255 && b[1] === 216 && b[2] === 255], 'image/gif': ['gif', b => /^GIF8[79]a/.test(b.toString('ascii',0,6))], 'image/webp': ['webp', b => b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP'] };
    if (!types[type] || !types[type][1](buffer)) throw error('Choose a PNG, JPEG, GIF, or WebP image.');
    const name = hash(buffer) + '.' + types[type][0];
    await fs.mkdir(await this.safe('assets',false,root.root),{recursive:true});
    const target = await this.safe('assets/' + name, false,root.root);
    try { await fs.writeFile(target, buffer, { flag: 'wx' }); } catch(e) { if (e.code !== 'EEXIST') throw e; }
    return { src: '/assets-local/' + name };
  }
}
