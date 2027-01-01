import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftStore} from '../lib/recovery.mjs';
import {compareSnapshots, highlight, previewSnapshot} from '../lib/recovery-diff.mjs';
import {newDocument, section, validateDocument} from '../lib/model.mjs';

const org = source => ({id:'tasks.org', source});
const all = (review, side) => review.merge(review.changes.map(() => side));

test('three-way recovery keeps independent disk, draft and Emacs edits with CRLF and a BOM', () => {
  const disk = {...org('\uFEFF* Plan\r\nToday\r\nTomorrow\r\nEnd\r\n'), revision:'saved'};
  const draft = org('\uFEFF* Plan\r\nTuesday\r\nWednesday\r\nEnd\r\n');
  const emacs = org('\uFEFF* Plan\r\nFriday\r\nTomorrow\r\nEnd\r\nExtra\r\n');
  const comparison = compareSnapshots([disk, draft, emacs]);
  assert.deepEqual(comparison.changes.map(row => row.values), [
    ['Today\r','Tuesday\r','Friday\r'], ['Tomorrow\r','Wednesday\r','Tomorrow\r'], [null,null,'Extra\r']
  ]);
  const result = comparison.merge([1,0,2]);
  assert.equal(result.source, '\uFEFF* Plan\r\nTuesday\r\nTomorrow\r\nEnd\r\nExtra\r\n');
  assert.equal(result.revision, 'saved');
  assert.equal(result.raw, true);
  assert.equal(previewSnapshot(result), result.source);
  assert.deepEqual(highlight('same 👩 same', 'same 👨 same'), ['same ', '👩', ' same']);
});

test('same-position inserts and overlapping replacements are alternatives, not concatenated', () => {
  const versions = ['A\nB\nC\nD\nE', 'A\nB\nE', 'A\nB\nadded\nC\nD\nE\n'].map(org);
  const review = compareSnapshots(versions);
  versions.forEach((version, i) => assert.equal(all(review, i).source, version.source));
  const inserts = compareSnapshots(['A\nC', 'A\nB\nC', 'A\nD\nC'].map(org));
  assert.deepEqual(inserts.changes.map(row => row.values), [[null,'B','D']]);
  assert.equal(inserts.merge([2]).source, 'A\nD\nC');
  const blank = compareSnapshots([org(''), org('line\n')]);
  assert.equal(all(blank, 0).source, '');
  assert.equal(all(blank, 1).source, 'line\n');
});

test('large Org files keep distant edits independent without a quadratic comparison', () => {
  const base = Array.from({length:15000}, (_, i) => '* Section ' + i);
  const changed = ['* Start', ...base.slice(1, -1), '* End'];
  const comparison = compareSnapshots([org(base.join('\n')), org(changed.join('\n'))]);
  assert.equal(comparison.changes.length, 2);
  assert.equal(comparison.merge([0,1]).source, [...base.slice(0, -1), '* End'].join('\n'));
});

test('Borg merges keep nested IDs, task metadata and rich text intact across outline edits', () => {
  const paragraph = (text, marks) => ({type:'paragraph', content:[{type:'text', text, marks}]});
  const disk = newDocument('Journal');
  disk.sections[0].children = [section('Work', {status:'TODO', tags:['team']})];
  const work = disk.sections[0].children[0];
  work.body.content = [paragraph('Hello', [{type:'bold'}]), paragraph('Follow up', [])];
  const draft = structuredClone(disk);
  draft.title = 'New journal';
  const [moved] = draft.sections[0].children.splice(0);
  moved.title = 'Important';
  moved.priority = 'A';
  moved.body.content = [paragraph('Hi', []), paragraph('Follow link', [{type:'link', attrs:{href:'https://example.org'}}])];
  draft.sections.push(moved, section('New section'));
  const review = compareSnapshots([{document:disk, revision:'current'}, {document:draft, revision:'old'}]);
  assert.deepEqual(all(review, 0).document, disk);
  assert.deepEqual(all(review, 1).document, draft);
  const merged = review.merge(review.changes.map(({label}) => /Properties|Block 2|Document title/.test(label) ? 1 : 0));
  validateDocument(merged.document);
  assert.equal(merged.revision, 'current');
  assert.equal(merged.document.title, draft.title);
  const chosen = merged.document.sections[0].children[0];
  assert.equal(chosen.id, work.id);
  assert.equal(chosen.priority, 'A');
  assert.equal(chosen.title, 'Work');
  assert.deepEqual(chosen.body.content, [work.body.content[0], moved.body.content[1]]);
  assert.match(previewSnapshot(merged), /https:\/\/example.org/);
  assert.equal(work.priority, '');
  assert.equal(moved.title, 'Important');
});

