import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {compareVersions,releaseNotes,verifyAssets,verifyUploadedAssets,releaseAssets,stagingTag,verifyStaging,targetAssets,oldInstallerAssets,cleanupInstallers} from '../scripts/release.mjs';

test('release notes include unreleased versions and the correct platform downloads',()=>{
  const log='# Changelog\n\n## 0.3.0\n\n- Quick capture.\n\n## 0.2.0\n\n- Repeating tasks.\n\n## 0.1.0\n\n- Initial release.\n';
  const notes=releaseNotes(log,'0.3.0','0.1.0');
  assert.match(notes,/Quick capture/);assert.match(notes,/Repeating tasks/);assert.doesNotMatch(notes,/Initial release/);
  for(const name of releaseAssets)assert.ok(notes.includes(name));
  assert.throws(()=>releaseNotes(log,'0.4.0'));
  assert.ok(compareVersions('0.10.0','0.9.9')>0);assert.ok(compareVersions('1.0.0','0.99.0')>0);assert.throws(()=>compareVersions('v1','1.0.0'));
});
test('release publication requires both installer editions, the browser archive and matching checksums',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'borg-release-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await assert.rejects(()=>verifyAssets(dir));
  for(const name of releaseAssets){await fs.writeFile(path.join(dir,name),name);await fs.writeFile(path.join(dir,name+'.sha256'),createHash('sha256').update(name).digest('hex')+'  '+name+'\n');}
  assert.equal((await verifyAssets(dir)).length,releaseAssets.length*2);
  await fs.writeFile(path.join(dir,releaseAssets[0]),'changed');await assert.rejects(()=>verifyAssets(dir),/Checksum mismatch/);
});

test('server digests must match every staged checksum by name before publication',()=>{
  const sha=value=>createHash('sha256').update(value).digest('hex');
  const file=(name,contents)=>({name,size:contents.length,state:'uploaded',digest:'sha256:'+sha(contents)});
  const assets=releaseAssets.flatMap(name=>[file(name,name),file(name+'.sha256',sha(name)+'  '+name+'\n')]);
  verifyUploadedAssets(assets.slice().reverse());
  for(const patch of [{name:'other.zip'},{name:assets[1].name},{size:0},{state:'starter'},{digest:null},{digest:'sha256:'+sha('changed')}]){
    assert.throws(()=>verifyUploadedAssets([{...assets[0],...patch},...assets.slice(1)]));
  }
  assert.throws(()=>verifyUploadedAssets(assets.slice(1)));
  assert.throws(()=>verifyUploadedAssets([...assets,file('extra','extra')]));
});

test('draft uploads stay bound to the exact workflow commit and approved platform files',()=>{
  const sha='a'.repeat(40),draft={tagName:'borg-build-123',isDraft:true,targetCommitish:sha};
  assert.equal(stagingTag('123'),'borg-build-123');verifyStaging(draft,sha,'123');
  assert.throws(()=>stagingTag('../bad'));assert.throws(()=>verifyStaging({...draft,isDraft:false},sha,'123'));
  assert.throws(()=>verifyStaging(draft,'b'.repeat(40),'123'));assert.throws(()=>verifyStaging(draft,sha,'456'));
  assert.deepEqual(targetAssets('browser'),['Borg-browser.zip']);assert.deepEqual(targetAssets('win32-x64'),['Assimilate-win32-x64.exe','Assimilate-desktop-win32-x64.exe']);
  assert.throws(()=>targetAssets('../other'));assert.deepEqual(['win32-x64','darwin-arm64','darwin-x64','linux-arm64','linux-x64','browser'].flatMap(targetAssets).sort(),[...releaseAssets].sort());
});

test('installer retention keeps the newest three releases, draft assets and unrelated files',()=>{
  const releases=['v1.0.0','v2.1.2','v2.2.0','v2.1.1','v2.1.0'].map((tag_name,i)=>({tag_name,draft:false,assets:[{id:i,name:'Borg-browser.zip'},{id:i+20,name:'release-guide.pdf'},{id:i+40,name:'Assimilate.exe'}]}));
  releases.push({tag_name:'v3.0.0',draft:true,assets:[{id:100,name:'Borg-browser.zip'}]});
  const old=oldInstallerAssets(releases);assert.deepEqual(new Set(old.map(a=>a.tag)),new Set(['v1.0.0','v2.1.0']));
  assert.equal(old.length,4);assert.ok(!old.some(a=>a.name==='release-guide.pdf'||a.id===100));
});

test('installer cleanup handles an empty response after deletion and resumes without duplicate requests',()=>{
  const releases=['v3.0.0','v2.2.1','v2.2.0','v2.1.2','v2.1.1'].map((tag_name,i)=>({
    tag_name,assets:[{id:i+1,name:'Borg-browser.zip'},{id:i+11,name:'notes.pdf'}]
  }));
  const deleted=[];
  function api(route,...args){
    if(route==='releases?per_page=100')return JSON.stringify([releases.slice(0,3),releases.slice(3)]);
    assert.deepEqual(args,['--method','DELETE','--silent']);
    deleted.push(route);
    const release=releases.find(r=>route==='releases/assets/'+r.assets[0].id);
    release.assets.shift();
    if(deleted.length===1)throw new Error('unexpected end of JSON input');
  }
  cleanupInstallers(api);
  cleanupInstallers(api);
  assert.deepEqual(deleted,['releases/assets/4','releases/assets/5']);
});

test('installer cleanup stops on a real failure while the asset still exists',()=>{
  const releases=['v3.0.0','v2.2.1','v2.2.0','v2.1.2'].map((tag_name,i)=>({
    tag_name,assets:[{id:i+1,name:'Borg-browser.zip'}]
  }));
  assert.throws(()=>cleanupInstallers(route=>{
    if(route==='releases?per_page=100')return JSON.stringify([releases]);
    throw new Error('permission denied');
  }),/permission denied/);
});
