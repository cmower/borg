import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {headers} from './site-policy.mjs';

const root=fileURLToPath(new URL('../dist-site/',import.meta.url));
const types = {html:'text/html; charset=utf-8', css:'text/css',js:'text/javascript',svg:'image/svg+xml',
  txt:'text/plain; charset=utf-8', zip:'application/zip',ttf:'font/ttf',woff:'font/woff',woff2:'font/woff2'};
const routes = new Set(['/','/docs/','/download/','/privacy/','/open/','/demo/']);
const files = new Set(['/borg.svg','/site.css','/site.js','/LICENSE.txt','/notices.txt',
  '/Borg-browser.zip','/open/borg.svg','/demo/borg.svg']);

// A static-only preview. No document store or API server is mounted here.
export function previewSite() {
  return http.createServer(async (req,res) => {
    const stop = code => {res.writeHead(code,headers);res.end();};
    if(!['GET','HEAD'].includes(req.method)) return stop(405);
    if(!['127.0.0.1','localhost'].some(host=>req.headers.host===host+':'+res.socket.localPort)) return stop(403);
    const route=req.url.split('?')[0];
    if (routes.has(route+'/')) {
      res.writeHead(308,{...headers,location:route+'/'});res.end();return;
    }
    let name=route;
    if(routes.has(route)) name+='index.html';
    else if(!files.has(route)&&!/^\/open\/assets\/[\w.-]+\.(js|css|woff2?|ttf)$/.test(route))return stop(404);
    try {
      const file=await fs.realpath(path.join(root,name));
      if(!file.startsWith(path.resolve(root)+path.sep))return stop(404);
      const content=await fs.readFile(file);
      res.writeHead(200,{...headers,'Cache-Control':'no-store','Content-Type':types[path.extname(file).slice(1)],
        'Content-Length':content.length,'X-Robots-Tag':'noindex, nofollow'});
      res.end(req.method==='HEAD'?undefined:content);
    }catch{stop(404);}
  });
}

if(path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await fs.access(path.join(root,'index.html'));
  const port=Number(process.argv[2] || 4178);
  previewSite().listen(port,'127.0.0.1',()=>console.log('Borg site preview at http://127.0.0.1:'+port+'/'));
}