test('Borg recovery restores, edits or clears introductory blocks independently of sections', () => {
  const paragraph = text => ({type:'paragraph', content:[{type:'text', text, marks:[{type:'bold'}]}]});
  const disk = newDocument('Journal');
  disk.body = {type:'doc', content:[paragraph('First'), paragraph('Second')]};
  const draft = structuredClone(disk);
  draft.body.content[0] = paragraph('Edited');
  draft.sections[0].title = 'Work';
  const alternate = structuredClone(disk);
  alternate.body.content[1] = paragraph('Another edit');
  const comparison = compareSnapshots([disk, draft, alternate].map(document => ({document})));
  const merged = comparison.merge([1, 2, 0]);
  assert.deepEqual(merged.document.body.content, [paragraph('Edited'), paragraph('Another edit')]);
  assert.deepEqual(merged.document.sections, disk.sections);
  assert.match(previewSnapshot(merged), /Journal[\s\S]*Edited[\s\S]*Another edit[\s\S]*\* Notes/);
  const empty = structuredClone(disk);
  delete empty.body;
  for (const [from, to] of [[disk, empty], [empty, disk]]) {
    const review = compareSnapshots([{document:from}, {document:to}]);
    assert.match(review.changes[0].label, /Introduction/);
    assert.deepEqual(all(review, 0).document, from);
    assert.deepEqual(all(review, 1).document, to);
  }
});

function localStorage() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key:i => [...data.keys()][i],
    getItem:key => data.get(key) ?? null,
    setItem:(key, value) => data.set(key, value),
    removeItem:key => data.delete(key)
  };
}

test('browser fallback reopens raw and visual drafts in the right library and clears just the saved file', async () => {
  const env = {localStorage:localStorage()};
  const store = createDraftStore(env);
  const raw = await store.saveDraft('a', {...org('unsaved'), raw:true, revision:'first'});
  assert.ok(raw.time > 0);
  const baseDocument = newDocument('Notes');
  const visual = await store.saveDraft('a', {id:'visual.org', source:'* Notes\n', baseDocument, document:{...baseDocument, title:'New'}});
  await store.saveDraft('a:b', org('other folder'));
  const reopened = createDraftStore(env);
  assert.deepEqual(await reopened.getDraft('a', 'tasks.org'), raw);
  assert.deepEqual(await reopened.getDraft('a', 'visual.org'), visual);
  assert.equal((await reopened.listDrafts('a')).length, 2);
  await reopened.clearDraft('a', 'tasks.org');
  assert.equal(await reopened.getDraft('a', 'tasks.org'), null);
  assert.deepEqual(await reopened.listDrafts('a'), [{id:'visual.org', title:'New', time:visual.time}]);
  assert.equal((await reopened.getDraft('a:b', 'tasks.org')).source, 'other folder');
});

test('aborted IndexedDB commits fall back to local storage and failure of both is reported', async () => {
  const indexedDB = {
    open() {
      const request = {result:{
        transaction() {
          const tx = {objectStore:() => ({put:() => ({})}), error:new Error('commit failed')};
          queueMicrotask(() => tx.onabort());
          return tx;
        }
      }};
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
  const local = localStorage();
  await createDraftStore({indexedDB, localStorage:local}).saveDraft('home', org('important'));
  const reopened = createDraftStore({localStorage:local});
  assert.equal((await reopened.getDraft('home', 'tasks.org')).source, 'important');
  await assert.rejects(createDraftStore({indexedDB}).saveDraft('home', org('important')), /commit failed/);
  local.setItem = () => { throw new Error('quota exceeded'); };
  await assert.rejects(reopened.saveDraft('home', org('updated')), /quota exceeded/);
  assert.equal((await reopened.getDraft('home', 'tasks.org')).source, 'important');
});
