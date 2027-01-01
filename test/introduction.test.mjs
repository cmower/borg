import test from 'node:test';
import assert from 'node:assert/strict';
import {newDocument,validateDocument} from '../lib/model.mjs';
import {referenceOutline,referenceTargets} from '../lib/references.mjs';
import {documentPreview} from '../lib/link-preview.mjs';
import {searchDocument} from '../lib/search.mjs';
import {figureOffsets} from '../lib/figures.mjs';
import {parseNativeOrg,patchNativeOrg} from '../lib/native-org.mjs';

test('document content is optional, validated and searchable without inventing headings',()=>{
  const doc=newDocument('Physics');
  assert.ok(!Object.hasOwn(validateDocument(doc),'body'));
  doc.body={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Physics of light'}]}]};
  validateDocument(doc);
  assert.equal(searchDocument('physics.borg',doc,'light')[0].sectionId,'');
  assert.match(documentPreview(doc,{}).text,/^Physics of light/);
  assert.deepEqual(referenceOutline(doc).map(t=>t.label),['Notes']);
  doc.body.content=[{type:'image',attrs:{src:'https://example.org/example.png'}}];
  assert.throws(()=>validateDocument(doc),/Images/);
  doc.body={type:'paragraph'};
  assert.throws(()=>validateDocument(doc),/document content/);
});

test('introductory figures and equations share numbering and links with the rest of the document',()=>{
  const doc=newDocument('Physics');
  const image=()=>({type:'image',attrs:{src:'/assets-local/'+'a'.repeat(64)+'.png',caption:'Lab'}});
  doc.body={type:'doc',content:[image(),{type:'equation',attrs:{latex:'a=b',numbered:false}},{type:'equation',attrs:{latex:'x=y',numbered:true}}]};
  doc.sections[0].body.content=[image(),{type:'equation',attrs:{latex:'A=bh'}}];
  validateDocument(doc);
  const targets=referenceTargets(doc).filter(t=>t.kind==='Equation');
  assert.deepEqual(targets.map(t=>t.number),[null,1,2]);
  assert.equal(targets[1].sectionId,'');
  assert.equal(documentPreview(doc,targets[1]).latex,'x=y');
  assert.equal(referenceOutline(doc)[2].targetId,targets[1].targetId);
  assert.equal(figureOffsets(doc.sections,doc.body)[doc.sections[0].id],1);
  doc.body.content[1].attrs.numbered='yes';
  assert.throws(()=>validateDocument(doc),/numbering/);
});

test('native Org autosave can finish an inline equation after saving an unfinished expression',()=>{
  const original='#+TITLE: Journal\n\n* January\nWrite up the first test results.\n$E = mc^2\n** Untitled section\n';
  const doc=parseNativeOrg(original).document, changed=structuredClone(doc);
  const paragraph=changed.sections[0].body.content[1];
  paragraph.content=[{type:'inlineEquation',attrs:{latex:'E = mc^2',referenceId:'energy'}}];
  const first=patchNativeOrg(original,doc,changed);
  assert.equal(first,original.replace('$E = mc^2','\\(E = mc^2\\)'));
  const next=structuredClone(changed);
  next.sections[0].body.content[1].content.push({type:'text',text:' for mass m'});
  assert.equal(patchNativeOrg(first,changed,next),first.replace('\\)','\\) for mass m'));
});

test('native inline equations keep original delimiters and targets during adjacent edits',()=>{
  const source='Energy $E=mc^2$ and <<borg-ref-test>>\\(x=y\\).\r\n* More\r\n';
  const doc=parseNativeOrg(source).document,next=structuredClone(doc);
  next.body.content[0].content[1].attrs.latex='E = mc^2';
  next.body.content[0].content[3].attrs.latex='y=z';
  const saved=patchNativeOrg(source,doc,next);
  assert.equal(saved,source.replace('E=mc^2','E = mc^2').replace('x=y','y=z'));
  const previous=structuredClone(next);
  next.body.content[0].content.unshift({type:'text',text:'See ',marks:[{type:'bold'}]});
  assert.equal(patchNativeOrg(saved,previous,next),'*See* '+saved);
});

test('autosaving an incomplete inline command keeps its closing delimiter intact',()=>{
  const original='* Heading\nInline \\(x\\)';
  const doc=parseNativeOrg(original).document, editing=structuredClone(doc);
  editing.sections[0].body.content[0].content[1].attrs.latex='\\';
  const saved=patchNativeOrg(original,doc,editing);
  assert.equal(parseNativeOrg(saved).document.sections[0].body.content[0].content[1].type,'inlineEquation');
  const final=structuredClone(editing);
  final.sections[0].body.content[0].content[1].attrs.latex='\\alpha';
  assert.equal(patchNativeOrg(saved,editing,final),'* Heading\nInline \\(\\alpha\\)');
});
