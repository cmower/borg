import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Store} from '../lib/store.mjs';
import {newDocument} from '../lib/model.mjs';
import {arrangeDocuments,reorderDocuments,cleanTags,matchesTags,tagColour} from '../lib/workspace.mjs';
import {CodeRunner} from '../lib/code-runner.mjs';
import {createServer} from '../server.mjs';

async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-workspace-test-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}
async function completed(runner,job){await runner.get(job.id).promise;return runner.view(runner.get(job.id));}

test('document order and pins persist across restarts with optimistic conflicts',async t=>{
  const store=await fixture(t);await store.save('a.borg',newDocument('A'),null);await store.save('z.borg',newDocument('Z'),null);
  const before=await store.workspace();const saved=await store.saveWorkspace({order:['z.borg','welcome.borg','a.borg'],pinned:['a.borg']},before.revision);
  const restarted=new Store(store.root);await restarted.init();assert.deepEqual((await restarted.list()).documents.map(d=>d.id),['a.borg','z.borg','welcome.borg']);
  await assert.rejects(()=>store.saveWorkspace({order:[],pinned:[]},before.revision),{status:409});
  await store.saveWorkspace({...saved,pinned:[]},saved.revision);assert.equal((await store.list()).documents[0].id,'z.borg');
  await assert.rejects(()=>store.saveWorkspace({order:['../bad.borg'],pinned:[]},saved.revision),{status:400});
});

test('reordering preserves hidden documents, with stable pin groups and tag matching',()=>{
  const docs=['a','b','c','d'].map(id=>({id,title:id}));
  assert.deepEqual(reorderDocuments(docs,'a','c',true),['b','c','a','d']);
  assert.deepEqual(arrangeDocuments(docs,{pinned:['c'],order:['d','b','a']}).map(d=>d.id),['c','d','b','a']);
  assert.deepEqual(cleanTags(['work','','work',' home ']),['work','home']);
  assert.equal(matchesTags({tags:['home']},['work','home']),true);assert.equal(matchesTags({tags:['home']},['work']),false);
  assert.equal(tagColour('work'),tagColour('work'));
});

test('permanent deletion requires confirmation and removes only that deleted document and history',async t=>{
  const store=await fixture(t);let a=await store.read('welcome.borg');a.document.title='Changed';await store.save(a.id,a.document,a.revision);a=await store.read(a.id);
  await store.save('keep.borg',newDocument('Keep'),null);const image=await store.image(Buffer.from([137,80,78,71,13,10,26,10]),'image/png');
  const entry=await store.trash(a.id,a.revision);await assert.rejects(()=>store.purge(entry.trashId,false),{status:400});assert.equal((await store.listTrash()).entries.length,1);
  await store.purge(entry.trashId,true);assert.equal((await store.listTrash()).entries.length,0);assert.equal((await fs.readdir(path.join(store.root,'.history'))).length,0);
  assert.equal((await store.read('keep.borg')).document.title,'Keep');await fs.access(path.join(store.root,'assets',image.src.split('/').at(-1)));
  await assert.rejects(()=>store.restore(entry.trashId));await assert.rejects(()=>store.purge('../outside',true),{status:400});
});

test('code runner executes JavaScript and captures stdout, errors, and nonzero exit',async t=>{
  const runner=new CodeRunner();t.after(()=>runner.close());
  const caps=await runner.capabilities();assert.equal(caps.javascript.available,true);
  let done=await completed(runner,await runner.start({language:'js',action:'run',code:'console.log("Borg output"); console.error("stderr");'}));
  assert.equal(done.status,'succeeded');assert.match(done.output,/Borg output/);assert.match(done.output,/stderr/);
  done=await completed(runner,await runner.start({language:'javascript',action:'run',code:'throw new Error("expected failure")'}));assert.equal(done.status,'failed');assert.match(done.output,/expected failure/);
  await assert.rejects(()=>runner.start({language:'bash',action:'run',code:'anything'}),{status:400});await assert.rejects(()=>runner.start({language:'javascript',action:'build',code:'anything'}),{status:400});
});

