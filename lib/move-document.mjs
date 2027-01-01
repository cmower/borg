import fs from 'node:fs/promises';
import {fileId, validRelative, isOrg} from './locations.mjs';
import {checkWriter, conflict, problem, utf8} from './source-files.mjs';
import {hash} from './store.mjs';
import {visitBody, visitDocumentBodies} from './references.mjs';

function movedWorkspace(store, original, id, nextId, allowFolder, folderId, copyOnly) {
  const documentFolders = {...original.documentFolders};
  const folder = folderId ?? (!allowFolder || copyOnly ? '' : documentFolders[id] || '');
  if (typeof folder !== 'string' || (folder && (!allowFolder || !original.folders?.some(item => item.id === folder)))) {
    throw problem('Choose an existing folder in the main library.');
  }
  if (!copyOnly) delete documentFolders[id];
  if (folder) documentFolders[nextId] = folder;
  else if (!copyOnly) delete documentFolders[nextId];
  function remap(items) {
    if (copyOnly || id === nextId) return items;
    return items.filter(entry => entry !== nextId).map(entry => entry === id ? nextId : entry);
  }
  const next = {...original, order:remap(original.order), pinned:remap(original.pinned), documentFolders};
  store.validateWorkspace(next);
  return next;
}

async function ensureVacant(filename) {
  try { await fs.lstat(filename); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  throw problem('That filename already exists in the destination folder. Choose another folder.', 409);
}

// History and image files may already be there, e.g. on a move back. Never
// replace a different file, even for an otherwise identical backup name.
async function copyShared(from, to) {
  try { await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  if (!(await fs.readFile(from)).equals(await fs.readFile(to))) {
    throw problem('A different image or backup already exists at the destination.', 409);
  }
}

async function copyHistory(store, id, nextId) {
  const oldFolder = await store.historyFolder(id), newFolder = await store.historyFolder(nextId);
  const prefix = hash(nextId).slice(0, 16);
  for (const {key} of await store.versionEntries(id, oldFolder)) {
    const from = await store.safe(key, true, oldFolder);
    const to = await store.safe(prefix + key.slice(16), false, newFolder);
    await copyShared(from, to);
  }
}

async function copyImages(store, document, destination) {
  const images = new Set();
  visitDocumentBodies(document, body => visitBody(body, node => {
    if (node.type === 'image') images.add(node.attrs.src.slice('/assets-local/'.length));
  }));
  for (const name of images) {
    const from = await store.assetPath(name);
    if (hash(await fs.readFile(from)) !== name.slice(0, 64)) throw problem('An image does not match its saved content. The document was left in place.', 409);
    await fs.mkdir(await store.safe('assets', false, destination.root), {recursive:true});
    const target = await store.safe('assets/' + name, false, destination.root);
    if (from !== target) await copyShared(from, target);
  }
}

// A single granted file can be copied out, never moved or used as a directory.
// For actual moves the last operation is removing the source. Even a process
// interruption before that point leaves the original and possibly a duplicate.
export function moveDocument(store, {id, revision, rootId, directory = '', folderId, copyOnly = false}) {
  return store.serial(async () => {
    const source = store.location(id);
    const destination = store.roots.find(item => item.id === rootId && !item.offline);
    if (!destination || destination.kind === 'file') throw problem('Choose a connected destination folder.');
    if (copyOnly !== (source.root.kind === 'file')) throw problem('Single-file connections can only be copied to another folder.');
    if (directory !== '' && (!validRelative(directory) || directory.split('/').includes('assets') || /^@[0-9a-f]{16}(?:\/|$)/.test(directory))) {
      throw problem('Invalid destination folder.');
    }
    const relative = (directory ? directory + '/' : '') + source.relative.split('/').at(-1);
    const nextId = fileId(rootId, relative);
    const current = await store.read(id);
    if (current.revision !== revision) throw conflict();
    const original = await store.workspace();
    const next = movedWorkspace(store, original, id, nextId, !rootId && !directory, folderId, copyOnly);
    const updateWorkspace = ['order', 'pinned', 'documentFolders'].some(key =>
      JSON.stringify(next[key]) !== JSON.stringify(original[key] || {}));
    if (id === nextId) {
      if (updateWorkspace) await store.saveWorkspaceUnlocked(next, original.revision);
      return current;
    }
    const from = await store.documentPath(id), to = await store.documentPath(nextId);
    if (!copyOnly) await checkWriter(from);
    await ensureVacant(to);
    await checkWriter(to);
    const raw = await utf8(from);
    if (hash(raw) !== revision) throw conflict();

    async function verify(removingSource = false) {
      // Re-resolve both paths to avoid following a directory replaced since
      // the initial read. Verify complete content, not just time or size.
      if (to !== await store.documentPath(nextId) || from !== await store.documentPath(id)) throw conflict();
      const copied = await store.read(nextId);
      await checkWriter(to);
      if (removingSource) await checkWriter(from);
      if (copied.revision !== revision || await utf8(from) !== raw) throw conflict();
      return copied;
    }

    let workspace;
    try {
      await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code === 'EEXIST') throw problem('A file already exists at the destination.', 409);
      throw problem('Could not create the file. The original was kept. Check the destination for an incomplete copy.', error.status || 409);
    }
    try {
      await verify();
      if (!copyOnly) {
        // Org keeps the current text as a safety copy. Borg history lists
        // only earlier versions, so keep its move backup at the old ID.
        if (isOrg(id)) await store.backupDocument(id, raw);
        await copyHistory(store, id, nextId);
        if (!isOrg(id)) await store.backupDocument(id, raw);
      }
      if (!isOrg(id) && rootId !== source.rootId) await copyImages(store, current.document, destination);
      if (updateWorkspace) workspace = await store.saveWorkspaceUnlocked(next, original.revision);
      const result = await verify(!copyOnly);
      if (!copyOnly) await fs.unlink(from);
      return result;
    } catch (error) {
      // Undo only writes known to be ours. If another editor changed the new
      // copy, or if the source disappeared, leave the surviving data alone.
      try {
        if (workspace) await store.saveWorkspaceUnlocked(original, workspace.revision);
        await verify();
        await fs.unlink(to);
      } catch {
        throw problem('The move was interrupted. Check both locations for copies before continuing. Borg kept any changed files.', 409);
      }
      if (error.status) throw error;
      throw problem('Could not finish the move. The original was kept. Check folder permissions and try again.', 409);
    }
  });
}
