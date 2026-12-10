// CI only: exercise the exact shipped Electron runtime against an isolated
// runner's system clipboard, never a user's clipboard or document library.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {electronExecutable} from '../packaging/desktop-policy.mjs';

if(process.env.CI!=='true')throw new Error('The native clipboard smoke test runs only on disposable CI runners.');
const payload=process.env.BORG_TEST_PAYLOAD;
if(!payload||!path.isAbsolute(payload))throw new Error('Set BORG_TEST_PAYLOAD to the packaged desktop application directory.');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'borg-clipboard-test-'));
try{
  const executable=electronExecutable(path.join(payload,'desktop'));
  if(process.platform==='linux'){
    // Ubuntu runners restrict unprivileged user namespaces. Install the
    // verified Chromium sandbox helper correctly, keeping sandboxing enabled.
    const helper=path.join(payload,'desktop','chrome-sandbox');
    await promisify(execFile)('sudo',['chown','root:root',helper],{timeout:10000});
    await promisify(execFile)('sudo',['chmod','4755',helper],{timeout:10000});
  }
  const args=[fileURLToPath(new URL('../test/fixtures/desktop-clipboard.mjs',import.meta.url)),payload,temp];
  const result=await promisify(execFile)(process.platform==='linux'?'xvfb-run':executable,process.platform==='linux'?['-a',executable,...args]:args,{windowsHide:true,timeout:105000,maxBuffer:1024*1024});
  if(!result.stdout.includes('Native clipboard checks passed.'))throw new Error('The desktop clipboard test did not finish: '+result.stdout+' '+result.stderr);
  console.log('Native clipboard checks passed with the packaged Electron runtime.');
}finally{
  if(path.dirname(path.resolve(temp))!==path.resolve(os.tmpdir()))throw new Error('Unexpected temporary folder.');
  await fs.rm(temp,{recursive:true,force:true});
}