test('code runner times out, caps output, rejects concurrent jobs, and stops explicitly',async t=>{
  const runner=new CodeRunner({runTimeout:300,outputLimit:4096});t.after(()=>runner.close());
  let job=await runner.start({language:'javascript',action:'run',code:'while(true){}'});
  await assert.rejects(()=>runner.start({language:'javascript',action:'run',code:'1'}),{status:409});
  let done=await completed(runner,job);assert.equal(done.status,'stopped');assert.match(done.message,/seconds/);
  job=await runner.start({language:'javascript',action:'run',code:'process.stdout.write("x".repeat(100000));setInterval(()=>{},1000)'});done=await completed(runner,job);assert.equal(done.status,'stopped');assert.ok(Buffer.byteLength(done.output)<=4096);
  job=await runner.start({language:'javascript',action:'run',code:'setInterval(()=>{},1000)'});runner.stop(job.id);done=await completed(runner,job);assert.equal(done.status,'stopped');
});

test('Python runs when installed and reports a useful dependency message otherwise',async t=>{
  const runner=new CodeRunner();t.after(()=>runner.close());const caps=await runner.capabilities();
  if(caps.python.available){const done=await completed(runner,await runner.start({language:'python',action:'run',code:'print(sum(range(5)))'}));assert.equal(done.status,'succeeded');assert.match(done.output,/10/);}
  else {assert.match(caps.python.message,/Python/);await assert.rejects(()=>runner.start({language:'python',action:'run',code:'print(1)'}),{status:400});}
});

test('compiled jobs require matching successful builds, never run after compile failure',async t=>{
  const runner=new CodeRunner();t.after(()=>runner.close());
  runner.capabilities=async()=>{runner.commands={cpp:'test-compiler'};return {cpp:{available:true}};};
  const calls=[];runner.process=async(job,command,args)=>{calls.push({command,args});return 0;};
  const code='int main(){return 0;}';await assert.rejects(()=>runner.start({language:'cpp',action:'run',code}),{status:404});
  const built=await completed(runner,await runner.start({language:'cpp',action:'build',code}));assert.equal(built.buildId,built.id);assert.equal(calls.length,1);assert.ok(calls[0].args.includes('-std=c++17'));
  await assert.rejects(()=>runner.start({language:'cpp',action:'run',code:code+' ',buildId:built.id}),{status:409});
  await completed(runner,await runner.start({language:'cpp',action:'run',code,buildId:built.id}));assert.equal(calls.length,2);
  runner.get(built.id).created=Date.now()-31*60*1000;await assert.rejects(()=>runner.start({language:'cpp',action:'run',code,buildId:built.id}),{status:409});
  runner.process=async()=>1;const failed=await completed(runner,await runner.start({language:'cpp',action:'build-run',code}));assert.equal(failed.status,'failed');assert.equal(failed.phase,'build');assert.equal(failed.buildId,null);
});

test('code, workspace and purge HTTP endpoints enforce authentication and confirmation',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-code-api-')),server=await createServer({root});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{await server.codeRunner.close();server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port,config=await(await fetch(base+'/api/config')).json(),headers={'X-Borg-Token':config.token,'Content-Type':'application/json'};
  assert.equal((await fetch(base+'/api/code/capabilities')).status,403);
  assert.equal((await fetch(base+'/api/code/jobs',{method:'POST',body:'{}'})).status,403);
  assert.equal((await fetch(base+'/api/code/jobs',{method:'POST',headers:{...headers,Origin:'https://example.com'},body:'{}'})).status,403);
  const job=await(await fetch(base+'/api/code/jobs',{method:'POST',headers,body:JSON.stringify({language:'javascript',action:'run',code:'console.log(42)'})})).json();await server.codeRunner.get(job.id).promise;
  assert.match((await(await fetch(base+'/api/code/jobs/'+job.id,{headers})).json()).output,/42/);
  assert.equal((await fetch(base+'/api/workspace',{method:'PUT',headers,body:JSON.stringify({workspace:{order:['welcome.borg'],pinned:['welcome.borg']},revision:null})})).status,200);
  const doc=await(await fetch(base+'/api/document/welcome.borg')).json(),entry=await(await fetch(base+'/api/document/welcome.borg',{method:'DELETE',headers,body:JSON.stringify({revision:doc.revision})})).json();
  assert.equal((await fetch(base+'/api/trash/'+entry.trashId,{method:'DELETE',headers,body:'{}'})).status,400);
  assert.equal((await fetch(base+'/api/trash/'+entry.trashId,{method:'DELETE',headers,body:'{"confirm":true}'})).status,200);
});
