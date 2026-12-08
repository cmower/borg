import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState,TextSelection} from '@tiptap/pm/state';
import {TaskList,TaskItem,Timestamp} from '../src/note-tools.mjs';
import {BorgBulletList,typedListPrefix,typedListRule} from '../src/list-input.mjs';
import {selectionClipboardSlice,clipboardPlainText,copyRichSelection} from '../src/clipboard.mjs';
import {timestampLabel,timestampNodes} from '../lib/note-tools.mjs';
const schema=getSchema([StarterKit.configure({bulletList:false}),BorgBulletList,TaskList,TaskItem,Timestamp]);
const text=value=>({type:'text',text:value});
const p=value=>({type:'paragraph',content:[text(value)]});
const item=value=>({type:'listItem',content:[p(value)]});

test('bullet prefixes wait for text without consuming incomplete checkbox syntax',()=>{
  for(const value of ['- ','- [','- [ ','- [ ]','- [ ] ','- [x] ','+ [-] '])assert.equal(typedListPrefix(value,'bullet'),null,value);
  for(const value of ['- [ ] ','[ ] ','- [X] '])assert.equal(typedListPrefix(value,'task'),null,value);
  assert.equal(typedListPrefix('- next','bullet').length,2);
  assert.equal(typedListPrefix('- [literal text','bullet').length,2);
  assert.deepEqual(typedListPrefix('- [ ] task','task'),{length:6,checked:false,partial:false});
  assert.deepEqual(typedListPrefix('[X] task','task'),{length:4,checked:true,partial:false});
  assert.equal(typedListPrefix('- [-] task','task').partial,true);
});

test('typed list conversion preserves the first character, checkbox state, and caret',()=>{
  for(const [input,kind,type,body] of [['- h','bullet','bulletList','h'],['- [ ] h','task','taskList','h'],['[X] done','task','taskList','done'],['- [literal','bullet','bulletList','[literal']]){
    const doc=schema.nodeFromJSON({type:'doc',content:[p(input)]});
    const state=EditorState.create({doc,selection:TextSelection.create(doc,1+input.length)}),tr=state.tr;
    const rule=typedListRule(schema.nodes[kind==='task'?'taskItem':'bulletList'],kind),match=Object.assign([input],{data:typedListPrefix(input,kind)});
    rule.handler({state:{tr},range:{from:1,to:1+input.length},match});tr.doc.check();
    assert.equal(tr.doc.firstChild.type.name,type);assert.equal(tr.doc.textContent,body);assert.equal(tr.selection.$from.parentOffset,body.length);
    if(kind==='task')assert.equal(tr.doc.firstChild.firstChild.attrs.checked,input.includes('[X]'));
  }
});

test('plain clipboard fallback preserves nested bullets, checkboxes, and readable dates',()=>{
  const doc=schema.nodeFromJSON({type:'doc',content:[{type:'bulletList',content:[{type:'listItem',content:[p('First'),{type:'bulletList',content:[item('Nested')]}]},item('Second')]},{type:'taskList',content:[{type:'taskItem',attrs:{checked:true},content:[p('Finished')]},{type:'taskItem',attrs:{checked:false,partial:true},content:[p('Progress')]}]},{type:'paragraph',content:[{type:'timestamp',attrs:{value:'2026-01-02 09:12'}}]}]});
  assert.equal(clipboardPlainText(doc.content),'- First\n  - Nested\n- Second\n\n- [x] Finished\n- [-] Progress\n\nFri, 2 Jan 2026 · 09:12');
});

test('copying the second numbered item retains its list and original number',()=>{
  const doc=schema.nodeFromJSON({type:'doc',content:[{type:'orderedList',attrs:{start:5},content:[item('First'),item('Second'),item('Third')]}]});
  let pos;doc.descendants((node,start)=>{if(node.isText&&node.text==='Second')pos=start;});
  const selection=TextSelection.create(doc,pos,pos+6),slice=selectionClipboardSlice(selection);
  assert.equal(slice.content.firstChild.type.name,'orderedList');assert.equal(slice.content.firstChild.attrs.start,6);
  assert.equal(clipboardPlainText(slice.content),'6. Second');assert.equal(doc.firstChild.attrs.start,5);
});

test('clipboard handler leaves code/equation fields and unavailable clipboard APIs to the browser',()=>{
  const view={state:{selection:{empty:false}}};
  assert.equal(copyRichSelection(view,{clipboardData:null}),false);
  assert.equal(copyRichSelection(view,{clipboardData:{},target:{closest:()=>true}}),false);
});

test('timestamp presentation changes without changing stored or imported dates',()=>{
  assert.equal(timestampLabel('2026-12-08'),'Tue, 8 Dec 2026');
  assert.equal(timestampLabel('2024-02-29 23:59'),'Thu, 29 Feb 2024 · 23:59');
  assert.equal(timestampNodes('[2026-01-02 Fri 09:12]')[0].attrs.value,'2026-01-02 09:12');
});
