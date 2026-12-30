import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export async function completeBrowserFiles(files){
  for (const name of Object.keys(files)) {
    if (!['index.html','borg.svg','borg.ico'].includes(name) &&
        !/^assets\/[\w.-]+\.(js|css|woff2?|ttf)$/.test(name)) {
      throw new Error('Unexpected browser asset '+name);
    }
  }
  const html=new TextDecoder().decode(files['index.html']).replaceAll('&#39;',"'");
  if(!html.includes("connect-src 'none'")||!html.includes('no-referrer'))throw new Error('Missing browser privacy policy.');
  files['.nojekyll']=new Uint8Array();
  files['LICENSE']=new Uint8Array(await fs.readFile(path.join(root,'LICENSE')));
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
  return files;
}
