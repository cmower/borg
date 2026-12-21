import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState,TextSelection} from '@tiptap/pm/state';
import {toggleMark} from '@tiptap/pm/commands';
import {EmacsKeys} from '../src/emacs.mjs';
import {desktopClipboardImage,pastedImageFiles} from '../src/clipboard.mjs';
import {readClipboardImageRequest} from '../packaging/desktop-policy.mjs';

const schema=getSchema([StarterKit]);
function fixture(){
  const storage=EmacsKeys.config.addStorage.call({});storage.enabled=true;
  const editor={commands:{toggleBold:()=>toggleMark(schema.marks.bold)(state,view.dispatch)}};
  const plugins=EmacsKeys.config.addProseMirrorPlugins.call({storage,editor});
  let state=EditorState.create({doc:schema.node('doc',null,[schema.node('paragraph',null,schema.text('hello world'))]),plugins});
  const view={get state(){return state;},dispatch(tr){state=state.apply(tr);}};
  const key=(key,extra={})=>plugins[0].props.handleKeyDown(view,{key,ctrlKey:true,altKey:false,metaKey:false,shiftKey:false,target:{closest:()=>null},...extra});
  return {view,storage,key,plugin:plugins[0],select(from,to=from){view.dispatch(state.tr.setSelection(TextSelection.create(state.doc,from,to)));}};
}
test('Ctrl+B toggles bold for selected text and moves back at a caret',()=>{
  const f=fixture();
  f.select(7);f.key('b');assert.equal(f.view.state.selection.head,6);
  f.select(6,1);
  assert.equal(f.key('b'),true);
  assert.ok(f.view.state.doc.rangeHasMark(1,6,schema.marks.bold));
  assert.equal(f.view.state.doc.rangeHasMark(6,12,schema.marks.bold),false);
  assert.equal(f.view.state.selection.head,1);
  f.select(1);f.key(' ');f.key('f',{ctrlKey:false,altKey:true});
  assert.equal(f.key('b'),true);assert.equal(f.storage.mark,null);
  assert.equal(f.view.state.doc.rangeHasMark(1,6,schema.marks.bold),false);
  f.storage.enabled=false;
  assert.equal(f.key('b'),false);
});
test('Emacs navigation leaves native clipboard, undo/redo and deprecated editing shortcuts untouched',()=>{
  const f=fixture();f.select(1,6);const original=f.view.state;
  for(const key of ['c','x','v','y','z','k','w','d','h','/','_'])assert.equal(f.key(key),false,key+' must not be intercepted');
  for(const key of ['w','v','d','Backspace'])assert.equal(f.key(key,{ctrlKey:false,altKey:true}),false);
  for(const key of ['c','x','v','z'])assert.equal(f.key(key,{ctrlKey:false,metaKey:true}),false);
  assert.equal(f.view.state,original,'native shortcuts retain the selection and document for the browser to handle');
});
test('mark and movement select text, then ordinary copy/paste releases the mark without changing selection',()=>{
  const f=fixture();f.key(' ');f.key('f',{ctrlKey:false,altKey:true});
  assert.equal(f.view.state.selection.from,1);assert.equal(f.view.state.selection.to,6);
  assert.equal(f.key('c'),false);assert.equal(f.storage.mark,null);assert.equal(f.view.state.selection.to,6);
  f.key('e');assert.equal(f.view.state.selection.empty,true);assert.equal(f.view.state.selection.head,12);
  f.key('a');assert.equal(f.view.state.selection.head,1);f.key(' ');f.key('f');assert.equal(f.view.state.selection.to,2);
  f.key('g');assert.equal(f.view.state.selection.empty,true);assert.equal(f.storage.mark,null);
  f.key(' ');f.view.dispatch(f.view.state.tr.insertText('!'));assert.equal(f.storage.mark,null);
});
test('navigation ignores form fields, IME, AltGr, disabled mode and normal modified shortcuts',()=>{
  const f=fixture();
  for(const extra of [{target:{closest:()=>({})}},{isComposing:true},{getModifierState:name=>name==='AltGraph'},{ctrlKey:false,metaKey:true},{shiftKey:true}])assert.equal(f.key('f',extra),false);
  f.storage.enabled=false;assert.equal(f.key('n'),false);f.storage.enabled=true;
  f.key(' ');f.plugin.props.handleDOMEvents.blur();assert.equal(f.storage.mark,null);
});
test('desktop clipboard image bridge reads bounded image data only from the owning frame',async()=>{
  const owner={mainFrame:{}},event={sender:owner,senderFrame:owner.mainFrame},bytes=Uint8Array.of(137,80,78,71,13,10,26,10),blob=new Blob([bytes],{type:'image/png'});
  let reads=0;const read=async()=>{reads++;return [{types:['text/plain','image/png'],getType:async type=>{assert.equal(type,'image/png');return blob;}}];};
  for(const other of [{sender:{},senderFrame:owner.mainFrame},{sender:owner,senderFrame:{}}])assert.equal(await readClipboardImageRequest(other,owner,read),null);
  assert.equal(reads,0);
  const result=await readClipboardImageRequest(event,owner,read),file=await desktopClipboardImage({readClipboardImage:async()=>result});
  assert.equal(file.type,'image/png');assert.equal(file.name,'image.png');assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);
  assert.equal(await readClipboardImageRequest(event,owner,async()=>[{types:['text/plain']}]),null);
  const large=await readClipboardImageRequest(event,owner,async()=>[{types:['image/png'],getType:async()=>({size:12*1024*1024+1})}]);assert.match(large.error,/12 MB/);
  await assert.rejects(desktopClipboardImage({readClipboardImage:async()=>large}),/12 MB/);
  assert.match((await readClipboardImageRequest(event,owner,async()=>{throw Error('busy');})).error,/clipboard/);
  assert.equal(await desktopClipboardImage({}),null);
});

test('image paste accepts browser files or desktop clipboard items without duplicating images',()=>{
  const image=new File(['png'],'image.png',{type:'image/png'}),text=new File(['text'],'text.txt',{type:'text/plain'}),item={kind:'file',type:'image/png',getAsFile:()=>image};
  assert.deepEqual(pastedImageFiles({files:[image,text],items:[item]}),[image]);
  assert.deepEqual(pastedImageFiles({files:[],items:[item,{kind:'file',type:'image/png',getAsFile:()=>null}]}),[image]);
  assert.deepEqual(pastedImageFiles({files:[text]}),[]);
});
