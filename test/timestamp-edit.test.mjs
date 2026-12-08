import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState} from '@tiptap/pm/state';
import {history,undo} from '@tiptap/pm/history';
import {Timestamp} from '../src/note-tools.mjs';
const schema=getSchema([StarterKit,Timestamp]),commands=Timestamp.config.addCommands.call(Timestamp);
const doc=()=>schema.nodeFromJSON({type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Before '},{type:'timestamp',attrs:{value:'2026-01-02 09:12'}},{type:'text',text:' after',marks:[{type:'bold'}]}]}]});

test('editing an imported timestamp replaces it in place and can be undone',()=>{
  let state=EditorState.create({doc:doc(),plugins:[history()]});const before=state.doc;
  const tr=state.tr;assert.equal(commands.updateTimestampAt(8,'2027-03-04 14:30','2026-01-02 09:12')({tr,dispatch:()=>{}}),true);state=state.apply(tr);
  assert.equal(state.doc.nodeAt(8).attrs.value,'2027-03-04 14:30');assert.equal(state.doc.textContent,'Before  after');assert.equal(state.doc.nodeAt(9).marks[0].type.name,'bold');
  assert.equal(undo(state,tr=>{state=state.apply(tr);}),true);assert.deepEqual(state.doc.toJSON(),before.toJSON());
});

test('timestamp edits reject invalid dates, stale positions and changed values',()=>{
  for(const [pos,value,expected] of [[8,'2026-02-30'],[8,'2026-02-01 24:00'],[0,'2026-02-01'],[999,'2026-02-01'],[8,'2026-02-01','2025-01-01']]){
    const state=EditorState.create({doc:doc()}),tr=state.tr;assert.equal(commands.updateTimestampAt(pos,value,expected)({tr,dispatch:()=>{}}),false);assert.equal(tr.docChanged,false);
  }
});

test('timestamp insertion accepts chosen dates and rejects invalid values before editing',()=>{
  let content;const insertContent=value=>{content=value;return true;};
  assert.equal(commands.insertTimestamp('2024-02-29')({commands:{insertContent}}),true);assert.equal(content[0].attrs.value,'2024-02-29');assert.equal(content[1].text,' ');
  content=undefined;assert.equal(commands.insertTimestamp('2023-02-29')({commands:{insertContent}}),false);assert.equal(content,undefined);
});
