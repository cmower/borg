import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState,TextSelection} from '@tiptap/pm/state';
import {history,closeHistory} from '@tiptap/pm/history';
import {EmacsKeys} from '../src/emacs.mjs';
import {clipboardPlainText,desktopClipboardImage,pastedImageFiles} from '../src/clipboard.mjs';
import {clipboardContent,writeClipboardRequest,readClipboardImageRequest} from '../packaging/desktop-policy.mjs';

const schema=getSchema([StarterKit]);
function fixture(doc=schema.node('doc',null,[schema.node('paragraph',null,schema.text('hello'))]),writeClipboard=()=>{}){
  const errors=[],storage=EmacsKeys.config.addStorage.call({options:{writeClipboard,onClipboardError:error=>errors.push(error)}});
  storage.enabled=true;
  const plugins=EmacsKeys.config.addProseMirrorPlugins.call({storage});
  let state=EditorState.create({doc,plugins:[history(),...plugins]});
  const view={get state(){return state;},dispatch(tr){state=state.apply(tr);}};
  const key=(key,extra={})=>plugins[0].props.handleKeyDown(view,{key,ctrlKey:true,altKey:false,metaKey:false,shiftKey:false,target:{closest:()=>null},...extra});
  return {view,storage,errors,key,select(from,to=from){view.dispatch(state.tr.setSelection(TextSelection.create(state.doc,from,to)));}};
}

test('Emacs undo aliases, redo, prefix and interrupted undo use the real editor history',()=>{
  const f=fixture(),text=()=>f.view.state.doc.textContent;
  f.select(6);f.view.dispatch(closeHistory(f.view.state.tr).insertText(' world'));
  assert.equal(f.key('/'),true);assert.equal(text(),'hello');
  assert.equal(f.key('?',{shiftKey:true}),true);assert.equal(text(),'hello world');
  assert.equal(f.key('_',{shiftKey:true}),true);assert.equal(text(),'hello');
  f.key('g');f.key('/');assert.equal(text(),'hello world','Ctrl+G then undo redoes the previous undo');
  f.key('g');f.key('x');assert.equal(f.storage.prefix,'ctrl-x');
  f.key('Control');assert.equal(f.storage.prefix,'ctrl-x','releasing a modifier does not swallow the prefix');
  f.key('u',{ctrlKey:false});assert.equal(text(),'hello');
  f.view.dispatch(closeHistory(f.view.state.tr).insertText(' again'));
  assert.equal(text(),'hello again');f.key('/');assert.equal(text(),'hello','editing starts a fresh undo sequence');
  f.key('/');assert.equal(text(),'hello','an empty history is still handled without a browser shortcut');
});

test('Alt+W and kill commands export rich list selections while Ctrl+Y retains formatting',()=>{
  const doc=schema.nodeFromJSON({type:'doc',content:[{type:'orderedList',attrs:{start:5},content:[{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'first'}]}]},{type:'listItem',content:[{type:'paragraph',content:[{type:'text',text:'second',marks:[{type:'bold'}]}]}]}]}]});
  let start;doc.descendants((node,pos)=>{if(node.isText&&node.text==='second')start=pos;});
  const copied=[],f=fixture(doc,slice=>copied.push(slice));
  f.select(start,start+6);f.key('w',{ctrlKey:false,altKey:true});
  assert.equal(clipboardPlainText(copied[0].content),'6. second');
  assert.equal(copied[0].content.firstChild.firstChild.firstChild.firstChild.marks[0].type.name,'bold');
  assert.equal(f.view.state.doc.textContent,'firstsecond');
  f.key('y');assert.equal(f.view.state.doc.textContent,'firstsecondsecond');
  assert.ok(f.view.state.doc.rangeHasMark(start+6,start+12,schema.marks.bold));
  f.select(start,start+6);f.key('w');assert.equal(copied.length,2);assert.equal(f.view.state.doc.textContent,'firstsecond');
  f.key('/');assert.equal(f.view.state.doc.textContent,'firstsecondsecond');
  f.select(start+6);f.key('k');assert.equal(copied.length,3);assert.equal(clipboardPlainText(copied[2].content),'6. second');
});

