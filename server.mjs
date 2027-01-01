import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { Store } from './lib/store.mjs';
import { localConnections } from './lib/local-connections.mjs';
import { libraryAPI } from './lib/library-api.mjs';
import { captureTask } from './lib/quick-task.mjs';
import { moveSection, undoSectionMove } from './lib/move-section.mjs';
import { newDocument } from './lib/model.mjs';
import { CodeRunner } from './lib/code-runner.mjs';
import { exportArchive, importArchive, archiveLimits } from './lib/archive.mjs';
import { searchStore } from './lib/search.mjs';
import packageInfo from './package.json' with {type:'json'};

const base = path.dirname(fileURLToPath(import.meta.url));
// In packaged editions the launcher and its helpers live beside server.mjs.
const {preferencesDirectory}=await import(existsSync(path.join(base,'installation-paths.mjs'))?'./installation-paths.mjs':'./packaging/installation-paths.mjs');
const desktop=process.env.BORG_DESKTOP==='1'||existsSync(path.join(base,'desktop-main.mjs'));
export async function createServer({ root = process.env.BORG_HOME || path.join(os.homedir(), 'borg'), settingsDir=preferencesDirectory(desktop), instance, onShutdown } = {}) {
  const store = new Store(root);
  const rootsAPI=await localConnections(store,settingsDir);
  const token = randomBytes(32).toString('hex');
  const runner = new CodeRunner({store});
  const server = http.createServer(async (req, res) => {
    const send = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    res.setHeader('X-Content-Type-Options','nosniff'); res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try {
      const host = req.headers.host;
      if (host !== `127.0.0.1:${server.address().port}` && host !== `localhost:${server.address().port}`) return send(403, { error: 'Local requests only.' });
      if (req.headers.origin && req.headers.origin !== `http://${host}`) return send(403, { error: 'Origin rejected.' });
      if (req.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Cross-site requests rejected.' });
      const url = new URL(req.url, `http://${host}`); const route = url.pathname;
      const readBody = async (limit = 12 * 1024 * 1024) => {
        let size = 0; const chunks = [];
        for await (const chunk of req) { size += chunk.length; if (size > limit) throw Object.assign(new Error(`File is too large (${Math.round(limit / 1024 / 1024)} MB maximum).`), { status: 413 }); chunks.push(chunk); }
        return Buffer.concat(chunks);
      };
      if (req.method !== 'GET' && req.headers['x-borg-token'] !== token) return send(403, { error: 'Reload Borg to reconnect securely.' });
      if (route === '/api/health' && req.method === 'GET') return send(200, { app: 'borg', pid: process.pid, ...(instance ? {instance} : {}) });
      if (route === '/api/app/quit' && req.method === 'POST' && onShutdown) { send(200, {stopping:true}); onShutdown(); return; }
      if (route === '/api/config' && req.method === 'GET') return send(200, { root: store.root, libraryId:store.libraryId, token, version: packageInfo.version });
      if (route === '/api/roots' && ['GET','POST'].includes(req.method)) {
        const body=req.method==='POST'?JSON.parse((await readBody()).toString()):undefined;
        return send(200,await rootsAPI(req.method,body));
      }
      if (route === '/api/documents' && req.method === 'GET') return send(200, await store.serial(()=>store.list()));
      if (route === '/api/search' && req.method === 'GET') return send(200, await store.serial(()=>searchStore(store, (url.searchParams.get('q') || '').slice(0, 200))));
      if ((route === '/api/library.zip' || route === '/api/library.org.zip') && req.method === 'GET') {
        if (req.headers['x-borg-token'] !== token) return send(403, { error: 'Reload Borg to reconnect securely.' });
        const org = route === '/api/library.org.zip';
        const bytes = await store.serial(() => exportArchive(store, {org}));
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': org ? 'attachment; filename="borg-org.zip"' : 'attachment; filename="borg-library.zip"', 'Cache-Control': 'no-store' }); return res.end(bytes);
      }
      if (route === '/api/import/zip' && req.method === 'POST') return send(200, await importArchive(store, await readBody(archiveLimits.upload)));
      if (route === '/api/workspace' && req.method === 'PUT') {const body=JSON.parse((await readBody()).toString());return send(200,await store.saveWorkspace(body.workspace,body.revision));}
      if (route.startsWith('/api/code/')) {
        if(req.headers['x-borg-token']!==token)return send(403,{error:'Reload Borg to reconnect securely.'});
        if(route==='/api/code/capabilities'&&req.method==='GET')return send(200,await runner.capabilities());
        if(route==='/api/code/refresh'&&req.method==='POST')return send(200,await runner.capabilities(true));
        if(route==='/api/code/python'&&req.method==='POST'){const body=JSON.parse((await readBody()).toString());return send(200,await runner.addPython(body.path,body.makeDefault===true));}
        if(route==='/api/code/jobs'&&req.method==='POST')return send(202,await runner.start(JSON.parse((await readBody(256*1024)).toString())));
        const match=route.match(/^\/api\/code\/jobs\/([a-f0-9-]{36})$/);
        if(match&&req.method==='GET')return send(200,runner.view(runner.get(match[1])));
        if(match&&req.method==='DELETE')return send(200,runner.stop(match[1]));
      }
      if (route === '/api/documents' && req.method === 'POST') {
        const body = JSON.parse((await readBody()).toString());
        const doc = body.document || newDocument(body.title || 'Untitled');
        const slug = String(doc.title).toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,60).replace(/^-|-$/g,'') || 'document';
        const id = slug + '-' + randomBytes(4).toString('hex') + '.borg';
        return send(201, { ...await store.save(id, doc, null), document: doc });
      }
      if (route === '/api/sections/move' && req.method === 'POST') return send(200, await moveSection(store, JSON.parse((await readBody(16*1024)).toString())));
      if (route === '/api/sections/undo' && req.method === 'POST') return send(200, await undoSectionMove(store, JSON.parse((await readBody(1024)).toString()).token));
      if (route === '/api/tasks/quick' && req.method === 'POST') return send(201, await captureTask(store, JSON.parse((await readBody(128*1024)).toString())));
      if (route === '/api/tasks/batch' && req.method === 'POST') { const body = JSON.parse((await readBody()).toString()); return send(200, await store.batchTasks(body.groups, body.status)); }
      if(route.startsWith('/api/archive/')&&req.method==='POST'){const body=JSON.parse((await readBody()).toString());return send(200,await store.setArchived(decodeURIComponent(route.slice('/api/archive/'.length)),body.archived,body.revision));}
      if(route==='/api/trash/batch'&&req.method==='DELETE'){const body=JSON.parse((await readBody()).toString());return send(200,await store.purgeBatch(body.ids,body.confirm));}
      if (route === '/api/trash' && req.method === 'GET') return send(200, await store.listTrash());
      if (route.startsWith('/api/trash/') && req.method === 'POST') {
        return send(200, await store.restore(decodeURIComponent(route.slice('/api/trash/'.length))));
      }
      if (route.startsWith('/api/trash/') && req.method === 'DELETE') {const body=JSON.parse((await readBody()).toString());return send(200,await store.purge(decodeURIComponent(route.slice('/api/trash/'.length)),body.confirm));}
      if ((route.startsWith('/api/history/')&&['GET','POST'].includes(req.method))||
          (['/api/create','/api/move-document'].includes(route)&&req.method==='POST')||
          (route.startsWith('/api/document/')&&req.method==='PUT')) {
        const body=req.method==='GET'?{}:JSON.parse((await readBody()).toString());
        const result=await libraryAPI(store,route,req.method,body);
        if(result!==undefined)return send(route==='/api/create'?201:200,result);
      }
      if (route.startsWith('/api/document/')) {
        const id = decodeURIComponent(route.slice('/api/document/'.length));
        if (req.method === 'GET') return send(200, await store.serial(()=>store.read(id)));
        if (req.method === 'DELETE') { const body = JSON.parse((await readBody()).toString()); return send(200, await store.trash(id, body.revision)); }
      }
      if (route === '/api/images' && req.method === 'POST') return send(201, await store.documentImage(await readBody(), req.headers['content-type'],url.searchParams.get('document')));
      if (route.startsWith('/api/')) return send(404, { error: 'Not found.' });
      if (req.method !== 'GET') return send(405, { error: 'Method not allowed.' });
      let target;
      if (route.startsWith('/assets-local/')) {
        const name = route.slice(14);
        if (!/^[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(name)) return send(404, { error: 'Image not found.' });
        target = await store.assetPath(name);
      } else {
        const dist = path.join(base,'dist'); target = path.resolve(dist, '.' + decodeURIComponent(route === '/' ? '/index.html' : route));
        if (!target.startsWith(dist + path.sep)) return send(403, { error: 'Invalid path.' });
      }
      const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp', '.ico':'image/x-icon', '.woff2':'font/woff2' };
      const body = await fs.readFile(target); res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(body);
    } catch (e) { send(e.status || (e.code === 'ENOENT' ? 404 : e instanceof SyntaxError ? 400 : 500), { error: e.status || e instanceof SyntaxError ? e.message : e.code === 'ENOENT' ? 'File not found.' : 'Borg could not complete this operation. Check that the folder is writable.' }); }
  });
  server.requestTimeout = 30000; server.codeRunner=runner;server.on('close',()=>runner.close().catch(()=>{}));return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await createServer(); const port = Number(process.env.PORT || 4318);
  server.on('error', e => { console.error(`Borg could not start: ${e.message}`); process.exit(1); });
  server.listen(port, '127.0.0.1', () => console.log(`Borg is available at http://127.0.0.1:${port}`));
}
