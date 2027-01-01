import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {build} from 'vite';
import {newDocument} from '../lib/model.mjs';
import {Store} from '../lib/store.mjs';
import {localConnections} from '../lib/local-connections.mjs';
import {libraryAPI} from '../lib/library-api.mjs';
import {directoryHandle} from './helpers/directory-handle.mjs';

const source = '\uFEFF#+TITLE: One\r\n* TODO Visit\r\n:PROPERTIES:\r\n:CUSTOM_ID: keep-me\r\n:END:\r\n';
const folder = {id:'work', name:'Work', parentId:''};
const move = (store, body) => libraryAPI(store, '/api/move-document', 'POST', body);
const conflict = error => error.status === 409;
const absent = async filename => assert.rejects(fs.access(filename), error => error.code === 'ENOENT');

async function temporary(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'borg-move-'));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  return dir;
}

async function library(t) {
  const temp = await temporary(t), root = path.join(temp, 'notes'), linked = path.join(temp, 'project');
  await fs.mkdir(path.join(root, 'more'), {recursive:true});
  await fs.mkdir(path.join(linked, 'work'), {recursive:true});
  await fs.writeFile(path.join(root, 'One.org'), source);
  const store = new Store(root), settings = path.join(temp, 'settings');
  const roots = await localConnections(store, settings);
  const {roots:[, {id:rootId}]} = await roots('POST', {action:'connect', path:linked, format:'org'});
  return {temp, root, linked, settings, store, rootId, roots};
}

test('moving native Org between directories preserves source, backups, order and pins across restart', async t => {
  const {root, linked, settings, store, rootId} = await library(t);
  const id = 'One.org', initial = await store.read(id);
  const changed = source.replace('Visit', 'Talk');
  const {revision} = await store.save(id, initial.document, initial.revision, {source:changed});
  await store.saveWorkspace({pinned:[id], order:['other.borg',id], folders:[folder], documentFolders:{[id]:folder.id}}, null);
  const moved = await move(store, {id, revision, rootId, directory:'work'});
  assert.equal(moved.id, '@' + rootId + '/work/One.org');
  assert.equal(moved.revision, revision);
  assert.equal(moved.source, changed);
  await absent(path.join(root, id));
  assert.equal(await fs.readFile(path.join(linked, 'work', id), 'utf8'), changed);
  const reopened = new Store(root);
  await localConnections(reopened, settings);
  const ws = await reopened.workspace();
  assert.deepEqual(ws.pinned, [moved.id]);
  assert.deepEqual(ws.order, ['other.borg', moved.id]);
  assert.deepEqual(ws.documentFolders, {});
  const [version] = await reopened.versions(moved.id);
  assert.equal((await reopened.version(moved.id, version.key)).source, source);
  const back = await move(reopened, {id:moved.id, revision, rootId:'', directory:'', folderId:folder.id});
  assert.equal(back.id, id);
  assert.deepEqual((await reopened.workspace()).documentFolders, {[id]:folder.id});
  assert.equal((await reopened.read(id)).source, changed);
  assert.deepEqual(await fs.readdir(path.join(linked, 'work')), []);
  await move(reopened, {id, revision, rootId:'', directory:'', folderId:''});
  assert.deepEqual((await reopened.workspace()).documentFolders, {});
});

test('Borg file moves retain exact JSON bytes and referenced image data', async t => {
  const {root, linked, store, rootId} = await library(t);
  const image = Buffer.from([137,80,78,71,13,10,26,10,1]);
  const {src} = await store.image(image, 'image/png');
  const cover = Buffer.concat([image, Buffer.from('Cover')]);
  const front = await store.image(cover, 'image/png');
  const doc = newDocument('Rich');
  doc.body = {type:'doc', content:[{type:'image', attrs:{src:front.src}}]};
  doc.sections[0].body.content.push({type:'image', attrs:{src, caption:'Keep'}});
  const raw = JSON.stringify(doc, null, 2) + '\n', id = 'more/Rich.borg';
  await fs.writeFile(path.join(root, id), raw);
  await store.backupDocument(id, JSON.stringify(newDocument('Earlier')));
  const {revision} = await store.read(id);
  const result = await move(store, {id, revision, rootId, directory:''});
  assert.equal(result.id, '@' + rootId + '/Rich.borg');
  await absent(path.join(root, id));
  assert.equal(await fs.readFile(path.join(linked, 'Rich.borg'), 'utf8'), raw);
  const [older] = await store.versions(result.id);
  assert.equal((await store.version(result.id, older.key)).document.title, 'Earlier');
  const asset = path.join('assets', path.basename(src));
  assert.deepEqual(await fs.readFile(path.join(linked, asset)), image);
  assert.deepEqual(await fs.readFile(path.join(root, asset)), image);
  assert.deepEqual(await fs.readFile(path.join(linked, 'assets', path.basename(front.src))), cover);
});

