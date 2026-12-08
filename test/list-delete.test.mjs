import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {EditorState,TextSelection} from '@tiptap/pm/state';
import {history,undo} from '@tiptap/pm/history';
import {TaskList,TaskItem} from '../src/note-tools.mjs';
import {deleteListBoundary} from '../src/list-delete.mjs';
const schema=getSchema([StarterKit,TaskList,TaskItem]);
const p=text=>schema.nodes.paragraph.create(null,text?schema.text(text):null);
const li=(text,...children)=>schema.nodes.listItem.create(null,[p(text),...children]);
const list=(...items)=>schema.nodes.bulletList.create(null,items);
function stateFor(content,text='First',offset=text.length){const doc=schema.nodes.doc.create(null,content);let pos;doc.descendants((node,start)=>{if(node.isText&&node.text===text)pos=start+offset;});return EditorState.create({doc,selection:TextSelection.create(doc,pos),plugins:[history()]});}

test('Delete after a final bullet removes a blank paragraph without adding a bullet and supports undo',()=>{
  let state=stateFor([list(li('F')),p(''),p('Later')],'F');state=state.apply(state.tr.insertText('irst'));const before=state.doc;
  assert.equal(deleteListBoundary(state,tr=>{state=state.apply(tr);}),true);
  assert.equal(state.doc.firstChild.childCount,1);assert.equal(state.doc.childCount,2);assert.equal(state.doc.lastChild.textContent,'Later');assert.equal(state.selection.$from.parentOffset,5);
  assert.equal(undo(state,tr=>{state=state.apply(tr);}),true);assert.deepEqual(state.doc.toJSON(),before.toJSON());
});
test('Delete joins following rich paragraph text into the same item, preserving marks and caret',()=>{
  const after=schema.nodes.paragraph.create(null,schema.text(' next',[schema.marks.bold.create()]));let state=stateFor([list(li('First')),after]);
  assert.equal(deleteListBoundary(state,tr=>{state=state.apply(tr);}),true);state.doc.check();
  assert.equal(state.doc.childCount,1);assert.equal(state.doc.firstChild.childCount,1);assert.equal(state.doc.textContent,'First next');assert.equal(state.doc.firstChild.firstChild.firstChild.lastChild.marks[0].type.name,'bold');assert.equal(state.selection.$from.parentOffset,5);
});
test('the boundary fix also handles numbered and checked lists without changing their attributes',()=>{
  for(const [wrapper,item,attrs,itemAttrs] of [['orderedList','listItem',{start:5},{}],['taskList','taskItem',{}, {checked:true}]]){
    const node=schema.nodes[wrapper].create(attrs,schema.nodes[item].create(itemAttrs,p('First')));let state=stateFor([node,p('')]);
    assert.equal(deleteListBoundary(state,tr=>{state=state.apply(tr);}),true);assert.equal(state.doc.firstChild.childCount,1);assert.deepEqual(state.doc.firstChild.attrs,node.attrs);assert.deepEqual(state.doc.firstChild.firstChild.attrs,node.firstChild.attrs);
  }
});
test('Delete within a line, between items, before a nested list, or at document end delegates to normal editing',()=>{
  const states=[stateFor([list(li('First')),p('')],'First',2),stateFor([list(li('First'),li('Second'))]),stateFor([list(li('First',list(li('Nested'))))]),stateFor([list(li('First'))]),stateFor([p('First'),p('Second')])];
  for(const state of states){let dispatched=false;assert.equal(deleteListBoundary(state,()=>{dispatched=true;}),false);assert.equal(dispatched,false);}
  const state=states[0].apply(states[0].tr.setSelection(TextSelection.create(states[0].doc,3,8)));assert.equal(deleteListBoundary(state),false);
});
test('a nested final bullet can consume the following paragraph without changing the outline',()=>{
  let state=stateFor([list(li('Outer',list(li('First')))),p('')]);assert.equal(deleteListBoundary(state,tr=>{state=state.apply(tr);}),true);state.doc.check();
  assert.equal(state.doc.childCount,1);assert.equal(state.doc.firstChild.childCount,1);assert.equal(state.doc.firstChild.firstChild.childCount,2);assert.equal(state.doc.firstChild.firstChild.lastChild.firstChild.textContent,'First');
});
