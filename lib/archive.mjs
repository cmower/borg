import {mergeTemplates} from './templates.mjs';
import fs from 'node:fs/promises';
import {Buffer} from 'buffer';
import path from 'node:path';
import {resolveOrgLinks} from './org-links.mjs';
import { randomBytes, randomUUID } from 'node:crypto';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { validateDocument } from './model.mjs';
import { portableDocumentJSON } from './portable.mjs';
import { importOrg, orgImagePaths } from './org.mjs';
import { exportOrg, orgFilename } from './org-export.mjs';
import { visitBody, visitDocumentBodies } from './references.mjs';
import { linkedTarget, documentHref } from './links.mjs';
import { mergeFolderWorkspace } from './folders.mjs';

export const archiveLimits = { upload: 64 * 1024 * 1024, expanded: 256 * 1024 * 1024, file: 12 * 1024 * 1024, entries: 2000 };
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const imageType = name => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' })[name.split('.').at(-1).toLowerCase()];
function safeEntry(name) {
  if (!name || name.length > 500 || /[\\:\x00-\x1f]/.test(name) || name.startsWith('/') || name.split('/').some(p => p === '.' || p === '..')) fail('The ZIP contains an unsafe path.');
}
export function unpackArchive(bytes) {
  if (bytes.length > archiveLimits.upload) fail('ZIP files must be smaller than 64 MB.');
  let total = 0, count = 0; const names = new Set();
  try {
    const files = unzipSync(bytes, { filter(entry) {
      safeEntry(entry.name); const key = entry.name.toLowerCase();
      if (names.has(key)) fail('The ZIP contains duplicate filenames.'); names.add(key);
      if (++count > archiveLimits.entries || entry.originalSize > archiveLimits.file || (total += entry.originalSize) > archiveLimits.expanded) fail('ZIP exceeds the limit: 2,000 entries, 12 MB per file, 256 MB expanded.');
      return !entry.name.endsWith('/');
    } });
    if (!count) fail('The ZIP is empty.');
    let actual = 0; for (const bytes of Object.values(files)) { actual += bytes.length; if (bytes.length > archiveLimits.file || actual > archiveLimits.expanded) fail('The expanded ZIP is too large.'); }
    return files;
  } catch (e) { if (e.status) throw e; fail('This ZIP could not be read. Use a standard, unencrypted ZIP archive.'); }
}
export async function exportArchive(store, {org = false} = {}) {
  const library = await store.list({primary:true}); if (library.errors.length) fail('Resolve unreadable documents before downloading the library: ' + library.errors.map(e => e.id).join(', '));
  if (org && !library.documents.length) fail('There are no documents to export.');
  const files = Object.create(null); let total = 0, count = 0;
  const add = (name, bytes) => { if(Object.hasOwn(files,name))fail("Duplicate ZIP filename. Rename one of the documents before exporting."); if (++count > archiveLimits.entries || bytes.length > archiveLimits.file || (total += bytes.length) > archiveLimits.expanded) fail('Library exceeds ZIP limits (2,000 files, 12 MB each, 256 MB total). Copy the document folder instead.'); files[name] = bytes; };
  // Store mutations are serial; read the library snapshot inside the same queue.
  // Include images from current documents (including archived ones). The
  // assets directory can also hold images used only in Trash or past edits.
  const images = new Set(),filenames=new Map();
  if(org) {
    const taken=new Set();
    for(const {id} of library.documents)if(/\.org$/i.test(id)){
      filenames.set(id,id);taken.add(id.toLowerCase());
    }
    for(const {id} of library.documents)if(!filenames.has(id)){
      let name=orgFilename(id);
      for(let n=1;taken.has(name.toLowerCase());n++)name=id+(n===1?'':'-'+n)+'.org';
      filenames.set(id,name);taken.add(name.toLowerCase());
    }
  }
  for (const file of library.documents) {
    const {document,source} = await store.read(file.id);
    if(source!==undefined){add(file.id,strToU8(source));continue;}
    if (org) add(filenames.get(file.id), strToU8(exportOrg(document, {id:file.id, library:true,filenames})));
    else add(file.id, strToU8(portableDocumentJSON(document)));
    visitDocumentBodies(document, body => visitBody(body, node => {
      if (node.type === 'image') images.add(node.attrs.src.slice('/assets-local/'.length));
    }));
  }
  if(images.size)for (const file of await fs.readdir(await store.safe('assets'), { withFileTypes: true })) {
    if (file.isFile() && images.has(file.name)) add('assets/' + file.name, new Uint8Array(await fs.readFile(await store.safe('assets/' + file.name))));
  }
  if (org) {
    if ([...images].some(name => !files['assets/' + name])) fail('A linked image is missing. Restore it before exporting the Org ZIP, or download individual .org files.');
  } else {
    // Workspace order and pins can retain an ID so Trash can restore it in place.
    // Filter those entries here too, since IDs often contain the document title.
    const live = new Set(library.documents.map(file=>file.id));
    const {settings,templates=[],order,pinned,folders=[],documentFolders={}}=library.workspace;
    add('.workspace.json', strToU8(JSON.stringify({
      ...(settings ? {settings} : {}), templates, folders,
      order:order.filter(id=>live.has(id)), pinned:pinned.filter(id=>live.has(id)),
      documentFolders:Object.fromEntries(Object.entries(documentFolders).filter(([id])=>live.has(id))),
    })));
    add('borg-backup.json', strToU8(JSON.stringify({ format: 'borg-library', version: 1, createdAt: new Date().toISOString(), documents: library.documents.length })));
  }
  const zipped = zipSync(files, { level: 6 });
  if (zipped.length > archiveLimits.upload) fail('Compressed library exceeds 64 MB. Copy the document folder instead.');
  return zipped;
}
export async function importArchive(store, bytes) {
  const files = unpackArchive(bytes), names = Object.keys(files), documentNames = names.filter(n => /\.(org|borg)$/i.test(n) && !n.split('/').some(p => p.startsWith('.')));
  if (!documentNames.length) fail('No .org or .borg documents were found in this ZIP.');
  const library = await store.list(), used = new Set([...library.documents, ...library.errors].map(f => f.id.toLowerCase())), mapping = new Map(), results = [], prepared = [];
  for (const name of documentNames) {
    const base = path.posix.basename(name).replace(/\.(org|borg)$/i, '').replace(/[^a-zA-Z0-9 _.-]/g, '-').replace(/^[^a-zA-Z0-9]+/, '').slice(0, 100) || 'imported';
    let id = base + '.borg'; while (used.has(id.toLowerCase())) id = base + '-' + randomBytes(4).toString('hex') + '.borg';
    used.add(id.toLowerCase()); mapping.set(name, id);
  }
  const uploaded = new Map();
  async function image(name) {
    if (!uploaded.has(name)) uploaded.set(name, (await store.image(Buffer.from(files[name]), imageType(name))).src);
    return uploaded.get(name);
  }
  function resolveAsset(reference, documentName) {
    let target; try { target = decodeURI(reference).replaceAll('\\', '/').replace(/^file:/, ''); } catch { return null; }
    const dir = path.posix.dirname(documentName);
    const candidates = [path.posix.normalize(path.posix.join(dir, target)), target];
    for (const candidate of candidates) if (Object.hasOwn(files, candidate)) return candidate;
    const matches = names.filter(n => imageType(n) && path.posix.basename(n) === path.posix.basename(target));
    return matches.length === 1 ? matches[0] : null;
  }
  for (const name of documentNames) {
    const result = { name, ok: false, warnings: [] }; results.push(result);
    try {
      let doc,anchors={}; const source = strFromU8(files[name]);
      if (/\.org$/i.test(name)) {
        const images = {};
        for (const reference of orgImagePaths(source)) { const found = resolveAsset(reference, name); if (found) images[reference] = await image(found); }
        const imported = importOrg(source, { filename: path.posix.basename(name), images }); doc = imported.document; anchors=imported.anchors; result.warnings.push(...imported.warnings);
      } else {
        doc = validateDocument(JSON.parse(source));
        const images = [];
        visitDocumentBodies(doc, body => visitBody(body, node => { if (node.type === 'image') images.push(node); }));
        for (const node of images) {
          const assetName = node.attrs.src.replace('/assets-local/', 'assets/'), found = resolveAsset(assetName, name);
          if (found) node.attrs.src = await image(found);
          else { try { await fs.access(await store.safe(assetName)); } catch { throw new Error('Missing image: ' + path.posix.basename(assetName) + '. Include the assets folder in your ZIP.'); } }
        }
      }
      validateDocument(doc); prepared.push({ name, doc, result, anchors });
    } catch (e) { result.warnings.push(e.message); }
  }
  resolveOrgLinks(prepared,mapping);
  const readyNames = new Set(prepared.map(p => p.name));
  for (const { name, doc, result } of prepared) {
    try {
      if (!/\.org$/i.test(name)) visitDocumentBodies(doc, body => visitBody(body, node => {
        for (const mark of node.marks || []) {
          const link = mark.type === 'link' && linkedTarget(mark.attrs?.href); if (!link) continue;
          const root = name.slice(0, Math.max(0, name.length - path.posix.basename(name).length));
          const candidates = [link.id, root + link.id, ...documentNames.filter(n => n.endsWith('/' + link.id))];
          const match = candidates.find(n => readyNames.has(n));
          if (match) mark.attrs.href = documentHref(mapping.get(match), link.sectionId, link.targetId);
        }
      }));
      const saved = await store.save(mapping.get(name), doc, null); result.ok = true; result.id = saved.id;
    } catch (e) { result.warnings.push(e.message); }
  }
  const workspaceName = names.find(n => n === '.workspace.json') || names.find(n => n.endsWith('/.workspace.json'));
  if (workspaceName) {
    try {
      const imported = JSON.parse(strFromU8(files[workspaceName])); store.validateWorkspace(imported);
      const prefix = workspaceName.slice(0, -'.workspace.json'.length), successful = new Set(results.filter(r => r.ok).map(r => r.id));
      const remap = ids => ids.map(id => mapping.get(prefix + id) || mapping.get(id)).filter(id => successful.has(id));
      const current = await store.workspace();
      const folders=mergeFolderWorkspace(current,imported,id=>remap([id])[0],randomUUID);
      await store.saveWorkspace({ templates:mergeTemplates(current.templates,imported.templates), ...(!current.settings&&imported.settings?{settings:imported.settings}:{}), order: [...new Set([...current.order, ...remap(imported.order)])], pinned: [...new Set([...current.pinned, ...remap(imported.pinned)])], ...folders }, current.revision);
    } catch (e) { results.push({ name: 'Library settings, folders and templates', ok: false, warnings: [e.message] }); }
  }
  return { results };
}
