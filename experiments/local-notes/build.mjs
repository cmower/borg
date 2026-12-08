import {build} from 'vite';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs/promises';
const root=fileURLToPath(new URL('.',import.meta.url));
await build({configFile:false,root,base:'/test/',build:{outDir:'dist',emptyOutDir:true,sourcemap:false}});
await fs.writeFile(new URL('./dist/.nojekyll',import.meta.url),'');
await fs.writeFile(new URL('./dist/robots.txt',import.meta.url),'User-agent: *\nDisallow: /\n');
