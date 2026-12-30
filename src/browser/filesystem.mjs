import {Buffer} from 'buffer';

// A deliberately small fs/promises adapter for Borg's shared Store. All paths
// are rooted in the explicitly selected directory; no machine paths exist here.
export class BrowserFileSystem {
  constructor(root) { this.root = root; this.constants = {COPYFILE_EXCL: 1}; }
  parts(path) {
    if (typeof path !== 'string' || (path !== '/library' && !path.startsWith('/library/'))) throw new Error('Path is outside the selected folder.');
    const parts = path.slice('/library'.length).split('/').filter(Boolean);
    if (parts.some(p => p === '.' || p === '..' || /[\\:\x00-\x1f]/.test(p))) throw new Error('Invalid file path.');
    return parts;
  }
  async call(fn) {
    try { return await fn(); } catch (e) {
      if (e.name === 'NotFoundError') throw Object.assign(new Error('File not found.'), {code:'ENOENT'});
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') throw Object.assign(new Error('Folder access was lost. Keep this tab open to download unsaved edits, then reconnect to your folder.'), {status:403});
      throw e;
    }
  }
  async directory(parts, create = false) {
    let dir = this.root;
    for (const part of parts) dir = await this.call(() => dir.getDirectoryHandle(part, {create}));
    return dir;
  }
  async parent(path) { const parts = this.parts(path), name = parts.pop(); if (!name) throw new Error('Cannot modify the library root.'); return [await this.directory(parts), name]; }
  async handle(path) {
    const parts = this.parts(path); if (!parts.length) return this.root;
    const [dir,name] = await this.parent(path);
    try { return await this.call(() => dir.getFileHandle(name)); }
    catch(e) { if(e.name !== 'TypeMismatchError') throw e; return this.call(() => dir.getDirectoryHandle(name)); }
  }
  async access(path) { await this.handle(path); }
  async realpath(path) { await this.access(path); return path; }
  async lstat(path) { const h = await this.handle(path), file = h.kind === 'file' ? await this.call(() => h.getFile()) : null; return {isSymbolicLink:()=>false,isFile:()=>h.kind==='file',isDirectory:()=>h.kind==='directory',mtimeMs:file?.lastModified||0}; }
  async stat(path) { return this.lstat(path); }
  async mkdir(path, options = {}) {
    const parts = this.parts(path); if (!parts.length) return;
    if (options.recursive) { await this.directory(parts,true); return; }
    const [dir,name] = await this.parent(path);
    try { await this.handle(path); throw Object.assign(new Error('File exists.'),{code:'EEXIST'}); } catch(e) { if(e.code !== 'ENOENT') throw e; }
    await this.call(() => dir.getDirectoryHandle(name,{create:true}));
  }
  async readdir(path, options = {}) {
    const dir = await this.directory(this.parts(path)), result=[];
    await this.call(async()=>{ for await (const [name,h] of dir.entries()) result.push(options.withFileTypes ? {name,isFile:()=>h.kind==='file',isDirectory:()=>h.kind==='directory',isSymbolicLink:()=>false} : name); });
    return result;
  }
  async readFile(path, encoding) {
    const h = await this.handle(path); if(h.kind !== 'file') throw new Error('Expected a file.');
    const file = await this.call(() => h.getFile());
    return this.call(async()=>encoding === 'utf8' ? await file.text() : Buffer.from(await file.arrayBuffer()));
  }
  async writeFile(path, data, options = {}) {
    const [dir,name] = await this.parent(path);
    if (options.flag === 'wx') {
      try { await this.handle(path); throw Object.assign(new Error('File exists.'),{code:'EEXIST'}); } catch(e) { if(e.code !== 'ENOENT') throw e; }
    }
    const h = await this.call(() => dir.getFileHandle(name,{create:true}));
    await this.call(async()=>{
      const writer = await h.createWritable();
      try { await writer.write(data); await writer.close(); }
      catch(e) { await writer.abort().catch(()=>{}); throw e; }
    });
  }
  async open(path, flag) {
    await this.writeFile(path, '', {flag}); let data='';
    return {writeFile:async value=>{data=value;},sync:async()=>{},close:async()=>this.writeFile(path,data)};
  }
  async unlink(path) { const [dir,name] = await this.parent(path); const h = await this.handle(path); if(h.kind !== 'file') throw new Error('Expected a file.'); await this.call(()=>dir.removeEntry(name)); }
  async rmdir(path) { const [dir,name] = await this.parent(path); await this.call(()=>dir.removeEntry(name)); }
  async copyFile(from,to,flags) { const data=await this.readFile(from); await this.writeFile(to,data,{flag:flags===this.constants.COPYFILE_EXCL?'wx':undefined}); }
  async rename(from,to) {
    // FSA does not offer portable file moves. createWritable swaps the complete
    // destination on close; delete the source only after that succeeds. Store's
    // durable journal retains recovery for multi-document operations.
    await this.copyFile(from,to); await this.unlink(from);
  }
}
let current;
export function mountDirectory(handle) { current = handle ? new BrowserFileSystem(handle) : undefined; }
export default new Proxy({}, {get:(_,key)=>{if(!current)throw new Error('Choose a folder first.');const value=current[key];return typeof value==='function'?value.bind(current):value;}});
