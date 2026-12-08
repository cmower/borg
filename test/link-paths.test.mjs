import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {BorgLink,hostedHref} from '../src/link-paths.mjs';
import {documentHref} from '../lib/links.mjs';

test('hosted links keep portable document targets and stay within the site subdirectory',()=>{
  const href=documentHref('work/note.borg','section','figure');
  for(const base of ['/','./','/preview/']){
    const schema=getSchema([StarterKit.configure({link:false}),BorgLink.configure({base})]);
    const mark=schema.marks.link.create({href}),dom=schema.marks.link.spec.toDOM(mark,true);
    assert.equal(mark.attrs.href,href);
    assert.equal(dom[1]['data-borg-href'],href);
    assert.equal(dom[1].href,base+href.slice(1));
    const url=new URL(dom[1].href,'https://example.com/preview/');
    assert.equal(url.pathname,base==='/'?'/':'/preview/');
  }
  assert.equal(hostedHref('https://example.com','./'),'https://example.com');
  const schema=getSchema([StarterKit.configure({link:false}),BorgLink]);
  assert.equal(schema.marks.link.spec.toDOM(schema.marks.link.create({href:'javascript:alert(1)'}),true)[1].href,'');
});