test('stale revisions, invalid destinations, collisions and Emacs sidecars never replace a file', async t => {
  const {root, linked, store, rootId} = await library(t);
  const id = 'One.org', {revision} = await store.read(id);
  const body = {id, revision, rootId, directory:'work'};
  for (const patch of [{directory:'../notes'}, {directory:'assets'}, {directory:'.history'}, {rootId:'missing'}, {folderId:'missing'}, {copyOnly:true}]) {
    await assert.rejects(move(store, {...body, ...patch}));
  }
  await assert.rejects(move(store, {...body, revision:'stale'}), conflict);
  const dir = path.join(linked, 'work');
  for (const name of [path.join(root, '.#One.org'), path.join(dir, '.#One.org'), path.join(dir, '#One.org#'), path.join(dir, id)]) {
    await fs.writeFile(name, 'Existing file');
    await assert.rejects(move(store, body), conflict);
    assert.equal(await fs.readFile(name, 'utf8'), 'Existing file');
    await fs.unlink(name);
  }
  assert.equal(await fs.readFile(path.join(root, id), 'utf8'), source);
  assert.deepEqual(await fs.readdir(dir), []);
});

test('a failed backup rolls back the new copy and an independently edited destination is left alone', async t => {
  const {root, store} = await library(t);
  const id = 'One.org', target = path.join(root, 'more', id);
  const request = {id, revision:(await store.read(id)).revision, rootId:'', directory:'more'};
  await store.saveWorkspace({order:[id], pinned:[id]}, null);
  const backup = store.backupDocument.bind(store);
  store.backupDocument = async () => { throw new Error('Disk full'); };
  await assert.rejects(move(store, request));
  await absent(target);
  store.backupDocument = backup;
  const update = store.saveWorkspaceUnlocked.bind(store);
  store.saveWorkspaceUnlocked = async (...args) => {
    const next = await update(...args);
    if (next.pinned[0] !== id) await fs.writeFile(target, '* Independent edit\n');
    return next;
  };
  await assert.rejects(move(store, request), /both locations/);
  assert.equal(await fs.readFile(target, 'utf8'), '* Independent edit\n');
  assert.equal(await fs.readFile(path.join(root, id), 'utf8'), source);
  assert.deepEqual((await store.workspace()).pinned, [id]);
});

test('a single-file grant is copy-only and cannot be used as a destination', async t => {
  const {temp, root, store, roots} = await library(t);
  const filename = path.join(temp, 'External.org');
  await fs.writeFile(filename, source);
  const connected = await roots('POST', {action:'connect', kind:'file', path:filename});
  const single = connected.roots.at(-1), id = '@' + single.id + '/External.org';
  const {revision} = await store.read(id);
  await store.saveWorkspace({order:[id], pinned:[id], folders:[folder]}, null);
  const body = {id, revision, rootId:'', directory:'', folderId:folder.id};
  await assert.rejects(move(store, body));
  await assert.rejects(move(store, {...body, directory:'more', copyOnly:true}));
  await assert.rejects(move(store, {...body, rootId:single.id, copyOnly:true}));
  await assert.rejects(libraryAPI(store, '/api/create', 'POST', {rootId:single.id, title:'Forbidden'}));
  const result = await move(store, {...body, copyOnly:true});
  assert.equal(result.id, 'External.org');
  assert.equal(await fs.readFile(path.join(root, result.id), 'utf8'), source);
  assert.equal(await fs.readFile(filename, 'utf8'), source);
  const workspace = await store.workspace();
  assert.deepEqual(workspace.pinned, [id]);
  assert.deepEqual(workspace.order, [id]);
  assert.deepEqual(workspace.documentFolders, {[result.id]:folder.id});
  assert.deepEqual(await store.versions(id), []);
});

test('browser moves use the shared API and roll back a verified copy on source removal failure', async t => {
  const dir = await temporary(t), root = path.join(dir, 'notes'), outDir = path.join(dir, 'bundle');
  await fs.mkdir(path.join(root, 'new'), {recursive:true});
  await fs.writeFile(path.join(root, 'One.org'), source);
  const file = name => fileURLToPath(new URL('../src/browser/' + name + '.mjs', import.meta.url));
  await build({configFile:false, logLevel:'silent', mode:'web', publicDir:false,
    resolve:{alias:{'node:fs/promises':file('filesystem'), 'node:crypto':file('crypto'), 'node:path':'path-browserify'}},
    define:{'process.platform':JSON.stringify('browser')},
    build:{outDir, lib:{entry:file('api'), formats:['es'], fileName:() => 'api.mjs'}}});
  const {openLibrary, closeLibrary} = await import(pathToFileURL(path.join(outDir, 'api.mjs')));
  const handle = directoryHandle(root), remove = handle.removeEntry;
  handle.removeEntry = async name => {
    if (name === 'One.org') throw new DOMException('Denied', 'NotAllowedError');
    return remove(name);
  };
  const request = await openLibrary(handle, {locks:{request:(_, fn) => fn()}});
  t.after(closeLibrary);
  const {revision} = await (await request('/api/document/One.org')).json();
  const send = () => request('/api/move-document', {method:'POST', body:JSON.stringify({id:'One.org', revision, rootId:'', directory:'new'})});
  assert.equal((await send()).ok, false);
  assert.equal(await fs.readFile(path.join(root, 'One.org'), 'utf8'), source);
  await absent(path.join(root, 'new', 'One.org'));
  handle.removeEntry = remove;
  const response = await send();
  assert.equal(response.ok, true);
  assert.equal((await response.json()).id, 'new/One.org');
  await absent(path.join(root, 'One.org'));
  assert.equal(await fs.readFile(path.join(root, 'new', 'One.org'), 'utf8'), source);
});
