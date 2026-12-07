import fs from 'node:fs/promises';
import {openSync, closeSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {validateFolder} from './validate-folder.mjs';

const app = path.dirname(fileURLToPath(import.meta.url));
export const settingsDir = process.env.BORG_SETTINGS_DIR || (process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Borg')
  : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Borg')
  : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'borg'));
const settingsFile = path.join(settingsDir, 'settings.json');
const stateFile = path.join(settingsDir, 'server.json');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function json(file) { try {return JSON.parse(await fs.readFile(file, 'utf8'));} catch(e) {if(e.code === 'ENOENT') return null; throw e;} }
async function writeJSON(file, value) {
  await fs.mkdir(path.dirname(file), {recursive:true});
  const temp = file + '.' + randomUUID() + '.tmp';
  await fs.writeFile(temp, JSON.stringify(value), {mode:0o600});
  await fs.rename(temp, file);
}
export async function settings() {return await json(settingsFile) || {root:path.join(os.homedir(), 'borg')};}
export async function configure(root) {
  root = await validateFolder(root,app);
  await writeJSON(settingsFile, {root});
  return root;
}
async function request(port, route, options) {
  return fetch(`http://127.0.0.1:${port}${route}`, {...options, signal:AbortSignal.timeout(1500)});
}
export async function running() {
  const state = await json(stateFile);
  if(!state || !Number.isInteger(state.port) || state.port < 1 || state.port > 65535) return null;
  try {
    const health = await (await request(state.port, '/api/health')).json();
    if(health.app !== 'borg' || health.pid !== state.pid || health.instance !== state.instance) return null;
    return state;
  } catch {return null;}
}
async function withLock(action) {
  await fs.mkdir(settingsDir, {recursive:true});
  const lock = path.join(settingsDir, 'launch.lock');
  for(let attempt=0; attempt<150; attempt++) {
    let handle;
    try {handle = await fs.open(lock, 'wx');}
    catch(e) {
      if(e.code !== 'EEXIST') throw e;
      // Recover a lock left by a crashed launcher; never steal a live launcher's lock.
      try {
        const owner = await json(lock);
        if(owner?.pid) {try {process.kill(owner.pid, 0);} catch(e) {if(e.code==='ESRCH') await fs.unlink(lock);}}
        else if(Date.now() - (await fs.stat(lock)).mtimeMs > 30000) await fs.unlink(lock);
      } catch(e) {if(e.code!=='ENOENT' && !(e instanceof SyntaxError)) throw e;}
      await pause(200); continue;
    }
    try {await handle.writeFile(JSON.stringify({pid:process.pid})); return await action();}
    finally {await handle.close(); await fs.unlink(lock).catch(()=>{});}
  }
  throw new Error('Another Borg launcher is busy. Try again in a moment.');
}
export async function stop() {
  const state = await running();
  if(!state) return;
  const config = await (await request(state.port, '/api/config')).json();
  const response = await request(state.port, '/api/app/quit', {method:'POST', headers:{'X-Borg-Token':config.token}});
  if(!response.ok) throw new Error('Borg could not stop. Save your edits and try again.');
  // Wait for the owned process to exit, not just its HTTP listener to close.
  // Upgrades must not overwrite the runtime while it is still releasing files.
  for(let i=0;i<100;i++) {
    try {process.kill(state.pid,0);} catch(e) {if(e.code==='ESRCH')return;throw e;}
    await pause(100);
  }
  throw new Error('Borg is still finishing work. Please try again shortly.');
}
export async function launch({browser=true}={}) {
  const state = await withLock(async () => {
    const config = await settings();
    await fs.mkdir(config.root, {recursive:true});
    const root = await fs.realpath(config.root);
    const active = await running();
    if(active) {
      if(active.root !== root) throw new Error('Borg is still using the previous document folder. Save your edits, choose Stop Borg, then reopen it.');
      return active;
    }
    const log = path.join(settingsDir, 'server.log');
    try {if((await fs.stat(log)).size > 2*1024*1024) await fs.rename(log, log+'.previous');} catch(e) {if(e.code !== 'ENOENT') throw e;}
    const fd = openSync(log, 'a');
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve'], {cwd:app, detached:true, windowsHide:true, stdio:['ignore',fd,fd], env:{...process.env, BORG_HOME:root}});
    closeSync(fd);
    let failure; child.on('error', e=>{failure=e;}); child.unref();
    for(let i=0;i<100;i++) {
      if(failure) throw failure;
      const live = await running();
      if(live?.pid === child.pid) return live;
      if(child.exitCode !== null) break;
      await pause(150);
    }
    throw new Error(`Borg could not start. See ${log} for details.`);
  });
  const url = `http://127.0.0.1:${state.port}`;
  if(browser) await openBrowser(url);
  return url;
}
async function openBrowser(url) {
  const [command,args] = process.platform === 'win32' ? ['rundll32.exe',['url.dll,FileProtocolHandler',url]]
    : process.platform === 'darwin' ? ['open',[url]] : ['xdg-open',[url]];
  await new Promise((resolve,reject)=>{
    const child = spawn(command,args,{windowsHide:true,stdio:'ignore'});
    child.on('error', reject); child.on('exit', code=>code===0?resolve():reject(new Error(`Open ${url} in your browser.`)));
  });
}
async function serve() {
  const {createServer} = await import('./server.mjs');
  const instance = randomUUID();
  let quitting = false;
  const server = await createServer({root:process.env.BORG_HOME, instance, onShutdown:()=>setTimeout(quit, 50)});
  async function quit() {
    if(quitting) return; quitting=true;
    await new Promise(resolve=>server.close(resolve));
    await server.codeRunner.close();
    if((await json(stateFile))?.instance === instance) await fs.unlink(stateFile).catch(()=>{});
    process.exit(0);
  }
  process.on('SIGTERM',quit); process.on('SIGINT',quit);
  async function listen(port) {await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});}
  try {await listen(4318);} catch(e) {if(e.code !== 'EADDRINUSE') throw e; await listen(0);}
  await writeJSON(stateFile,{pid:process.pid, port:server.address().port, instance, root:await fs.realpath(process.env.BORG_HOME), app});
  console.log(`Borg started ${new Date().toISOString()} on port ${server.address().port}`);
}
if(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const command = process.argv[2];
    if(command === '--serve') await serve();
    else if(command === '--configure') console.log(await withLock(async()=>{const root=await validateFolder(process.argv[3],app);await stop();return configure(root);}));
    else if(command === '--settings') console.log(JSON.stringify(await settings()));
    else if(command === '--stop') await withLock(stop);
    else if(command === '--launch' || !command) console.log(await launch({browser:!process.argv.includes('--no-browser')}));
    else throw new Error('Unknown launcher option.');
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
