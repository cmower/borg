import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { validateDocument, flatten, welcomeDocument } from './model.mjs';

export const hash = data => createHash('sha256').update(data).digest('hex');
const error = (message, status = 400) => Object.assign(new Error(message), { status });
export class Store {
  constructor(root) { this.root = path.resolve(root); this.queue = Promise.resolve(); }
  async init() {
    await fs.mkdir(this.root, { recursive: true }); this.root = await fs.realpath(this.root);
    for (const dir of ['assets', '.history', '.trash']) { await fs.mkdir(path.join(this.root, dir), { recursive: true }); await this.safe(dir); }
    if (!(await fs.readdir(this.root)).some(f => f.endsWith('.borg'))) await this.save('welcome.borg', welcomeDocument(), null);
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
          try { const { document, revision } = await this.read(id); const sections = flatten(document.sections); const plain = node => [node.text || '', ...(node.content || []).map(plain)].join(' '); documents.push({ id, title: document.title, revision, tasks: sections.filter(s => s.status).map(({id,title,status,priority,deadline,scheduled,tags}) => ({id,title,status,priority,deadline,scheduled,tags})), text: sections.map(s => s.title + ' ' + s.tags.join(' ') + ' ' + plain(s.body)).join(' ').toLowerCase() }); }
          catch { errors.push({ id, message: 'This file could not be opened. It has been left untouched.' }); }
        }
      }
    };
    await walk(); return { documents: documents.sort((a,b) => a.title.localeCompare(b.title)), errors };
  }
  serial(fn) { const next = this.queue.then(fn); this.queue = next.catch(() => {}); return next; }
  save(id, document, revision) {
    return this.serial(async () => {
      validateDocument(document); const filename = await this.documentPath(id);
      let old = null; try { old = await fs.readFile(filename, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if ((old === null ? null : hash(old)) !== revision) throw error('This document changed elsewhere. Download your edits, then reload the disk version.', 409);
      const raw = JSON.stringify(document);
      if (old === raw) return { id, revision: hash(raw) };
      if (old !== null) {
        const history = await this.safe('.history');
        const prefix = hash(id).slice(0, 16) + '-';
        await fs.writeFile(path.join(history, prefix + Date.now() + '-' + randomUUID() + '.borg'), old, { flag: 'wx' });
        const backups = (await fs.readdir(history)).filter(f => f.startsWith(prefix)).sort();
        for (const f of backups.slice(0, -20)) await fs.unlink(path.join(history, f));
      }
      const temp = filename + '.' + randomUUID() + '.tmp';
      try {
        const handle = await fs.open(temp, 'wx'); try { await handle.writeFile(raw); await handle.sync(); } finally { await handle.close(); }
        await fs.rename(temp, filename);
      } finally { await fs.unlink(temp).catch(() => {}); }
      return { id, revision: hash(raw) };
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
