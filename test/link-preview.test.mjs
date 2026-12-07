import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument,section,validateDocument} from '../lib/model.mjs';
import {documentPreview} from '../lib/link-preview.mjs';
const para=text=>({type:'paragraph',content:[{type:'text',text}]});
function fixture(){
  const doc=newDocument('Experiments');doc.sections[0].title='Results';doc.sections[0].collapsed=true;doc.sections[0].body.content=[para('Evidence '.repeat(100))];
  const blocks=[
    {type:'equation',attrs:{latex:'E=mc^2'}},
    {type:'image',attrs:{src:'/assets-local/'+'a'.repeat(64)+'.png',caption:'Spectrum'}},
    {type:'table',content:[{type:'tableRow',content:[{type:'tableCell',content:[para('Measurement')]}]}]},
  ];
  doc.sections[0].children=[section('Details',{collapsed:true,body:{type:'doc',content:blocks}})];
  return validateDocument(doc);
}
test('document and folded-section previews provide bounded text without changing fold state',()=>{
  const doc=fixture(),original=structuredClone(doc),whole=documentPreview(doc,{}),part=documentPreview(doc,{sectionId:doc.sections[0].id});
  assert.equal(whole.title,'Experiments');assert.ok(whole.text.length<=280);assert.deepEqual(whole.sections,['Results']);assert.equal(part.kind,'Section');assert.equal(part.trail,'Results');assert.deepEqual(doc,original);
});
test('reference previews show exact math, figure and table content even inside folded subsections',()=>{
  const doc=fixture(),child=doc.sections[0].children[0],previews=child.body.content.map(node=>documentPreview(doc,{sectionId:child.id,targetId:node.attrs.referenceId}));
  assert.equal(previews[0].latex,'E=mc^2');assert.equal(previews[0].trail,'Results / Details');assert.equal(previews[1].image,child.body.content[1].attrs.src);assert.equal(previews[1].text,'Spectrum');assert.deepEqual(previews[2].table,[['Measurement']]);
});
test('missing reference or section targets are reported instead of previewing unrelated content',()=>{
  const doc=fixture();assert.throws(()=>documentPreview(doc,{targetId:'missing'}),/reference no longer exists/);assert.throws(()=>documentPreview(doc,{sectionId:'missing'}),/section no longer exists/);
});
