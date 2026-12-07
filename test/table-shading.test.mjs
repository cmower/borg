import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getSchema } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableRow } from '@tiptap/extension-table';
import { EditorState, TextSelection, NodeSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { history, undo } from '@tiptap/pm/history';
import { BorgTableCell, BorgTableHeader } from '../src/table-cells.mjs';
import { shadeTable, shadingCells } from '../src/table-shading.mjs';
import { cellColour } from '../lib/cell-colour.mjs';
import { newDocument, validateDocument } from '../lib/model.mjs';
import { Store } from '../lib/store.mjs';
import { exportArchive, importArchive } from '../lib/archive.mjs';

const schema=getSchema([StarterKit,Table,TableRow,BorgTableCell,BorgTableHeader]);
const para=text=>({type:'paragraph',content:text?[{type:'text',text}]:[]});
const cell=(text,attrs={},header=false)=>({type:header?'tableHeader':'tableCell',attrs,content:[para(text)]});
const row=(...cells)=>({type:'tableRow',content:cells});
function fixture(rows=[row(cell('A',{},true),cell('B',{},true),cell('C',{},true)),row(cell('D'),cell('E'),cell('F')),row(cell('G'),cell('H'),cell('I'))]) {
  const doc=schema.nodeFromJSON({type:'doc',content:[{type:'table',content:rows},para('Outside')]});
  const positions={};doc.descendants((node,pos)=>{if(['tableCell','tableHeader'].includes(node.type.name))positions[node.textContent]=pos;});
  return {state:EditorState.create({doc,plugins:[history()]}),positions};
}
function choose(state,positions,a,b) {
  return state.apply(state.tr.setSelection(b?CellSelection.create(state.doc,positions[a],positions[b]):TextSelection.create(state.doc,positions[a]+2)));
}
function shade(state,scope,colour) {
  const tr=state.tr;assert.equal(shadeTable(scope,colour)({state,tr,dispatch:()=>{}}),true);return state.apply(tr);
}
const colours=state=>{const result={};state.doc.descendants(node=>{if(['tableCell','tableHeader'].includes(node.type.name))result[node.textContent]=node.attrs.backgroundColor;});return result;};

test('shading uses the selected cells, preserves header types and content, and supports Undo',()=>{
  let {state,positions}=fixture();state=choose(state,positions,'A','E');const before=state.doc;
  state=shade(state,'cells','#cfe9ff');assert.deepEqual(Object.entries(colours(state)).filter(([,c])=>c).map(([t])=>t),['A','B','D','E']);
  assert.equal(state.doc.firstChild.firstChild.firstChild.type.name,'tableHeader');assert.equal(state.doc.textContent,before.textContent);
  assert.equal(state.selection instanceof CellSelection,true);
  assert.equal(undo(state,tr=>{state=state.apply(tr);}),true);assert.ok(state.doc.eq(before));
});
test('row and column shading expand around selected cells without affecting other cells',()=>{
  const fixtureState=fixture();let state=choose(fixtureState.state,fixtureState.positions,'E');
  state=shade(state,'rows','#c9efdd');assert.deepEqual(Object.entries(colours(state)).filter(([,c])=>c).map(([t])=>t),['D','E','F']);
  state=shade(state,'columns','#ffd4e2');assert.equal(colours(state).B,'#ffd4e2');assert.equal(colours(state).E,'#ffd4e2');assert.equal(colours(state).H,'#ffd4e2');assert.equal(colours(state).D,'#c9efdd');assert.equal(colours(state).A,null);
});
test('mixed colours apply to every selected cell even if the anchor already has the desired colour',()=>{
  let {state,positions}=fixture();state=choose(state,positions,'A');state=shade(state,'cells','#cfe9ff');state=choose(state,positions,'A','E');state=shade(state,'cells','#cfe9ff');
  for(const name of ['A','B','D','E'])assert.equal(colours(state)[name],'#cfe9ff');
  state=shade(state,'cells','transparent');for(const name of ['A','B','D','E'])assert.equal(colours(state)[name],'transparent');
});
test('merged cells crossing selected rows/columns are included once without changing spans',()=>{
  let {state,positions}=fixture([row(cell('A',{rowspan:2}),cell('B',{colspan:2})),row(cell('C'),cell('D')),row(cell('E'),cell('F'),cell('G'))]);
  state=choose(state,positions,'C');assert.deepEqual(shadingCells(state,'rows').map(c=>c.node.textContent),['A','C','D']);
  state=shade(state,'rows','#e4d8ff');assert.equal(state.doc.nodeAt(positions.A).attrs.rowspan,2);assert.equal(colours(state).B,null);
  state=choose(state,positions,'D');assert.deepEqual(shadingCells(state,'columns').map(c=>c.node.textContent),['B','D','G']);
  state=shade(state,'columns','#ffe2c1');assert.equal(state.doc.nodeAt(positions.B).attrs.colspan,2);assert.equal(colours(state).C,'#e4d8ff');
});
test('whole table selections and out-of-table commands are handled without accidental edits',()=>{
  let {state}=fixture();state=state.apply(state.tr.setSelection(NodeSelection.create(state.doc,0)));state=shade(state,'table','#ffffff');assert.ok(Object.values(colours(state)).every(c=>c==='#ffffff'));
  state=state.apply(state.tr.setSelection(TextSelection.atEnd(state.doc)));const tr=state.tr;assert.equal(shadeTable('cells','#cfe9ff')({state,tr,dispatch:()=>{}}),false);assert.equal(tr.docChanged,false);
});
test('cell shading validates and survives saving, reload and library ZIP transfers',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-shading-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const source=new Store(path.join(root,'source')),target=new Store(path.join(root,'target'));await source.init();await target.init();
  let {state,positions}=fixture();state=shade(choose(state,positions,'E'),'columns','#cfe9ff');const doc=newDocument('Shaded cells');doc.sections[0].body=JSON.parse(JSON.stringify(state.doc.toJSON()));validateDocument(doc);
  await source.save('shading.borg',doc,null);assert.deepEqual((await source.read('shading.borg')).document,doc);
  await importArchive(target,await source.serial(()=>exportArchive(source)));assert.deepEqual((await target.read('shading.borg')).document,doc);
  for(const bad of ['url(https://example.com)','red;position:fixed',{},'#ff',123]){const broken=structuredClone(doc);broken.sections[0].body.content[0].content[0].content[0].attrs.backgroundColor=bad;assert.throws(()=>validateDocument(broken),/shading/);}
  assert.equal(cellColour('rgb(207, 233, 255)'),'#cfe9ff');assert.equal(cellColour('#ABC'),'#aabbcc');assert.equal(cellColour('rgb(999,0,0)'),null);
});
