import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export const electronVersion='45.6.2';
const hashes={
  'win32-x64':'0aa6bf239dec143cff672ff7e86ff8c1d4ff27b6539f604758d0607403905290',
  'darwin-arm64':'6b09fcc666a880fa5431730b71c7cf4c8149b02603c025c2e827bc6f8a54f50d',
  'darwin-x64':'04d851fe0c3f832c18ea36088b490e9a61684b0f3e5af38fa6e01ba664fccc0a',
  'linux-x64':'4beccc1630912fadb849df005f950a19c521d2f4bac5be0627e3c70d665d0203',
  'linux-arm64':'d2435015db705c1a464ed696937704d2c4b70b0c489e170b739f79012fbc9f40'
};
export async function electronRuntime(target,output){
  if(!hashes[target])throw new Error('Unsupported desktop platform: '+target);
  const cache=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../.cache/packaging');await fs.mkdir(cache,{recursive:true});
  const name=`electron-v${electronVersion}-${target}.zip`,file=path.join(cache,name);let bytes=await fs.readFile(file).catch(()=>null);
  if(!bytes||createHash('sha256').update(bytes).digest('hex')!==hashes[target]){
    console.log('Downloading '+name);const response=await fetch(`https://github.com/electron/electron/releases/download/v${electronVersion}/${name}`,{signal:AbortSignal.timeout(600000)});
    if(!response.ok)throw new Error('Desktop runtime download failed: '+response.status);
    bytes=Buffer.from(await response.arrayBuffer());if(createHash('sha256').update(bytes).digest('hex')!==hashes[target])throw new Error('Desktop runtime checksum mismatch.');await fs.writeFile(file,bytes);
  }
  await fs.mkdir(output,{recursive:true});
  if(process.platform==='win32')execFileSync('tar',['-xf',file,'-C',output],{stdio:'inherit'});
  else if(process.platform==='darwin')execFileSync('ditto',['-x','-k',file,output],{stdio:'inherit'});
  else execFileSync('unzip',['-q','-o',file,'-d',output],{stdio:'inherit'});
  return output;
}
