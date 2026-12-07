import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { inlineMathMatches, inlineMathAtEnd } from '../lib/inline-math.mjs';
import { newDocument, validateDocument } from '../lib/model.mjs';
import { referenceTargets } from '../lib/references.mjs';
import { Store } from '../lib/store.mjs';
import { exportArchive, importArchive } from '../lib/archive.mjs';
import { searchDocument } from '../lib/search.mjs';

test('inline math recognises separate expressions and preserves exact LaTeX',()=>{
  const text=String.raw`Energy $E = mc^2$, then $\frac{a}{b}$ and $\text{cost: \$5}$`;
  const matches=inlineMathMatches(text);
  assert.deepEqual(matches.map(m=>m.data.latex),['E = mc^2',String.raw`\frac{a}{b}`,String.raw`\text{cost: \$5}`]);
  for(const m of matches)assert.equal(text.slice(m.index,m.index+m.text.length),m.text);
  assert.equal(inlineMathAtEnd('$x$ trailing'),null);
  assert.equal(inlineMathAtEnd(text).data.latex,String.raw`\text{cost: \$5}`);
  assert.equal(inlineMathAtEnd('$2$').data.latex,'2');
  assert.equal(inlineMathAtEnd(String.raw`$\begin{matrix}a & b\\c & d\end{matrix}$`).data.latex,String.raw`\begin{matrix}a & b\\c & d\end{matrix}`);
});

test('inline math leaves currency, escapes, incomplete and display delimiters literal',()=>{
  for(const text of [String.raw`\$x$`, '$ x$', '$x $', '$$', '$$x$$', '$$x$', '$x\ny$', '$5 and $10', '$20.00', '$unfinished', '$'+'x'.repeat(20001)+'$'])assert.deepEqual(inlineMathMatches(text),[],text.slice(0,60));
  assert.equal(inlineMathAtEnd(String.raw`\\$x$`).data.latex,'x');
  assert.equal(inlineMathAtEnd('Price $5 then math $x$').data.latex,'x');
});

test('inline equations survive saving and ZIP migration, remain searchable and keep display numbering',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-inline-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const source=new Store(path.join(root,'source')),target=new Store(path.join(root,'target'));
  await source.init();await target.init();
  const doc=newDocument('Inline maths');
  doc.sections[0].body.content=[{type:'equation',attrs:{latex:'a=b'}},{type:'paragraph',content:[{type:'text',text:'Energy '},{type:'inlineEquation',attrs:{latex:'E=mc^2'}},{type:'text',text:' and mass.'}]},{type:'equation',attrs:{latex:'c=d'}}];
  validateDocument(doc);
  const refs=referenceTargets(doc).filter(r=>r.kind==='Equation');
  assert.deepEqual(refs.map(r=>r.number),[1,null,2]);assert.match(refs[1].label,/Inline equation: E=mc/);
  assert.ok(refs.every(r=>r.targetId));
  await source.save('maths.borg',doc,null);
  assert.deepEqual((await source.read('maths.borg')).document,doc);
  assert.equal(searchDocument('maths.borg',doc,'E=mc')[0].sectionId,doc.sections[0].id);
  const result=await importArchive(target,await exportArchive(source));assert.ok(result.results.every(r=>r.ok));
  assert.deepEqual((await target.read('maths.borg')).document,doc);
  for(const latex of [42,'x'.repeat(20001)]){
    const broken=structuredClone(doc);broken.sections[0].body.content[1].content[1].attrs.latex=latex;assert.throws(()=>validateDocument(broken),/LaTeX/);
  }
});
