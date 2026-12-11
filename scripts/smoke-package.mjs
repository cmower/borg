import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const exec=promisify(execFile);
const payload=process.env.BORG_TEST_PAYLOAD;
if(!payload || !path.isAbsolute(payload))throw new Error('Set BORG_TEST_PAYLOAD to the absolute packaged application directory.');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'borg-package-test-'));
const data=path.join(temp,'Notes with spaces – test'), prefs=path.join(temp,'settings');
const node=path.join(payload,'runtime',process.platform==='win32'?'node.exe':'node');
const env={...process.env,BORG_SETTINGS_DIR:prefs};
const command=(...args)=>exec(node,[path.join(payload,'launcher.mjs'),...args],{env,windowsHide:true,timeout:45000});
const marker=JSON.parse(await fs.readFile(path.join(payload,'borg-package.json'),'utf8'));
try {
  if(marker.edition==='desktop'){
    const {electronExecutable}=await import('../packaging/desktop-policy.mjs');
    await fs.access(electronExecutable(path.join(payload,'desktop')));
    for(const name of ['desktop-main.mjs','desktop-preload.cjs','desktop-policy.mjs','desktop-context-menu.mjs','installation-paths.mjs'])await fs.access(path.join(payload,name));
    assert.ok(marker.electron);
  }
  await command('--configure',data);
  assert.equal(JSON.parse((await command('--settings')).stdout).root,await fs.realpath(data));
  const launches=await Promise.all([command('--launch','--no-browser'),command('--launch','--no-browser')]);
  assert.equal(launches[0].stdout,launches[1].stdout,'Concurrent launches must reuse one server');
  const base=launches[0].stdout.trim();
  const config=await (await fetch(base+'/api/config')).json();assert.equal(config.root,await fs.realpath(data));
  const headers={'X-Borg-Token':config.token,'Content-Type':'application/json'};
  const doc=await (await fetch(base+'/api/documents',{method:'POST',headers,body:JSON.stringify({title:'Installer smoke test'})})).json();
  assert.ok(doc.id);assert.equal((await fetch(base+'/')).status,200);
  assert.equal((await fetch(base+'/api/app/quit',{method:'POST'})).status,403,'Shutdown must require a token');
  assert.equal((await fetch(base+'/api/app/quit',{method:'POST',headers:{...headers,Origin:'https://example.com'}})).status,403);
  assert.equal((await fetch(base+'/api/library.zip',{headers})).status,200,'Packaged server must include fflate');
  const before=await fs.readFile(path.join(data,doc.id),'utf8');
  await fs.writeFile(path.join(prefs,'desktop.json'),JSON.stringify({pid:process.pid,app:payload}));
  try{await assert.rejects(command('--stop'),/Close the Borg desktop window/);}finally{await fs.unlink(path.join(prefs,'desktop.json'));}
  await command('--stop');
  const newBase=(await command('--launch','--no-browser')).stdout.trim();
  const docs=await (await fetch(newBase+'/api/documents')).json();assert.ok(docs.documents.some(d=>d.id===doc.id));
  assert.equal(await fs.readFile(path.join(data,doc.id),'utf8'),before);
  await assert.rejects(command('--configure',payload));
  assert.equal(JSON.parse((await command('--settings')).stdout).root,await fs.realpath(data));
  console.log('Packaged app passed: custom folder, concurrent launches, API, archive export, secure shutdown, restart and preserved documents.');
} finally {
  await command('--stop');
  assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
  await fs.rm(temp,{recursive:true,force:true});
}
