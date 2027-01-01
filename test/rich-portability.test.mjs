import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { Store } from '../lib/store.mjs';
import { newDocument, section, validateDocument } from '../lib/model.mjs';
import { ensureReferences, referenceTargets } from '../lib/references.mjs';
import { linkedTarget, linkedDocument, documentHref } from '../lib/links.mjs';
import { searchDocument } from '../lib/search.mjs';
import { exportArchive, importArchive, unpackArchive } from '../lib/archive.mjs';
import { createServer } from '../server.mjs';
import { importOrg } from '../lib/org.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
const para=text=>({type:'paragraph',content:[{type:'text',text}]});
const table=()=>({type:'table',attrs:{caption:'Measurements'},content:[{type:'tableRow',content:[{type:'tableHeader',content:[para('Name')]},{type:'tableHeader',content:[para('Result')]}]},{type:'tableRow',content:[{type:'tableCell',content:[para('Experiment')]},{type:'tableCell',content:[para('42')]}]}]});
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-rich-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}
function richDocument(src='/assets-local/'+'a'.repeat(64)+'.png') {
  const doc=newDocument('Research log');doc.sections[0].title='Results';doc.sections[0].collapsed=true;
  doc.sections[0].body.content=[{type:'paragraph',content:[{type:'text',text:'Blue highlighted evidence',marks:[{type:'textStyle',attrs:{color:'#287fc1'}},{type:'highlight',attrs:{color:'#fff2a8'}}]}]},table(),{type:'equation',attrs:{latex:'E = mc^2',caption:'Energy'}},{type:'image',attrs:{src,caption:'Spectrum',width:480,align:'center'}}];
  return validateDocument(doc);
}
test('colours, tables, equations and references persist; malformed rich nodes are rejected',async t=>{
  const store=await fixture(t),src=(await store.image(png,'image/png')).src,doc=richDocument(src);
  await store.save('research.borg',doc,null);assert.deepEqual((await store.read('research.borg')).document,doc);
  for(const mutate of [d=>d.sections[0].body.content[0].content[0].marks[0].attrs.color='url(javascript:bad)',d=>d.sections[0].body.content[1].content[0].content[0].attrs={colspan:0},d=>d.sections[0].body.content[2].attrs.latex=42,d=>d.sections[0].body.content[3].attrs.referenceId='bad"<id']){const broken=structuredClone(doc);mutate(broken);assert.throws(()=>validateDocument(broken));}
});
test('targets include folded subsections and retain IDs while numbering follows document order',()=>{
  const doc=richDocument(),original=structuredClone(doc);
  assert.deepEqual(ensureReferences(structuredClone(doc)),original);
  const before=referenceTargets(doc);assert.deepEqual(before.map(t=>t.kind),['Section','Table','Equation','Figure']);
  const anchor=before.find(t=>t.kind==='Table').targetId;
  doc.sections.unshift(section('Earlier',{collapsed:true,body:{type:'doc',content:[table()]}}));validateDocument(doc);
  assert.equal(referenceTargets(doc).find(t=>t.targetId===anchor).number,2);
  const href=documentHref('folder/my & notes.borg',doc.sections[1].id,anchor);
  assert.deepEqual(linkedTarget(href),{id:'folder/my & notes.borg',sectionId:doc.sections[1].id,targetId:anchor});
  assert.equal(linkedDocument('/#document=old%20notes.borg'),'old notes.borg');assert.equal(linkedTarget('/#document=%QQ'),null);
});
test('search returns literal highlighted-text snippets and exact folded-section targets',()=>{
  const doc=richDocument();doc.sections[0].tags=['physics'];doc.sections[0].children=[section('Nested',{body:{type:'doc',content:[para('A long introduction '.repeat(12)+'needle [x]. A useful ending.')]}})];
  for(const query of ['spectrum','energy','physics','experiment','BLUE HIGHLIGHTED'])assert.equal(searchDocument('a.borg',doc,query)[0].sectionId,doc.sections[0].id);
  const result=searchDocument('a.borg',doc,'needle [x]')[0];assert.equal(result.sectionId,doc.sections[0].children[0].id);assert.ok(result.snippet.startsWith('…'));assert.match(result.snippet,/needle \[x\]/);assert.ok(result.snippet.length<300);
  assert.equal(searchDocument('a.borg',doc,'not here').length,0);
});
test('library ZIP omits images used only in history or Trash without deleting local originals',async t=>{
  const store = await fixture(t);
  const images = [];
  for (const id of ['past','trash','archive']) {
    const {src} = await store.image(Buffer.concat([png, Buffer.from(id)]),'image/png');
    const {revision} = await store.save(id+'.borg',richDocument(src),null);
    if (id==='past') await store.save('past.borg',newDocument('Edited'),revision);
    if (id==='trash') await store.trash('trash.borg',revision);
    if (id==='archive') await store.setArchived('archive.borg',true,revision);
    images.push('assets/'+src.split('/').at(-1));
  }
  const files = unpackArchive(await exportArchive(store));
  assert.deepEqual(Object.keys(files).filter(name=>name.startsWith('assets/')), [images[2]]);
  for (const image of images) await fs.access(path.join(store.root,image));
});
test('portable exports exclude interpreter paths and stale document names',async t=>{
  const store=await fixture(t),doc=newDocument('Calculation');
  doc.sections[0].body.content=[{type:'codeBlock',attrs:{language:'python',pythonInterpreter:'/local/test-bin/python'},content:[{type:'text',text:'print(1)'}]}];
  await store.save('calculation.borg',doc,null);
  await store.saveWorkspace({order:['removed.borg','calculation.borg'],pinned:['removed.borg'],
    folders:[{id:'folder',name:'Notes',parentId:''}],documentFolders:{'removed.borg':'folder'}},null);
  const files=unpackArchive(await exportArchive(store));
  assert.doesNotMatch(Buffer.from(files['.workspace.json']).toString(),/removed/);
  const code=JSON.parse(Buffer.from(files['calculation.borg'])).sections[0].body.content[0];
  assert.deepEqual(code.attrs,{language:'python'});
  assert.equal(code.content[0].text,'print(1)');
  assert.equal((await store.read('calculation.borg')).document.sections[0].body.content[0].attrs.pythonInterpreter,'/local/test-bin/python');
});
test('library ZIP round-trip preserves images, rich bodies, references, pins and order without overwriting',async t=>{
  const source=await fixture(t),target=await fixture(t),src=(await source.image(png,'image/png')).src,doc=richDocument(src);
  await source.save('research.borg',doc,null);const second=newDocument('References');second.sections[0].body.content=[{type:'paragraph',content:[{type:'text',text:'Equation 1',marks:[{type:'link',attrs:{href:documentHref('research.borg',doc.sections[0].id,referenceTargets(doc).find(t=>t.kind==='Equation').targetId)}}]}]}];
  await source.save('links.borg',second,null);await source.saveWorkspace({order:['research.borg','links.borg','welcome.borg'],pinned:['research.borg']},null);
  await target.save('research.borg',newDocument('Already here'),null);
  const zip=await source.serial(()=>exportArchive(source)),contents=unpackArchive(zip);assert.ok(contents['assets/'+src.split('/').at(-1)]);assert.ok(contents['.workspace.json']);assert.ok(!Object.keys(contents).some(n=>n.startsWith('.history/')));
  const {results}=await importArchive(target,zip);assert.ok(results.every(r=>r.ok));
  const imported=results.find(r=>r.name==='research.borg');assert.notEqual(imported.id,'research.borg');assert.equal((await target.read('research.borg')).document.title,'Already here');assert.deepEqual((await target.read(imported.id)).document,doc);
  const importedLink=(await target.read(results.find(r=>r.name==='links.borg').id)).document.sections[0].body.content[0].content[0].marks[0].attrs.href;
  assert.equal(linkedTarget(importedLink).id,imported.id);assert.equal(linkedTarget(importedLink).targetId,referenceTargets(doc).find(t=>t.kind==='Equation').targetId);
  assert.equal((await target.workspace()).pinned[0],imported.id);assert.deepEqual(await fs.readFile(path.join(target.root,'assets',src.split('/').at(-1))),png);
});
test('Borg ZIP restores images and remaps links in documents without headings', async t => {
  const source = await fixture(t), target = await fixture(t);
  const {src} = await source.image(png, 'image/png');
  const intro = newDocument('Index');
  intro.sections = [];
  const text = para('Welcome');
  text.content[0].marks = [{type:'link', attrs:{href:documentHref('welcome.borg')}}];
  intro.body = {type:'doc', content:[{type:'image', attrs:{src}}, text]};
  await source.save('index.borg', intro, null);
  const zip = await exportArchive(source);
  const {results} = await importArchive(target, zip);
  const welcome = results.find(row => row.name === 'welcome.borg');
  assert.notEqual(welcome.id, 'welcome.borg');
  const restored = (await target.read('index.borg')).document;
  assert.deepEqual(restored.sections, []);
  assert.equal(restored.body.content[1].content[0].marks[0].attrs.href, documentHref(welcome.id));
  assert.deepEqual(await fs.readFile(path.join(target.root, 'assets', path.basename(src))), png);
  const missing = unpackArchive(zip);
  delete missing['assets/' + path.basename(src)];
  const broken = await importArchive(await fixture(t), zipSync(missing));
  assert.match(broken.results.find(row => row.name === 'index.borg').warnings.join(' '), /Missing image/);
});
test('Org ZIP round-trips an image before the first heading without adding a section', async t => {
  const source = await fixture(t), target = await fixture(t);
  const {src} = await source.image(png, 'image/png');
  const doc = newDocument('Report');
  doc.body = {type:'doc', content:[{type:'image', attrs:{src, caption:'Cover'}}]};
  await source.save('report.borg', doc, null);
  const {results} = await importArchive(target, await exportArchive(source, {org:true}));
  const report = results.find(row => row.name === 'report.org');
  assert.deepEqual(report.warnings, []);
  const {document} = await target.read(report.id);
  assert.deepEqual(document.sections.map(item => item.title), doc.sections.map(item => item.title));
  const [image] = document.body.content;
  assert.equal(image.type, 'image');
  assert.equal(image.attrs.src, src);
  assert.equal(image.attrs.caption, 'Cover');
  assert.deepEqual(await fs.readFile(path.join(target.root, 'assets', path.basename(src))), png);
});
test('ZIP Org import resolves relative images and converts tables; missing Borg assets are reported',async t=>{
  const store=await fixture(t),zip=zipSync({'notes/work.org':strToU8('#+TITLE: Old work\n* Notes\n[[file:../images/plot.png]]\n| Name | Result |\n|------+--------|\n| A | 42 |'),'images/plot.png':png,'broken.borg':strToU8(JSON.stringify(richDocument()))});
  const {results}=await importArchive(store,zip);assert.equal(results[0].ok,true);assert.equal(results[1].ok,false);assert.match(results[1].warnings.join(' '),/Missing image/);
  const imported=(await store.read(results[0].id)).document;assert.equal(imported.sections[0].body.content[0].type,'image');assert.equal(imported.sections[0].body.content[1].type,'table');assert.equal(imported.sections[0].body.content[1].content[0].content[0].type,'tableHeader');
});
test('ZIP rejects traversal, duplicate case-folded paths, huge declared sizes and corrupt archives before importing',()=>{
  for(const name of ['../escape.org','/absolute.org','C:/drive.org','folder\\escape.org'])assert.throws(()=>unpackArchive(zipSync({[name]:strToU8('* Notes')})),/unsafe path/);
  assert.throws(()=>unpackArchive(zipSync({'a.org':strToU8('* One'),'A.org':strToU8('* Two')})),/duplicate/);
  const zip=Buffer.from(zipSync({'big.org':strToU8('* Notes')}));const offset=zip.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));zip.writeUInt32LE(300*1024*1024,offset+24);assert.throws(()=>unpackArchive(zip),/exceeds the limit/);
  assert.throws(()=>unpackArchive(Buffer.from('not a zip')),/could not be read/);
});
test('Org tables and display equations import as editable rich blocks',()=>{
  const {document}=importOrg('* Data\n#+CAPTION: Sample\n| X | Y |\n|---+---|\n| 1 | 2 |\n\n\\[\n\\frac{a}{b}\n\\]');validateDocument(document);
  assert.equal(document.sections[0].body.content[0].attrs.caption,'Sample');assert.equal(document.sections[0].body.content[1].type,'equation');
});
test('Org ZIP restores named blocks and their links without showing internal labels',async t=>{
  const source=await fixture(t), target=await fixture(t);
  const {src}=await source.image(png,'image/png');
  const doc=richDocument(src), part=doc.sections[0];
  const ids=part.body.content.slice(1).map(n=>n.attrs.referenceId);
  const link=(id)=>({type:'paragraph',content:[{type:'text',text:'See results',
    marks:[{type:'link',attrs:{href:documentHref('results.borg',part.id,id)}}]}]});
  part.body.content.push(link(ids[1]));
  const index=newDocument('Index');
  index.sections[0].body.content=ids.map(link);
  await source.save('results.borg',doc,null);
  await source.save('index.borg',index,null);
  const {results}=await importArchive(target,await exportArchive(source,{org:true}));
  const restored=async name=>{
    const result=results.find(r=>r.name===name);
    assert.deepEqual(result.warnings,[]);
    assert.ok(result.ok);
    return (await target.read(result.id)).document.sections[0];
  };
  const result=await restored('results.org'), contents=result.body.content;
  assert.doesNotMatch(JSON.stringify(contents),/#\+NAME:/);
  assert.deepEqual(contents.slice(1,4).map(n=>n.attrs.referenceId),ids);
  const destinations=(await restored('index.org')).body.content;
  for (const [i,p] of destinations.entries()) {
    assert.equal(p.content[0].marks[0].attrs.href,documentHref('results.borg',result.id,ids[i]));
  }
  assert.equal(contents.at(-1).content[0].marks[0].attrs.href,documentHref('results.borg',result.id,ids[1]));
  for(const label of ['custom-name','borg-ref-unattached']){
    const input=importOrg('* Note\n#+NAME: '+label+'\nAn ordinary paragraph');
    assert.ok(JSON.stringify(input.document).includes('#+NAME: '+label));
    assert.ok(input.warnings.length);
  }
});
test('Org ZIP includes active and archived notes with their images but omits private workspace and trash data',async t=>{
  const store=await fixture(t), {src}=await store.image(png,'image/png');
  const doc=newDocument('Field notes');
  doc.sections[0].body.content.push({type:'image',attrs:{src,caption:'Plot'}});
  await store.save('notes.borg',doc,null);
  const archived=newDocument('Archive'); archived.archived=true;
  await store.save('history.borg',archived,null);
  const removed=await store.save('removed.borg',newDocument('Deleted'),null);
  await store.trash(removed.id,removed.revision);
  const files=unpackArchive(await exportArchive(store,{org:true}));
  const asset=src.replace('/assets-local/','assets/');
  assert.ok(Buffer.from(files['notes.org']).toString().includes('[[file:'+asset+']]'));
  assert.match(Buffer.from(files['history.org']).toString(),/^#\+TITLE: Archive/);
  assert.deepEqual(Buffer.from(files[asset]),png);
  assert.ok(Object.keys(files).every(name=>name===asset||name.endsWith('.org')));
  assert.ok(!files['removed.org']);
  await fs.unlink(path.join(store.root,asset));
  await assert.rejects(exportArchive(store,{org:true}),/image is missing/);
});
test('HTTP search, authenticated ZIP download and ZIP import round-trip',async t=>{
  const store=await fixture(t),server=await createServer({root:store.root});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});
  const base='http://127.0.0.1:'+server.address().port,{token}=await (await fetch(base+'/api/config')).json(),headers={'X-Borg-Token':token};
  const search=await(await fetch(base+'/api/search?q=deadline')).json();assert.ok(search.results.some(r=>r.sectionId));
  assert.equal((await fetch(base+'/api/library.org.zip')).status,403);
  const org=await fetch(base+'/api/library.org.zip',{headers});
  assert.equal(org.headers.get('content-type'),'application/zip');
  assert.ok(unpackArchive(new Uint8Array(await org.arrayBuffer()))['welcome.org']);
  assert.equal((await fetch(base+'/api/library.zip')).status,403);const download=await fetch(base+'/api/library.zip',{headers});assert.equal(download.headers.get('content-type'),'application/zip');const bytes=await download.arrayBuffer();
  const imported=await fetch(base+'/api/import/zip',{method:'POST',headers,body:bytes});assert.equal(imported.status,200);assert.ok((await imported.json()).results.every(r=>r.ok));
  assert.equal((await fetch(base+'/api/import/zip',{method:'POST',body:bytes})).status,403);
});
