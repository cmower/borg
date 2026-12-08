import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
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
const html=new TextDecoder().decode(files['index.html']).replaceAll('&#39;',"'");
if(!html.includes("connect-src 'none'")||!html.includes('no-referrer'))throw new Error('Missing browser privacy policy.');
files['.nojekyll']=new Uint8Array();
files['SETUP.md']=new Uint8Array(await fs.readFile(path.join(root,'docs/browser-hosting.md')));
// Include dependency notices with the redistributable website.
const seen=new Set();
async function licenses(dir){
  for(const item of await fs.readdir(dir,{withFileTypes:true})){
    if(item.name.startsWith('.')&&item.name!=='.pnpm')continue;
    if(!item.isDirectory()&&!item.isSymbolicLink())continue;
    const real=await fs.realpath(path.join(dir,item.name)).catch(()=>null);if(!real||seen.has(real))continue;seen.add(real);
    const manifest=await fs.readFile(path.join(real,'package.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(!manifest){await licenses(real);continue;}
    for(const name of await fs.readdir(real))if(/^(licen[cs]e|copying|notice)(\.|$)/i.test(name)&&(await fs.stat(path.join(real,name))).isFile())files['licenses/'+manifest.name.replace(/[^\w.-]/g,'_')+'-'+manifest.version+'-'+name]=new Uint8Array(await fs.readFile(path.join(real,name)));
    if(await fs.stat(path.join(real,'node_modules')).catch(()=>null))await licenses(path.join(real,'node_modules'));
  }
}
await licenses(path.join(root,'node_modules'));
const name='Borg-browser.zip',bytes=zipSync(files,{level:6}),output=path.join(root,'release');
await fs.mkdir(output,{recursive:true});await fs.writeFile(path.join(output,name),bytes);
await fs.writeFile(path.join(output,name+'.sha256'),createHash('sha256').update(bytes).digest('hex')+'  '+name+'\n');
console.log(`${name}: ${Object.keys(files).length} files, ${bytes.length} bytes. No site deployed.`);
