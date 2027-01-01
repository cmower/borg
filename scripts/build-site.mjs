import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {zipSync} from 'fflate';
import {completeBrowserFiles} from './web-files.mjs';
import {pages} from '../site/pages.mjs';
import {headers} from './site-policy.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const output = path.join(root,'dist-site');
const bytes = value => typeof value === 'string' ? Buffer.from(value) : value;
const read = file => fs.readFile(path.join(root,file));

// Start from the current build in memory. Never copy the repository, a release
// directory, public/ extras, or an earlier user's download into the website.
export async function buildSite({write=true}={}) {
  const result = await build({
    root, mode:'web', base:'./', publicDir:false, logLevel:'error',
    build:{write:false,sourcemap:false},
  });
  const files = Object.create(null);
  for (const item of result.output) {
    files[item.fileName] = bytes(item.type==='chunk' ? item.code : item.source);
  }
  files['borg.svg'] = await read('public/borg.svg');
  files['borg.ico'] = await read('public/borg.ico');
  // With publicDir disabled Vite leaves the favicon URL rooted at the host.
  // The self-hosted ZIP can be extracted under a subdirectory such as /borg/.
  const html = Buffer.from(files['index.html']).toString().replace('href="/borg.svg"', 'href="./borg.svg"');
  files['index.html'] = bytes(html);
  const site = {...pages(), 'borg.svg':files['borg.svg']};
  // Share the editor's storage checks without loading the editor on the homepage.
  const [landing] = await build({
    root, configFile:false, publicDir:false, logLevel:'error',
    build:{write:false,lib:{entry:path.join(root,'site/site.js'),formats:['iife'],name:'BorgHome'}},
  });
  // A browser may keep a cached stylesheet or script across deployments.
  for (const asset of ['site.css','site.js']) {
    site[asset]=asset==='site.js' ? bytes(landing.output[0].code) : await read('site/'+asset);
    const version=createHash('sha256').update(site[asset]).digest('hex').slice(0,12);
    for (const name of Object.keys(site).filter(name=>name.endsWith('.html'))) {
      site[name]=site[name].replace(`"/${asset}"`,`"/${asset}?v=${version}"`);
    }
  }
  for (const [name,content] of Object.entries(await completeBrowserFiles(files))) {
    if (name.startsWith('assets/')) site['open/'+name]=content;
  }
  site['LICENSE.txt'] = files.LICENSE;
  site['notices.txt'] = files['notices.txt'];
  site['Borg-browser.zip'] = zipSync(files,{level:6});
  for (const page of ['open','demo']) {
    site[page+'/index.html'] = html.replace('<html ',`<html data-borg-page="${page}" `)
      .replaceAll('./assets/','/open/assets/').replace('<title>Borg','<title>'+(page==='demo'?'Borg demo':'Borg'));
    site[page+'/borg.svg'] = files['borg.svg'];
  }
  site['_headers'] = '/*\n'+Object.entries(headers).map(([k,v])=>'  '+k+': '+v).join('\n')+'\n';
  if (write) {
    // This is only the ignored, generated directory next to package.json.
    await fs.rm(output,{recursive:true,force:true});
    for (const [name,content] of Object.entries(site)) {
      const file=path.join(output,name);
      await fs.mkdir(path.dirname(file),{recursive:true});
      await fs.writeFile(file,content);
    }
  }
  return site;
}
if (path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const files=await buildSite();
  console.log('Built '+Object.keys(files).length+' files in dist-site. Run pnpm run preview:site to preview.');
}
