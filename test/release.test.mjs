import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {compareVersions,releaseNotes,verifyAssets,releaseAssets} from '../scripts/release.mjs';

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
