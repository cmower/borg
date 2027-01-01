import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from '../server.mjs';
import {Store} from '../lib/store.mjs';
import {newDocument} from '../lib/model.mjs';
import {unpackArchive} from '../lib/archive.mjs';

const source = '\uFEFF#+TITLE: Field work\r\n#+OPTIONS: toc:nil\r\n* TODO Visit\r\n:PROPERTIES:\r\n:CUSTOM_ID: old\r\n:END:\r\nNotes\r\n';
const conflict = error => error.status === 409;

// Exercise the installed app's real routes with throwaway files and settings.
// Restart the server with the same paths to verify which state is persistent.
async function library(t, files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'borg-native-library-'));
  const root = path.join(dir, 'notes'), settingsDir = path.join(dir, 'settings');
  let server, origin, token;
  async function stop() {
    if (!server?.listening) return;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  t.after(async () => { await stop(); await fs.rm(dir, {recursive:true, force:true}); });
  for (const [id, content] of Object.entries(files)) {
    const filename = path.join(root, id);
    await fs.mkdir(path.dirname(filename), {recursive:true});
    await fs.writeFile(filename, content);
  }
  async function api(route, method = 'GET', data) {
    const response = await fetch(origin + '/api/' + route, {
      method, body:JSON.stringify(data), headers:{'X-Borg-Token':token || '', 'Content-Type':'application/json'}
    });
    if (response.ok && route.endsWith('.zip')) return unpackArchive(new Uint8Array(await response.arrayBuffer()));
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), {status:response.status});
    return result;
  }
  async function restart() {
    await stop();
    server = await createServer({root, settingsDir});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    token = (await api('config')).token;
  }
  await restart();
  const read = id => api('document/' + encodeURIComponent(id));
  const save = (id, data) => api('document/' + encodeURIComponent(id), 'PUT', data);
  const history = (id, key) => key === undefined ? api('history/' + encodeURIComponent(id))
    : api('history/' + encodeURIComponent(id), 'POST', {key});
  return {root, dir, api, restart, read, save, history};
}

test('mixed library saves visual Org and rich Borg independently, rejects stale writes and restores history', async t => {
  const org = 'team/Visit.org', borg = 'team/Visit.borg';
  const {api, read, save, history, root, restart} = await library(t, {
    [org]:source, [borg]:JSON.stringify(newDocument('Rich notes'))
  });
  const listing = await api('documents');
  assert.deepEqual(listing.errors, []);
  assert.deepEqual(listing.documents.map(row => row.id).sort(), [borg, org]);
  assert.equal(listing.documents.find(row => row.id === org).tasks[0].title, 'Visit');
  const initial = await read(org), note = await read(borg);
  assert.equal(initial.source, source);
  const document = structuredClone(initial.document);
  document.sections[0].title = 'Follow up';
  const changed = await save(org, {document, baseDocument:initial.document, revision:initial.revision});
  const expected = source.replace('TODO Visit', 'TODO Follow up');
  assert.equal(changed.source, expected);
  assert.equal(await fs.readFile(path.join(root, org), 'utf8'), expected);
  assert.notEqual(changed.revision, initial.revision);
  await assert.rejects(save(org, {source, revision:initial.revision}), conflict);
  await assert.rejects(save(org, {source}), conflict);
  assert.equal((await read(borg)).document.title, 'Rich notes');
  note.document.title = 'Saved notes';
  await save(borg, note);
  await restart();
  assert.equal((await read(org)).source, expected);
  assert.equal((await read(borg)).document.title, 'Saved notes');
  const {versions} = await history(org);
  assert.equal(versions.length, 1);
  assert.ok(versions[0].time > 0);
  const original = await history(org, versions[0].key);
  assert.equal(original.source, source);
  await assert.rejects(history(borg, versions[0].key), e => e.status === 404);
  const previous = await history(borg, (await history(borg)).versions[0].key);
  assert.equal(previous.document.title, 'Rich notes');
  await save(org, {revision:changed.revision, source:original.source});
  assert.equal((await read(org)).source, source);
  assert.equal((await history(org)).versions.length, 2);
  const external = source + 'External changes\n';
  await fs.writeFile(path.join(root, org), external);
  await assert.rejects(save(org, {revision:initial.revision, document}), conflict);
  assert.equal(await fs.readFile(path.join(root, org), 'utf8'), external);
  await restart();
  const overwritten=(await history(org)).versions[0];
  assert.equal((await history(org,overwritten.key)).source,source);
});

