import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {CodeRunner} from '../lib/code-runner.mjs';
import {Store} from '../lib/store.mjs';
import {newDocument} from '../lib/model.mjs';
import {createServer} from '../server.mjs';

async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-runtime-test-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const store=new Store(root);await store.init();return store;}
async function completed(runner,job){await runner.get(job.id).promise;return runner.view(runner.get(job.id));}

test('chooses an installed Python environment and persists custom defaults',async t=>{
  const store=await fixture(t),runner=new CodeRunner({store});t.after(()=>runner.close());
  const caps=await runner.capabilities();if(!caps.python.available){t.skip('Python is not installed');return;}
  const selected=caps.python.interpreters.at(-1),result=await completed(runner,await runner.start({language:'python',action:'run',pythonInterpreter:selected.path,code:'import sys,json; print(json.dumps({"prefix":sys.prefix,"version":sys.version.split()[0]}))'}));
  assert.equal(result.status,'succeeded');
  // macOS system shims can report a different sys.executable. Check the chosen environment itself.
  assert.deepEqual(JSON.parse(result.output.trim()),{prefix:selected.prefix,version:selected.version});
  await assert.rejects(()=>runner.start({language:'python',action:'run',pythonInterpreter:'unregistered-python',code:'print(1)'}),{status:400});
  await assert.rejects(()=>runner.addPython('python --some-argument'),{status:400});await assert.rejects(()=>runner.addPython(process.execPath),{status:400});
  const updated=await runner.addPython('"'+selected.path+'"',true);assert.equal(updated.python.defaultInterpreter,selected.path);
  const other=new CodeRunner({store});t.after(()=>other.close());assert.equal((await other.capabilities()).python.defaultInterpreter,selected.path);
  const doc=newDocument('Python');doc.sections[0].body={type:'doc',content:[{type:'codeBlock',attrs:{language:'python',pythonInterpreter:selected.path},content:[{type:'text',text:'print(1)'}]}]};await store.save('python.borg',doc,null);assert.equal((await store.read('python.borg')).document.sections[0].body.content[0].attrs.pythonInterpreter,selected.path);
});

test('real C++ and C toolchains build and run, retain builds, and report compiler errors',async t=>{
  const runner=new CodeRunner();t.after(()=>runner.close());const caps=await runner.capabilities();if(!caps.cpp.available){t.skip('No C++ compiler installed');return;}
  runner.folder=await fs.mkdtemp(path.join(os.tmpdir(),'borg code with spaces-'));
  const code='#include <iostream>\nint main(){std::cout << "Borg C++ " << 6*7 << std::endl;}';
  const built=await completed(runner,await runner.start({language:'cpp',code,action:'build'}));assert.equal(built.status,'succeeded',built.output);assert.ok(built.buildId);
  let result=await completed(runner,await runner.start({language:'cpp',code,action:'run',buildId:built.id}));assert.equal(result.status,'succeeded',result.output);assert.match(result.output,/Borg C\+\+ 42/);
  result=await completed(runner,await runner.start({language:'cpp',code,action:'build-run'}));assert.equal(result.status,'succeeded',result.output);assert.match(result.output,/Borg C\+\+ 42/);
  result=await completed(runner,await runner.start({language:'cpp',code:'int main() { does_not_exist; }',action:'build-run'}));assert.equal(result.status,'failed');assert.equal(result.phase,'build');assert.match(result.output,/error:/);
  if(caps.c.available){result=await completed(runner,await runner.start({language:'c',code:'#include <stdio.h>\nint main(void){puts("Borg C");return 0;}',action:'build-run'}));assert.equal(result.status,'succeeded',result.output);assert.match(result.output,/Borg C/);}
});

test('compiled code can be stopped and times out, including WSL process groups',async t=>{
  const runner=new CodeRunner({runTimeout:700});t.after(()=>runner.close());const caps=await runner.capabilities();if(!caps.cpp.available){t.skip('No C++ compiler installed');return;}
  const code='int main(){for(;;){}}';const built=await completed(runner,await runner.start({language:'cpp',code,action:'build'}));assert.equal(built.status,'succeeded',built.output);
  let job=await runner.start({language:'cpp',code,action:'run',buildId:built.id});let result=await completed(runner,job);assert.equal(result.status,'stopped');assert.match(result.message,/seconds/);
  job=await runner.start({language:'cpp',code,action:'run',buildId:built.id});runner.stop(job.id);result=await completed(runner,job);assert.equal(result.status,'stopped');
});

test('interpreter registration and refresh require the session token',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'borg-runtime-api-')),server=await createServer({root});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(async()=>{await server.codeRunner.close();server.closeAllConnections();await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port,config=await(await fetch(base+'/api/config')).json(),headers={'X-Borg-Token':config.token,'Content-Type':'application/json'};
  assert.equal((await fetch(base+'/api/code/python',{method:'POST',body:'{}'})).status,403);assert.equal((await fetch(base+'/api/code/refresh',{method:'POST'})).status,403);
  assert.equal((await fetch(base+'/api/code/python',{method:'POST',headers,body:JSON.stringify({path:'relative.exe'})})).status,400);
  const response=await fetch(base+'/api/code/refresh',{method:'POST',headers});assert.equal(response.status,200);assert.ok(Array.isArray((await response.json()).python.interpreters));
});
