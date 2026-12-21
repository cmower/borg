import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import {Slice} from '@tiptap/pm/model';
import StarterKit from '@tiptap/starter-kit';
import {TextStyle,Color} from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import {newDocument,validateDocument} from '../lib/model.mjs';
import {cleanPastedColours} from '../src/clipboard.mjs';

const schema=getSchema([StarterKit,TextStyle,Color,Highlight.configure({multicolor:true})]);
const ink=color=>schema.mark('textStyle',{color});
const background=color=>schema.mark('highlight',{color});

test('pasted styles cannot block saving, including inside a partially selected list',()=>{
  const original=schema.node('doc',null,[schema.node('bulletList',null,[
    schema.node('listItem',null,[schema.node('paragraph',null,[
      schema.text('Bold',[ink(''),schema.mark('bold')]),
      schema.text('Marked',[ink('var(--page-ink)'),background('')]),
      schema.text('Blue',[ink('#287fc1'),background('rgb(240, 250, 255)')]),
      schema.text('Plain',[ink('url(untrusted)')]),
    ])]),
  ])]);
  const slice=cleanPastedColours(Slice.maxOpen(original.content));
  assert.equal(slice.openStart,3);assert.equal(slice.openEnd,3);
  const paragraph=slice.content.firstChild.firstChild.firstChild;
  assert.deepEqual(paragraph.child(0).marks,[schema.mark('bold')]);
  assert.deepEqual(paragraph.child(1).marks,[background(null)]);
  assert.deepEqual(paragraph.child(2).marks,[ink('#287fc1'),background('rgb(240, 250, 255)')]);
  assert.deepEqual(paragraph.child(3).marks,[]);
  const doc=newDocument();
  doc.sections[0].body=original.copy(slice.content).toJSON();
  assert.doesNotThrow(()=>validateDocument(doc));
  doc.sections[0].body=original.toJSON();
  assert.throws(()=>validateDocument(doc),/Invalid text colour/);
});

test('a blank colour in an older document means default ink or highlight',()=>{
  const doc=newDocument();
  doc.sections[0].body.content=[schema.node('paragraph',null,[schema.text('Note',[ink(''),background('')])]).toJSON()];
  const marks=validateDocument(doc).sections[0].body.content[0].content[0].marks;
  assert.deepEqual(marks.map(mark=>mark.attrs.color),[null,null]);
});