test('Emacs locks and newer autosaves prevent replacement while exact recovery copies remain available', async t => {
  const id = 'Visit.org';
  const {root, api, read, save, history} = await library(t, {[id]:source});
  const lock = path.join(root, '.#Visit.org'), autosave = path.join(root, '#Visit.org#');
  const {revision} = await read(id);
  const body = {source:'* Recovered\n', revision};
  await fs.writeFile(lock, 'owner@machine');
  assert.equal((await read(id)).lock, true);
  await assert.rejects(save(id, body), conflict);
  assert.equal(await fs.readFile(lock, 'utf8'), 'owner@machine');
  await fs.unlink(lock);
  await fs.writeFile(autosave, '* New notes\n');
  const later = new Date(Date.now() + 60_000);
  await fs.utimes(autosave, later, later);
  assert.equal((await read(id)).emacsRecovery, true);
  await assert.rejects(save(id, body), conflict);
  const recovered = await history(id, 'emacs');
  assert.equal(recovered.source, '* New notes\n');
  const listing = await api('documents');
  assert.deepEqual(listing.documents.map(item => item.id), [id]);
  assert.deepEqual(listing.errors, []);
  const copy = await api('create', 'POST', {title:'Visit', format:'org', source:recovered.source});
  assert.notEqual(copy.id, id);
  assert.equal(copy.source, recovered.source);
  assert.equal(await fs.readFile(autosave, 'utf8'), recovered.source);
  assert.equal(await fs.readFile(path.join(root, id), 'utf8'), source);
  assert.equal((await history(id)).versions.length, 0);
  const earlier = new Date(Date.now() - 60_000);
  await fs.utimes(autosave, earlier, earlier);
  assert.equal((await read(id)).emacsRecovery, false);
  assert.equal((await save(id, body)).source, body.source);
  assert.equal(await fs.readFile(autosave, 'utf8'), recovered.source);
});

test('Org-only primary keeps workspace and history outside the folder even after reopening and creating a Borg copy', async t => {
  const id = 'Project/Visit.org';
  const {root, read, save, api, restart, history} = await library(t, {[id]:source});
  const first = await read(id);
  const {workspace} = await api('documents');
  await api('workspace', 'PUT', {workspace:{...workspace, pinned:[id]}, revision:workspace.revision});
  await save(id, {source:'* New title\n', revision:first.revision});
  const copy = await api('create', 'POST', {format:'borg', title:'Visit', directory:'Project', document:first.document});
  assert.equal(copy.id, 'Project/Visit.borg');
  assert.equal(copy.document.sections[0].title, 'Visit');
  await restart();
  assert.deepEqual((await api('documents')).workspace.pinned, [id]);
  assert.equal((await read(id)).source, '* New title\n');
  assert.equal((await history(id, (await history(id)).versions[0].key)).source, source);
  assert.deepEqual(await fs.readdir(root), ['Project']);
  assert.deepEqual((await fs.readdir(path.join(root, 'Project'))).sort(), ['Visit.borg', 'Visit.org']);
  await assert.rejects(api('document/' + encodeURIComponent(id), 'DELETE', {revision:(await read(id)).revision}));
  assert.equal((await read(id)).source, '* New title\n');
});

