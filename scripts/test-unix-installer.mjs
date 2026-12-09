import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
if(process.env.CI!=='true')throw new Error('Run this installation test on a disposable CI host.');
const payload=process.env.BORG_TEST_PAYLOAD,mac=process.platform==='darwin';
const edition=JSON.parse(await fs.readFile(path.join(payload,'borg-package.json'),'utf8')).edition;
const appName=edition==='desktop'?'Borg Desktop':'Borg',slug=edition==='desktop'?'borg-desktop':'borg';
const bundle=mac?path.resolve(payload,'../../..'):path.dirname(payload);
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'borg-installer-test-'));
const root=path.join(temp,'My notes'),prefs=path.join(temp,'settings');
const env={...process.env,BORG_SETTINGS_DIR:prefs};
await fs.mkdir(root);await fs.writeFile(path.join(root,'keep.txt'),'Keep existing documents');
const run=(exe,args)=>execFileSync(exe,args,{env,encoding:'utf8'});
const installer=extra=>run(path.join(payload,'runtime','node'),[path.join(bundle,'install.mjs'),'--yes',...extra]);
console.log(installer(['--data-dir',root,'--desktop']));
const app=mac?path.join(os.homedir(),'Applications',appName+'.app','Contents','Resources'):path.join(os.homedir(),'.local','share',slug);
const runtime=path.join(app,'runtime','node'),launcher=path.join(app,'launcher.mjs');
if(edition==='desktop'){
  // A copied macOS framework must resolve inside the installed app, even after
  // the downloaded installer is removed. Check every runtime symlink.
  const installedRoot=await fs.realpath(app);
  async function checkLinks(dir){
    for(const entry of await fs.readdir(dir,{withFileTypes:true})){
      const file=path.join(dir,entry.name);
      if(entry.isSymbolicLink()){
        const target=await fs.realpath(file);
        assert.ok(target.startsWith(installedRoot+path.sep),'Runtime link escapes installation: '+file);
      }else if(entry.isDirectory())await checkLinks(file);
    }
  }
  await checkLinks(path.join(app,'desktop'));
}
assert.equal(JSON.parse(run(runtime,[launcher,'--settings'])).root,await fs.realpath(root));
const url=run(runtime,[launcher,'--launch','--no-browser']).trim();
assert.equal((await (await fetch(url+'/api/config')).json()).root,await fs.realpath(root));
let desktop=path.join(os.homedir(),'Desktop');
if(!mac)try{desktop=run('xdg-user-dir',['DESKTOP']).trim();}catch{}
const shortcut=path.join(desktop,mac?appName+'.app':slug+'.desktop');
assert.ok(await fs.stat(shortcut));
console.log(installer(['--no-desktop']));
assert.equal(JSON.parse(run(runtime,[launcher,'--settings'])).root,await fs.realpath(root));
assert.equal(await fs.readFile(path.join(root,'keep.txt'),'utf8'),'Keep existing documents');
await assert.rejects(fs.lstat(shortcut),{code:'ENOENT'});
run(runtime,[launcher,'--stop']);
const markerFile=path.join(app,'borg-package.json'),marker=JSON.parse(await fs.readFile(markerFile,'utf8'));
await fs.writeFile(markerFile,JSON.stringify({...marker,version:'99.0.0'}));
try {assert.throws(()=>installer(['--no-desktop']),/newer than this installer/);}
finally {await fs.writeFile(markerFile,JSON.stringify(marker));}
console.log('Unix installer passed: custom folder, desktop shortcut, launch, remembered folder, upgrade and removing the shortcut.');
