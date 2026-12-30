import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export async function completeBrowserFiles(files){
  for (const name of Object.keys(files)) {
    if (!['index.html','borg.svg','borg.ico','notices.txt'].includes(name) &&
        !/^assets\/[\w.-]+\.(js|css|woff2?|ttf)$/.test(name)) {
      throw new Error('Unexpected browser asset '+name);
    }
  }
  const html=new TextDecoder().decode(files['index.html']).replaceAll('&#39;',"'");
  if(!html.includes("connect-src 'none'")||!html.includes('no-referrer'))throw new Error('Missing browser privacy policy.');
  files['.nojekyll']=new Uint8Array();
  files['LICENSE']=new Uint8Array(await fs.readFile(path.join(root,'LICENSE')));
  files['SETUP.md']=new Uint8Array(await fs.readFile(path.join(root,'docs/browser-hosting.md')));
  if (!files['notices.txt']?.length) throw new Error('Missing notices.txt. Run the web build before packaging.');
  return files;
}
