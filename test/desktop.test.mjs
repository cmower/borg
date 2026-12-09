import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {desktopURL,externalURL,electronExecutable} from '../packaging/desktop-policy.mjs';
import {preferencesDirectory} from '../packaging/installation-paths.mjs';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState,TextSelection} from '@tiptap/pm/state';
import {emacsAction} from '../src/emacs.mjs';

test('desktop navigation accepts only its local server and safe external links',()=>{
  assert.equal(desktopURL('http://127.0.0.1:4318'),'http://127.0.0.1:4318/');
  for(const url of ['https://example.com','http://localhost:4318','http://127.0.0.1:4318@evil.test','file:///etc/passwd','http://127.0.0.1:4318/elsewhere','http://user@127.0.0.1:4318','http://127.0.0.1:4318/?code=1'])assert.equal(desktopURL(url),null);
  for(const url of ['javascript:alert(1)','file:///tmp/file','data:text/html,hello','shell:AppsFolder','https://name:secret@example.com'])assert.equal(externalURL(url),null);
  assert.equal(externalURL('https://example.com/notes'),'https://example.com/notes');assert.equal(externalURL('mailto:hello@example.com'),'mailto:hello@example.com');
});
test('browser and desktop installations have separate settings on all operating systems',()=>{
  for(const platform of ['win32','darwin','linux']){
    const browser=preferencesDirectory(false,{},platform,'/home/test'),desktop=preferencesDirectory(true,{},platform,'/home/test');assert.notEqual(browser,desktop);
    assert.equal(preferencesDirectory(true,{BORG_SETTINGS_DIR:'/qa'},platform,'/home/test'),'/qa');
    assert.ok(electronExecutable('/app',platform).startsWith(path.join('/app')+path.sep));
  }
  assert.equal(preferencesDirectory(true,{},'linux','/home/test'),path.join('/home/test','.config','borg-desktop'));
});
test('vertical Emacs motion crosses paragraph spacing, retains the goal column and extends the mark',()=>{
  const schema=getSchema([StarterKit]),texts=['0123456789012345','Hi','0123456789012345'],nodes=texts.map(text=>({text}));
  const doc=schema.node('doc',null,texts.map(text=>schema.node('paragraph',null,schema.text(text))));
  const starts=[1,texts[0].length+3,texts[0].length+texts[1].length+5];
  let state=EditorState.create({doc,selection:TextSelection.create(doc,9)});
  const locate=pos=>{const row=starts.findLastIndex(n=>n<=pos);return {node:nodes[row],offset:Math.min(texts[row].length,pos-starts[row])};};
  const native={anchorNode:nodes[0],anchorOffset:8,focusNode:nodes[0],focusOffset:8,
    collapse(node,offset){this.anchorNode=this.focusNode=node;this.anchorOffset=this.focusOffset=offset;},
    modify(_alter,direction){const row=Math.max(0,Math.min(2,nodes.indexOf(this.focusNode)+(direction==='forward'?1:-1)));this.collapse(nodes[row],Math.min(this.focusOffset,texts[row].length));},
    setBaseAndExtent(a,ao,f,fo){this.anchorNode=a;this.anchorOffset=ao;this.focusNode=f;this.focusOffset=fo;}};
  const view={get state(){return state;},dom:{ownerDocument:{getSelection:()=>native},contains:node=>nodes.includes(node)},domAtPos:locate,
    posAtDOM:(node,offset)=>starts[nodes.indexOf(node)]+offset,
    coordsAtPos:pos=>{const p=locate(pos),top=nodes.indexOf(p.node)*90;return {left:p.offset*10,top,bottom:top+16};},
    posAtCoords:({left,top})=>{const row=Math.round(top/90);return {pos:starts[row]+Math.min(texts[row].length,Math.round(left/10))};}};
  const storage={mark:null,goalX:null};
  const run=action=>{const oldNode=native.focusNode,oldOffset=native.focusOffset;assert.ok(emacsAction(state,action,storage,tr=>{assert.equal(native.focusNode,oldNode);assert.equal(native.focusOffset,oldOffset);state=state.apply(tr);},view));const p=locate(state.selection.head);native.collapse(p.node,p.offset);};
  run('mark');run('down');assert.equal(state.selection.head,starts[1]+2);run('down');assert.equal(state.selection.head,starts[2]+8);assert.equal(state.selection.anchor,9);run('up');run('up');assert.equal(state.selection.head,9);assert.equal(storage.goalX,80);
  run('forward');assert.equal(storage.goalX,null);
});
