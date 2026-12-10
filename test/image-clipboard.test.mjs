import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import {EditorState,NodeSelection,TextSelection} from '@tiptap/pm/state';
import {history,undo} from '@tiptap/pm/history';
import {selectedClipboardImage,imageClipboardLayout,copyImageSelection,writeImageClipboard} from '../src/image-clipboard.mjs';
const schema=getSchema([StarterKit,Image]);
function fixture(){
  const doc=schema.node('doc',null,[schema.node('image',{src:'/assets-local/example.png'}),schema.node('paragraph',null,schema.text('Keep this text'))]);
  let state=EditorState.create({doc,selection:NodeSelection.create(doc,0),plugins:[history()]});
  const errors=[],view={dom:{ownerDocument:{}},get state(){return state;},dispatch(tr){state=state.apply(tr);}};
  return {view,errors,options:{onError:message=>errors.push(message)},event(type='copy'){return {type,preventDefault(){this.prevented=true;}};}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('image copying recognizes node and range selections without replacing mixed rich text copies',()=>{
  const {view}=fixture();assert.equal(selectedClipboardImage(view.state.selection).type.name,'image');
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,2,6)));
  assert.equal(selectedClipboardImage(view.state.selection),null);
  assert.equal(selectedClipboardImage({content:()=>({content:view.state.doc.content})}),null);
});

test('copy writes an image without modifying the document or creating a text placeholder',async()=>{
  const f=fixture(),before=f.view.state.doc,event=f.event();let copied;
  assert.equal(copyImageSelection(f.view,event,{...f.options,write:async attrs=>{copied=attrs;}}),true);
  await settle();assert.equal(copied.src,'/assets-local/example.png');assert.equal(event.prevented,true);assert.equal(f.view.state.doc,before);assert.deepEqual(f.errors,[]);
});

test('image cut waits for clipboard success, retains later selection text and can be undone',async()=>{
  const f=fixture(),before=f.view.state.doc;let complete;
  copyImageSelection(f.view,f.event('cut'),{...f.options,write:()=>new Promise(resolve=>{complete=resolve;})});
  assert.equal(f.view.state.doc,before);
  f.view.dispatch(f.view.state.tr.setSelection(TextSelection.create(before,2,6)));
  complete();await settle();assert.equal(f.view.state.doc.childCount,1);assert.equal(f.view.state.doc.textContent,'Keep this text');
  undo(f.view.state,tr=>f.view.dispatch(tr));assert.ok(f.view.state.doc.eq(before));
});

test('failed image writes and concurrent edits never delete image data',async()=>{
  const f=fixture(),before=f.view.state.doc;
  copyImageSelection(f.view,f.event('cut'),{...f.options,write:()=>Promise.reject(Error('denied'))});await settle();
  assert.equal(f.view.state.doc,before);assert.match(f.errors[0],/Could not copy/);
  let complete;copyImageSelection(f.view,f.event('cut'),{...f.options,write:()=>new Promise(resolve=>{complete=resolve;})});
  f.view.dispatch(f.view.state.tr.insertText('!',2));complete();await settle();
  assert.equal(f.view.state.doc.firstChild.type.name,'image');assert.match(f.view.state.doc.textContent,/!/);assert.match(f.errors[1],/not cut/);
});

test('PNG layout retains native resolution, crops correctly, and scales borders with displayed size',()=>{
  const plain=imageClipboardLayout({},1000,500);assert.equal(plain.width,1000);assert.equal(plain.height,500);assert.equal(plain.border,0);
  const cropped=imageClipboardLayout({crop:{x:25,y:20,width:50,height:60},width:204,borderWidth:2,cornerRadius:10},800,400);
  assert.deepEqual(cropped.source,{x:200,y:80,width:400,height:240});assert.equal(cropped.border,4);assert.equal(cropped.radius,20);assert.equal(cropped.width,408);assert.equal(cropped.height,248);
  assert.throws(()=>imageClipboardLayout({crop:{x:90,y:0,width:30,height:100}},100,100),/Invalid image crop/);
});

test('unsupported image clipboard APIs fail explicitly instead of writing placeholder text',()=>{
  assert.throws(()=>writeImageClipboard({}, {defaultView:{navigator:{}}}),/cannot copy images/);
});
