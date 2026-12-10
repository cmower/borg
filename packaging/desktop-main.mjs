import {app,BrowserWindow,Menu,dialog,ipcMain,shell,clipboard,ClipboardItem} from 'electron';
import fs from 'node:fs/promises';
import {readFileSync,unlinkSync,mkdirSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {desktopURL,externalURL,writeClipboardRequest,readClipboardImageRequest} from './desktop-policy.mjs';
import {preferencesDirectory} from './installation-paths.mjs';

const here=path.dirname(fileURLToPath(import.meta.url)),root=process.env.BORG_APP_ROOT||here;
const settingsDir=preferencesDirectory(true);
const record=path.join(settingsDir,'desktop.json');
app.setName('Borg Desktop');if(process.platform==='win32')app.setAppUserModelId('com.cmower.borg.desktop');
mkdirSync(path.join(settingsDir,'desktop'),{recursive:true});
app.setPath('userData',path.join(settingsDir,'desktop'));
let window,approvedClose=false,closeRequest=null,closeTimer;
const cleanup=()=>{try{if(JSON.parse(readFileSync(record,'utf8')).pid===process.pid)unlinkSync(record);}catch{}};
app.on('will-quit',cleanup);
if(!app.requestSingleInstanceLock()){app.quit();}
else{
  app.on('second-instance',()=>{if(window&&!window.isDestroyed()){if(window.isMinimized())window.restore();window.show();window.focus();}});
  app.on('window-all-closed',()=>app.quit());
  app.whenReady().then(async()=>{
    const node=process.env.BORG_NODE||path.join(root,'runtime',process.platform==='win32'?'node.exe':'node');
    const launcher=process.env.BORG_APP_ROOT?path.join(root,'packaging','launcher.mjs'):path.join(root,'launcher.mjs');
    const {stdout}=await promisify(execFile)(node,[launcher,'--launch','--no-browser'],{windowsHide:true,timeout:30000,env:{...process.env,BORG_APP_ROOT:root,BORG_DESKTOP:'1'}});
    const url=desktopURL(stdout.trim());
    if(!url)throw new Error('The local Borg server did not return a valid address.');
    await fs.mkdir(settingsDir,{recursive:true});await fs.writeFile(record,JSON.stringify({pid:process.pid,app:root}),{mode:0o600});
    const icon=existsSync(path.join(root,'borg.png'))?path.join(root,'borg.png'):path.join(root,'public','borg.ico');
    window=new BrowserWindow({title:'Borg Desktop',width:1280,height:900,minWidth:700,minHeight:500,show:false,backgroundColor:'#ffffff',icon,
      webPreferences:{preload:path.join(here,'desktop-preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,webviewTag:false}});
    const wc=window.webContents;
    ipcMain.handle('borg:write-clipboard',(event,value)=>writeClipboardRequest(event,value,wc,content=>clipboard.write([new ClipboardItem({'text/plain':content.text,'text/html':content.html})])));
    ipcMain.handle('borg:read-clipboard-image',event=>readClipboardImageRequest(event,wc,()=>clipboard.read()));
    window.on('closed',()=>{clearTimeout(closeTimer);window=null;});
    window.once('ready-to-show',()=>{window.show();window.focus();});
    wc.on('page-title-updated',event=>event.preventDefault());
    const external=href=>{const safe=externalURL(href);if(safe)shell.openExternal(safe).catch(()=>{});};
    wc.setWindowOpenHandler(({url:href})=>{external(href);return {action:'deny'};});
    wc.on('will-navigate',(event,href)=>{if(new URL(href).origin!==new URL(url).origin){event.preventDefault();external(href);}});
    wc.on('will-redirect',(event,href)=>{if(new URL(href).origin!==new URL(url).origin)event.preventDefault();});
    wc.on('will-attach-webview',event=>event.preventDefault());
    wc.session.setPermissionRequestHandler((_wc,permission,callback)=>callback(permission==='clipboard-sanitized-write'));
    wc.session.setPermissionCheckHandler((_wc,permission)=>permission==='clipboard-sanitized-write');
    Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([{label:'Borg',submenu:[{role:'about'},{type:'separator'},{label:'Open in browser',click:()=>shell.openExternal(url)},{type:'separator'},{role:'quit'}]},{role:'editMenu'},{role:'windowMenu'}]):null);
    window.on('close',event=>{
      if(approvedClose)return;event.preventDefault();if(closeRequest)return;
      closeRequest=randomUUID();wc.send('borg:save-before-close',closeRequest);
      closeTimer=setTimeout(()=>{closeRequest=null;dialog.showMessageBox(window,{type:'warning',message:'Borg is taking longer than expected to save.',detail:'The window has stayed open so you can check your notes and try again.',buttons:['Keep editing']});},15000);
    });
    ipcMain.on('borg:close-ready',(event,result)=>{
      if(event.sender!==wc||event.senderFrame!==wc.mainFrame||!closeRequest||result?.id!==closeRequest)return;
      clearTimeout(closeTimer);closeRequest=null;
      if(result.ok){approvedClose=true;window.close();}
      else dialog.showMessageBox(window,{type:'error',message:'Borg could not save your edits.',detail:String(result.error||'Check the save status and try again.').slice(0,1000),buttons:['Keep editing']});
    });
    await window.loadURL(url);window.setTitle('Borg Desktop');window.show();
    if(process.platform==='darwin'&&icon.endsWith('.png'))app.dock?.setIcon(icon);
  }).catch(error=>{cleanup();dialog.showErrorBox('Borg could not start',error.message);app.exit(1);});
}
