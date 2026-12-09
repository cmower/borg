import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState,NodeSelection,TextSelection} from '@tiptap/pm/state';
import {history,undo} from '@tiptap/pm/history';
import {Timestamp,DateHeading,insertDateHeading} from '../src/note-tools.mjs';
import {emacsAction} from '../src/emacs.mjs';
import {defaultSettings,validateSettings,themeVariables} from '../lib/settings.mjs';
import {fullCrop,cropCorner,validCrop} from '../lib/image-style.mjs';
import {Store} from '../lib/store.mjs';
import {newDocument,validateDocument} from '../lib/model.mjs';
import {referenceTargets} from '../lib/references.mjs';
import {exportArchive,importArchive} from '../lib/archive.mjs';
const schema=getSchema([StarterKit,Timestamp,DateHeading.extend({addAttributes(){return {...this.parent(),referenceId:{default:null}};}})]);
function state(text='hello world',pos=1){const doc=schema.node('doc',null,[schema.node('paragraph',null,text?schema.text(text):undefined)]);return EditorState.create({doc,selection:TextSelection.create(doc,pos),plugins:[history()]});}
test('date headings preserve text, support date edits and undo, and keep stable link targets',()=>{
  let s=state('Today’s notes',1),before=s.doc;
  s=s.apply(insertDateHeading(s.tr,'2026-12-09'));assert.equal(s.doc.child(0).type.name,'dateHeading');assert.equal(s.doc.child(1).textContent,'Today’s notes');assert.equal(s.selection.$from.parent.type.name,'paragraph');
  const id=s.doc.child(0).attrs.referenceId,tr=s.tr;Timestamp.config.addCommands.call(Timestamp).updateTimestampAt(0,'2026-12-10')({tr,dispatch:()=>{}});s=s.apply(tr);assert.equal(s.doc.child(0).attrs.referenceId,id);
  const doc=newDocument('Notes');doc.sections[0].body=s.doc.toJSON();validateDocument(doc);assert.equal(referenceTargets(doc).find(t=>t.kind==='Date').targetId,id);
  undo(s,tr=>{s=s.apply(tr);});undo(s,tr=>{s=s.apply(tr);});assert.deepEqual(s.doc.toJSON(),before.toJSON());
  let middle=state('Before after',7);middle=middle.apply(insertDateHeading(middle.tr,'2026-12-09'));assert.equal(middle.doc.child(0).textContent,'Before');assert.equal(middle.doc.child(2).textContent,' after');
  const list=schema.node('doc',null,[schema.node('bulletList',null,[schema.node('listItem',null,[schema.node('paragraph',null,schema.text('A list note'))])])]);
  let inList=EditorState.create({doc:list,selection:TextSelection.create(list,3)});inList=inList.apply(insertDateHeading(inList.tr,'2026-12-09'));inList.doc.check();assert.equal(inList.doc.textContent,'A list note');assert.equal(inList.selection.$from.parent.type.name,'paragraph');
});
test('timestamp insertion differentiates paragraph starts from inline positions and honours explicit choice',()=>{
  const cmd=Timestamp.config.addCommands.call(Timestamp).insertTimestamp;
  for(const [pos,mode,heading] of [[1,'auto',true],[4,'auto',false],[1,'inline',false],[4,'heading',true]]){const s=state('Notes',pos),tr=s.tr;let inline;
    assert.equal(cmd('2026-12-09',mode)({state:s,tr,dispatch:()=>{},commands:{insertContent:content=>{inline=content;return true;}}}),true);
    assert.equal(tr.docChanged,heading);if(!heading)assert.equal(inline[0].type,'timestamp');
  }
});
test('Emacs movement, mark, rich kill/yank, Unicode deletion and undo operate on editor state',()=>{
  let s=state('hello world'),storage={mark:null};const run=key=>emacsAction(s,key,storage,tr=>{s=s.apply(tr);});
  run('word-right');assert.equal(s.selection.head,6);run('end');assert.equal(s.selection.head,12);run('start');assert.equal(s.selection.head,1);
  run('mark');run('word-right');assert.equal(s.selection.from,1);assert.equal(s.selection.to,6);run('cut');assert.equal(s.doc.textContent,' world');run('yank');assert.equal(s.doc.textContent,'hello world');
  run('kill');assert.equal(s.doc.textContent,'hello');run('yank');assert.equal(s.doc.textContent,'hello world');
  s=state('😀é',1);storage.mark=null;run('forward');assert.equal(s.selection.head,3);run('backspace');assert.equal(s.doc.textContent,'é');assert.equal(undo(s,tr=>{s=s.apply(tr);}),true);assert.equal(s.doc.textContent,'😀é');
  s=state('After date',1);s=s.apply(insertDateHeading(s.tr,'2026-12-09'));const withDate=s.doc;s=s.apply(s.tr.setSelection(NodeSelection.create(s.doc,0)));run('forward');assert.equal(s.selection.$from.parent.type.name,'paragraph');
  s=s.apply(s.tr.setSelection(NodeSelection.create(s.doc,0)));run('delete');assert.equal(s.doc.child(0).type.name,'paragraph');s.doc.check();run('yank');assert.deepEqual(s.doc.toJSON(),withDate.toJSON());
});
test('image cropping stays in bounds and document validation rejects unsafe styling',()=>{
  for(const corner of ['nw','ne','sw','se'])for(const n of [-200,20,200])assert.ok(validCrop(cropCorner({...fullCrop},corner,n,-n)));
  const doc=newDocument();doc.sections[0].body.content=[{type:'image',attrs:{src:'/assets-local/'+'a'.repeat(64)+'.png',crop:{x:10,y:20,width:80,height:60},borderWidth:3,borderColor:'#123456',cornerRadius:15}}];validateDocument(doc);
  for(const patch of [{crop:{x:90,y:0,width:30,height:100}},{borderWidth:-1},{cornerRadius:Infinity},{borderColor:'url(https://example.com)'}]){const bad=structuredClone(doc);Object.assign(bad.sections[0].body.content[0].attrs,patch);assert.throws(()=>validateDocument(bad));}
});
test('settings persist through workspace edits and ZIP transfer alongside dated notes and styled images',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-settings-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const a=new Store(path.join(root,'a')),b=new Store(path.join(root,'b'));await a.init();await b.init();
  const settings={...defaultSettings,emacs:true,accent:'#775599',sidebarWidth:330};let ws=await a.workspace();await a.saveWorkspace({...ws,settings},ws.revision);ws=await a.workspace();await a.saveWorkspace({order:ws.order,pinned:ws.pinned},ws.revision);assert.deepEqual((await a.workspace()).settings,settings);
  const doc=newDocument('Image notes'),image=await a.image(Buffer.from([137,80,78,71,13,10,26,10,1]),'image/png');doc.sections[0].body.content=[{type:'dateHeading',attrs:{value:'2026-12-09'}},{type:'image',attrs:{src:image.src,crop:{x:10,y:10,width:80,height:80},borderColor:'#123456',borderWidth:2,cornerRadius:10}}];await a.save('notes.borg',doc,null);
  const result=await importArchive(b,await exportArchive(a));assert.ok(result.results.every(r=>r.ok));assert.deepEqual((await b.workspace()).settings,settings);
  const imported=await b.read(result.results.find(r=>r.name==='notes.borg').id);assert.deepEqual(imported.document.sections[0].body.content,doc.sections[0].body.content);
  assert.throws(()=>validateSettings({emacs:'yes'}));assert.throws(()=>validateSettings({page:'red;display:none'}));assert.throws(()=>validateSettings({fontSize:999}));assert.equal(themeVariables({...settings,page:'#111111'})['--ink'],'#e6edf5');
});
