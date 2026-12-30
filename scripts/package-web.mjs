import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {completeBrowserFiles} from './web-files.mjs';
import {zipSync} from 'fflate';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dist=path.join(root,'dist-web'),files=Object.create(null);
async function addTree(dir,prefix='') {
  for(const item of await fs.readdir(dir,{withFileTypes:true})){
    const name=prefix+item.name,file=path.join(dir,item.name);
    if(item.isDirectory())await addTree(file,name+'/');
    else if(item.isFile()){
      if(name.endsWith('.map'))throw new Error('Browser release must not include source maps.');
      files[name]=new Uint8Array(await fs.readFile(file));
    }
  }
}
await addTree(dist);
await completeBrowserFiles(files);
const name='Borg-browser.zip',bytes=zipSync(files,{level:6}),output=path.join(root,'release');
await fs.mkdir(output,{recursive:true});await fs.writeFile(path.join(output,name),bytes);
await fs.writeFile(path.join(output,name+'.sha256'),createHash('sha256').update(bytes).digest('hex')+'  '+name+'\n');
console.log(`${name}: ${Object.keys(files).length} files, ${bytes.length} bytes. No site deployed.`);