test('clipboard errors retain the internal copy and do not break the editor',()=>{
  const f=fixture(undefined,()=>{throw new Error('Clipboard unavailable');});
  f.select(1,6);f.key('w',{ctrlKey:false,altKey:true});
  assert.deepEqual(f.errors,['Clipboard unavailable']);
  f.select(6);f.key('y');assert.equal(f.view.state.doc.textContent,'hellohello');
});

test('Ctrl+V and Alt+V page the document without pasting or changing text',()=>{
  const f=fixture(),scroller={clientHeight:600,scrollHeight:2400,scrollTop:200};
  f.view.dom={parentElement:scroller,ownerDocument:{defaultView:{getComputedStyle:node=>node===scroller?{overflowY:'auto'}:{lineHeight:'24px'}},querySelector:()=>({getBoundingClientRect:()=>({height:100})})}};
  const original=f.view.state.doc;
  assert.equal(f.key('v'),true);assert.equal(scroller.scrollTop,652);
  assert.equal(f.key('v',{ctrlKey:false,altKey:true}),true);assert.equal(scroller.scrollTop,200);
  assert.equal(f.view.state.doc,original);
  f.storage.enabled=false;assert.equal(f.key('v'),false);assert.equal(f.key('/'),false);
});

test('Emacs shortcuts leave other fields, composition, AltGr and ordinary paste alone',()=>{
  const f=fixture();
  for(const extra of [{target:{closest:()=>({})}},{isComposing:true},{getModifierState:name=>name==='AltGraph'},{ctrlKey:false,metaKey:true},{shiftKey:true}])assert.equal(f.key('v',extra),false);
  f.key('x');f.key('g');assert.equal(f.storage.prefix,null);
  assert.equal(f.key('u',{ctrlKey:false}),false);
});

test('desktop clipboard accepts bounded text and HTML without exposing extra formats',()=>{
  assert.deepEqual(clipboardContent({text:'Hello',html:'<strong>Hello</strong>',image:'/private/file'}),{text:'Hello',html:'<strong>Hello</strong>'});
  for(const value of [null,{},'text',{text:'Hello'},{text:3,html:''},{text:'',html:3},{text:'x'.repeat(8*1024*1024+1),html:''},{text:'',html:'x'.repeat(16*1024*1024+1)}])assert.equal(clipboardContent(value),null);
});

test('desktop clipboard awaits writes and rejects foreign windows and frames',async()=>{
  const owner={mainFrame:{}},content={text:'Hello',html:'<b>Hello</b>'};
  for(const [sender,senderFrame,writeFails,expected] of [[owner,owner.mainFrame,false,true],[{},owner.mainFrame,false,false],[owner,{},false,false],[owner,owner.mainFrame,true,false]]){
    const calls=[],event={sender,senderFrame};
    const result=await writeClipboardRequest(event,content,owner,async value=>{await Promise.resolve();assert.deepEqual(value,content);if(writeFails)throw new Error('Clipboard is busy');calls.push(['write']);});assert.equal(result,expected);
    assert.deepEqual(calls,expected?[['write']]:[]);
  }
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

test('Emacs Ctrl+V pastes a screenshot before paging, and pages normally for a text clipboard',async()=>{
  const f=fixture(),scroller={clientHeight:600,scrollHeight:2400,scrollTop:200};
  f.view.dom={parentElement:scroller,ownerDocument:{defaultView:{getComputedStyle:node=>node===scroller?{overflowY:'auto'}:{lineHeight:'24px'}},querySelector:()=>null}};
  let pasted=0;f.storage.pasteImage=async()=>{pasted++;return true;};
  assert.equal(f.key('v'),true);await new Promise(resolve=>setImmediate(resolve));assert.equal(pasted,1);assert.equal(scroller.scrollTop,200);
  f.storage.pasteImage=async()=>false;f.key('v');await new Promise(resolve=>setImmediate(resolve));assert.equal(scroller.scrollTop,752);
  f.storage.pasteImage=async()=>{throw Error('Image too large');};f.key('v');await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.errors,['Image too large']);assert.equal(scroller.scrollTop,752);
});

test('asynchronous clipboard write failures are reported and retain the kill buffer',async()=>{
  const f=fixture(undefined,async()=>{throw Error('Async clipboard unavailable');});f.select(1,6);f.key('w',{ctrlKey:false,altKey:true});
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.errors,['Async clipboard unavailable']);f.select(6);f.key('y');assert.equal(f.view.state.doc.textContent,'hellohello');
});
