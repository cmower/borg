import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../lib/store.mjs';
import {validateDocument} from '../lib/model.mjs';
import {procurementTemplate,templateSection,validateTemplates,instantiateTemplate,mergeTemplates} from '../lib/templates.mjs';
import {exportArchive,importArchive} from '../lib/archive.mjs';

test('procurement produces independent editable sections with calendar date offsets',()=>{
  const template=procurementTemplate();template.sections[0].notes='Order {{item}}\nFor procurement';template.sections[0].tags='admin, {{item}}';
  const input={item:'A & B <monitor>',purchase:'2028-02-25'};
  const sections=instantiateTemplate(template,input),again=instantiateTemplate(template,input);
  assert.equal(sections[0].title,'Procure A & B <monitor>');
  assert.equal(sections[0].children[0].deadline,'2028-02-25');
  assert.equal(sections[0].children[1].deadline,'2028-03-03');
  assert.equal(sections[0].children[1].status,'TODO');
  assert.equal(sections[0].body.content[0].content[0].text,'Order A & B <monitor>');
  assert.notEqual(sections[0].id,again[0].id);assert.notEqual(sections[0].children[0].id,again[0].children[0].id);
  sections[0].children[0].title='Changed';assert.equal(template.sections[0].children[0].title,'Get {{item}}');
  validateDocument({format:'borg',version:1,title:'Procurement',sections});
  assert.ok(!JSON.stringify(sections).includes('template'));
});

test('date rules handle year boundaries, negative offsets, invalid input and nesting limits',()=>{
  const template=procurementTemplate();template.sections[0].scheduled={field:'purchase',offset:-7};
  const result=instantiateTemplate(template,{item:'Desk',purchase:'2026-12-29'});
  assert.equal(result[0].scheduled,'2026-12-22');assert.equal(result[0].children[1].deadline,'2027-01-05');
  assert.throws(()=>instantiateTemplate(template,{item:'Desk',purchase:'2026-02-30'}),/valid date/);
  assert.throws(()=>instantiateTemplate(template,{item:'',purchase:'2026-12-29'}),/Item name/);
  assert.throws(()=>instantiateTemplate(template,{item:'Desk',purchase:'2026-12-29'},{parentDepth:14}),/16 section levels/);
  assert.equal(instantiateTemplate(template,{item:'Desk',purchase:'2026-12-29'},{parentDepth:13})[0].children.length,2);
  assert.throws(()=>instantiateTemplate(template,{item:'x'.repeat(600),purchase:'2026-12-29'}),/too long/);
});

test('template validation rejects unknown fields, invalid rules, duplicate IDs and excessive nesting',()=>{
  let template=procurementTemplate();template.sections[0].title='{{missing}}';assert.throws(()=>validateTemplates([template]),/Define the variable/);
  template=procurementTemplate();template.sections[0].children[0].deadline.field='item';assert.throws(()=>validateTemplates([template]),/date variable/);
  template=procurementTemplate();template.sections[0].children[0].deadline.offset=1.5;assert.throws(()=>validateTemplates([template]),/whole number/);
  template=procurementTemplate();template.fields.push({...template.fields[0]});assert.throws(()=>validateTemplates([template]),/unique key/);
  template=procurementTemplate();assert.throws(()=>validateTemplates([template,template]),/unique ID/);
  template=procurementTemplate();let node=template.sections[0];node.children=[];for(let i=0;i<15;i++){node.children=[templateSection()];node=node.children[0];}validateTemplates([template]);node.children=[templateSection()];assert.throws(()=>validateTemplates([template]),/16 levels/);
});

test('templates survive restart, workspace updates and ZIP export/import without duplication',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-templates-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const source=new Store(path.join(root,'source')),destination=new Store(path.join(root,'destination'));await source.init();await destination.init();
  const template=procurementTemplate();let ws=await source.workspace();ws=await source.saveWorkspace({...ws,templates:[template]},ws.revision);
  assert.deepEqual((await new Store(source.root).workspace()).templates,[template]);
  await assert.rejects(()=>source.saveWorkspace({...ws,templates:[]},null),{status:409});
  ws=await source.saveWorkspace({order:[],pinned:[]},ws.revision);assert.deepEqual(ws.templates,[template]);
  const zip=await exportArchive(source);let result=await importArchive(destination,zip);assert.ok(result.results.every(r=>r.ok),JSON.stringify(result));
  assert.deepEqual((await destination.workspace()).templates,[template]);
  await importArchive(destination,zip);assert.equal((await destination.workspace()).templates.length,1);
  ws=await source.workspace();await source.saveWorkspace({...ws,templates:[]},ws.revision);assert.deepEqual((await source.workspace()).templates,[]);
});

test('import preserves conflicting template versions with fresh IDs',()=>{
  const original=procurementTemplate(),changed=structuredClone(original);changed.sections[0].title='Buy {{item}}';
  const result=mergeTemplates([original],[changed]);assert.equal(result.length,2);assert.notEqual(result[0].id,result[1].id);assert.match(result[1].name,/imported/);assert.equal(result[0].sections[0].title,'Procure {{item}}');
});