test('connected Org files have independent history, survive restart and stay outside primary ZIPs', async t => {
  const {root, dir, api, restart, read, save, history} = await library(t, {
    'Visit.org':source, 'Visit.borg':JSON.stringify(newDocument('Rich notes'))
  });
  const second = path.join(dir, 'private');
  await fs.mkdir(second);
  await fs.writeFile(path.join(second, 'Visit.org'), '* Private\n');
  const {roots:[, {id:rootId}]} = await api('roots', 'POST', {action:'connect', path:second, format:'org'});
  const id = '@' + rootId + '/Visit.org';
  const original = await read(id);
  assert.equal(original.source, '* Private\n');
  await save(id, {source:'* Updated private\n', revision:original.revision});
  const copy = await api('create', 'POST', {rootId, format:'org', title:'Private copy', source:original.source});
  assert.equal(copy.id, '@' + rootId + '/Private copy.org');
  await restart();
  assert.equal((await read(id)).source, '* Updated private\n');
  assert.equal((await read('Visit.org')).source, source);
  const [version] = (await history(id)).versions;
  assert.equal((await history(id, version.key)).source, original.source);
  assert.equal((await history('Visit.org')).versions.length, 0);
  assert.deepEqual((await fs.readdir(second)).sort(), ['Private copy.org', 'Visit.org']);
  const archive = await api('library.zip');
  assert.deepEqual(Object.keys(archive).sort(), ['.workspace.json', 'Visit.borg', 'Visit.org', 'borg-backup.json']);
  assert.equal(Buffer.from(archive['Visit.org']).toString(), source);
  assert.equal(JSON.parse(Buffer.from(archive['Visit.borg'])).title, 'Rich notes');
  const org = await api('library.org.zip');
  assert.equal(Buffer.from(org['Visit.org']).toString(), source);
  const exported = Object.keys(org).filter(name => name !== 'Visit.org');
  assert.equal(exported.length, 1);
  assert.match(Buffer.from(org[exported[0]]).toString(), /Rich notes/);
  assert.equal(await fs.readFile(path.join(root, 'Visit.org'), 'utf8'), source);
});

test('invalid encodings remain untouched and a deleted Org file is not recreated by a stale save', async t => {
  const invalid = Buffer.from([0xff, 0xfe, 0x41, 0x00]);
  const {root, api, read, save} = await library(t, {'invalid.org':invalid, 'résumé.org':source});
  const {errors, documents} = await api('documents');
  assert.deepEqual(errors.map(file => file.id), ['invalid.org']);
  assert.deepEqual(documents.map(file => file.id), ['résumé.org']);
  await assert.rejects(read('invalid.org'));
  assert.deepEqual(await fs.readFile(path.join(root, 'invalid.org')), invalid);
  const {id, revision} = await read('résumé.org');
  await assert.rejects(save(id, {revision, source:'* Broken\0'}));
  const filename = path.join(root, id);
  assert.equal(await fs.readFile(filename, 'utf8'), source);
  await fs.unlink(filename);
  await assert.rejects(save(id, {revision, source:'* Draft'}), conflict);
  await assert.rejects(fs.access(filename), error => error.code === 'ENOENT');
  const copy = await api('create', 'POST', {format:'org', title:'Recovered', source:'* Draft'});
  assert.equal(copy.source, '* Draft');
});

test('a concurrent write or Emacs lock during backup prevents the staged replacement', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'borg-staging-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const store = new Store(root);
  await store.init();
  const id = 'Race.org', file = path.join(root, id), lock = path.join(root, '.#Race.org');
  await fs.writeFile(file, source);
  const originalBackup = store.backupDocument.bind(store);
  for (const [target, value] of [[file, '* External\n'], [lock, 'owner@machine']]) {
    const current = await store.read(id);
    store.backupDocument = async (...args) => {
      await originalBackup(...args);
      await fs.writeFile(target, value);
    };
    await assert.rejects(store.save(id, current.document, current.revision, {source:'* Borg\n'}), conflict);
    assert.equal(await fs.readFile(file, 'utf8'), '* External\n');
    assert.equal(await fs.readFile(target, 'utf8'), value);
    assert.ok(!(await fs.readdir(root)).some(name => name.endsWith('.tmp')));
  }
});
