import {app,BrowserWindow,Menu,ipcMain,clipboard,ClipboardItem,nativeImage} from 'electron';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';

if(process.env.CI!=='true')throw new Error('CI only.');
const [payload,temp]=process.argv.slice(2);
app.setPath('userData',path.join(temp,'electron'));
app.on('window-all-closed',()=>{});
let stage='starting Electron',window,command,windowManager;
const nativeEvents=[];
process.on('exit',()=>windowManager?.kill());
const timeout=setTimeout(()=>{console.error('Native clipboard test timed out while '+stage);app.exit(1);},90000);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,message){for(let i=0;i<80;i++){if(await check())return;await pause(100);}throw Error(message);}
// Finish loading this module before waiting for Electron's ready event.
app.whenReady().then(async()=>{
  if(process.platform==='linux'){
    stage='starting the virtual desktop window manager';
    windowManager=spawn('openbox',['--sm-disable'],{stdio:'ignore'});
    let managerError;windowManager.on('error',error=>{managerError=error;});
    await until(async()=>{
      if(managerError)throw managerError;
      try{return /Openbox/i.test((await promisify(execFile)('wmctrl',['-m'])).stdout);}catch{return false;}
    },'The virtual desktop window manager did not start');
  }
  const {readClipboardImageRequest}=await import(pathToFileURL(path.join(payload,'desktop-policy.mjs')));
  const {editingContextMenu}=await import(pathToFileURL(path.join(payload,'desktop-context-menu.mjs')));
  const owner={mainFrame:{}},event={sender:owner,senderFrame:owner.mainFrame};
  const png=nativeImage.createFromBitmap(Buffer.from([100,150,200,255]),{width:1,height:1}).toPNG();
  assert.ok(png.length);
  const screenshot=()=>clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array(png)],{type:'image/png'})})]);
  stage='checking the image bridge';await screenshot();
  const image=await readClipboardImageRequest(event,owner,()=>clipboard.read());
  assert.equal(image?.type,'image/png');assert.equal(nativeImage.createFromBuffer(Buffer.from(image.base64,'base64')).isEmpty(),false);
  assert.equal(await readClipboardImageRequest({...event,senderFrame:{}},owner,()=>{throw Error('Must not read');}),null);

  stage='starting an isolated document library';
  const node=path.join(payload,'runtime',process.platform==='win32'?'node.exe':'node');
  command=(...args)=>promisify(execFile)(node,[path.join(payload,'launcher.mjs'),...args],{env:{...process.env,BORG_SETTINGS_DIR:path.join(temp,'settings')},windowsHide:true,timeout:30000});
  await command('--configure',path.join(temp,'notes'));
  const base=(await command('--launch','--no-browser')).stdout.trim();
  const config=await (await fetch(base+'/api/config')).json();
  const headers={'X-Borg-Token':config.token,'Content-Type':'application/json'};
  const api=async(route,method='GET',body)=>{const response=await fetch(base+route,{method,headers,...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();assert.ok(response.ok,JSON.stringify(result));return result;};
  let wc;const js=code=>wc.executeJavaScript(code,true);
  ipcMain.handle('borg:read-clipboard-image',event=>readClipboardImageRequest(event,wc,()=>clipboard.read()));
  Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([{role:'editMenu'}]):null);
  const key=async(keyCode,modifiers=[process.platform==='darwin'?'meta':'control'])=>{
    // DOM focus/selection and ProseMirror updates precede Chromium's input
    // state. Wait for a painted frame before sending a real shortcut.
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    if(process.platform==='linux'){
      // Exercise X11's native shortcut path on the isolated virtual desktop.
      // Electron's synthetic renderer events can disappear without a DOM event.
      const handle=String(window.getNativeWindowHandle().readUInt32LE(0));
      await promisify(execFile)('xdotool',['windowactivate','--sync',handle]);
      const chord=[...modifiers.map(value=>({control:'ctrl',meta:'super'}[value]||value)),keyCode.toLowerCase()].join('+');
      await promisify(execFile)('xdotool',['key','--clearmodifiers',chord]);await pause(80);return;
    }
    // macOS dispatches Cmd+C/X/V through native Edit-menu roles. Synthetic
    // renderer events do not invoke NSMenu accelerators; exercise those same
    // standard edit commands here, and physical Ctrl shortcuts on Windows/Linux.
    const edit={C:'copy',X:'cut',V:'paste'}[keyCode];
    if(process.platform==='darwin'&&modifiers.includes('meta')&&edit){wc[edit]();await pause(80);return;}
    wc.sendInputEvent({type:'keyDown',keyCode,modifiers});wc.sendInputEvent({type:'keyUp',keyCode,modifiers});await pause(80);};
  const focusEnd=()=>js(`(()=>{const node=document.querySelector('.tiptap');node.focus();const range=document.createRange();range.selectNodeContents(node);range.collapse(false);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);})()`);
  for(const emacs of [false,true]){
    stage='opening the editor with navigation '+(emacs?'enabled':'disabled');
    const {workspace}=await api('/api/documents');await api('/api/workspace','PUT',{workspace:{...workspace,settings:{...workspace.settings,emacs}},revision:workspace.revision});
    const doc=await api('/api/documents','POST',{title:'Clipboard '+emacs});
    // Launch each mode exactly like the app: a fresh window loading Borg directly.
    // Reusing a window across about:blank can leave Linux input on the old frame.
    window?.destroy();
    window=new BrowserWindow({width:1280,height:900,show:false,webPreferences:{preload:path.join(payload,'desktop-preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true}});
    const painted=new Promise(resolve=>window.once('ready-to-show',resolve));
    wc=window.webContents;
    wc.session.setPermissionRequestHandler((_wc,permission,callback)=>callback(permission==='clipboard-sanitized-write'));
    wc.session.setPermissionCheckHandler((_wc,permission)=>permission==='clipboard-sanitized-write');
    wc.on('before-input-event',(_event,input)=>nativeEvents.push({type:input.type,key:input.key,control:input.control}));
    await window.loadURL(base+'#document='+encodeURIComponent(doc.id));await painted;window.show();window.focus();wc.focus();
    await until(()=>js(`!!document.querySelector('.tiptap[contenteditable="true"]')`),'Editor did not load');
    window.focus();wc.focus();
    await until(()=>js('document.hasFocus()'),'The editor window did not gain focus');
    await js(`window.clipboardEvents=[];for(const type of ['keydown','paste','copy','cut'])document.addEventListener(type,event=>window.clipboardEvents.push({type,key:event.key,ctrl:event.ctrlKey,meta:event.metaKey,target:event.target?.className,types:[...(event.clipboardData?.types||[])],text:event.clipboardData?.getData('text/plain'),html:event.clipboardData?.getData('text/html')}),true);`);
    await focusEnd();
    stage='pasting formatted text with navigation '+emacs;
    const heading='<p><span style="color:#c63d3d"><strong>Clipboard heading</strong></span></p>';
    const list='<ul><li><span style="font-size:14pt">Example list</span></li><li>Parent<ul><li>Child</li></ul></li><li>Last</li></ul>';
    await clipboard.write([new ClipboardItem({'text/plain':'Clipboard heading\n- Example list\n- Parent\n  - Child\n- Last','text/html':heading+list})]);
    await key('V');
    await until(()=>js(`document.querySelector('.tiptap strong')?.textContent==='Clipboard heading'&&document.querySelector('.tiptap li')?.textContent==='Example list'`),'Native paste lost text or formatting');
    if(!emacs){
      stage='checking the native editable context menu';
      let context;
      wc.once('context-menu',(_event,params)=>{context=params;});
      await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      const point=await js(`(()=>{const box=document.querySelector('.tiptap strong').getBoundingClientRect();return {x:Math.round(box.left+8),y:Math.round(box.top+box.height/2)};})()`);
      wc.sendInputEvent({type:'mouseDown',button:'right',clickCount:1,...point});wc.sendInputEvent({type:'mouseUp',button:'right',clickCount:1,...point});
      await until(()=>context,'Right-click did not produce an Electron context menu event');
      assert.equal(context.isEditable,true);
      const menu=Menu.buildFromTemplate(editingContextMenu(context,wc));
      assert.ok(menu.items.some(item=>item.role==='paste'));
      assert.ok(menu.items.some(item=>item.role==='copy'));
      await focusEnd();
    }
    if(emacs){
      stage='checking navigation and selection';
      // Paste may add a trailing empty paragraph. Exercise navigation in text.
      await js(`(()=>{const editor=document.querySelector('.tiptap');editor.focus();const text=editor.querySelector('strong').firstChild;getSelection().collapse(text,text.length);})()`);await key('A',['control']);await key('Space',['control']);await key('F',['control']);
      assert.equal(await js('getSelection().toString().length'),1,'Ctrl+Space and Ctrl+F select text');await key('G',['control']);
    }
    stage='toggling bold on coloured text with navigation '+emacs;
    await js(`(()=>{const node=document.querySelector('.tiptap');node.focus();const text=node.querySelector('strong').firstChild;getSelection().setBaseAndExtent(text,0,text,text.length);})()`);
    await key('B');
    await until(()=>js(`!document.querySelector('.tiptap strong')&&getSelection().toString()==='Clipboard heading'`),'The bold shortcut lost the selection or did not remove bold');
    await key('B');
    await until(()=>js(`document.querySelector('.tiptap strong')?.textContent==='Clipboard heading'`),'The bold shortcut did not restore bold');
    assert.equal(await js(`getComputedStyle(document.querySelector('.tiptap strong')).color`),'rgb(198, 61, 61)');
    const tops=await js(`Array.from(document.querySelectorAll('.tiptap li > p'),p=>p.getBoundingClientRect().top)`);
    assert.equal(tops.length,4);
    const gaps=tops.slice(1).map((top,i)=>top-tops[i]);
    assert.ok(Math.max(...gaps)-Math.min(...gaps)<1,'Uneven nested list spacing: '+gaps);
    stage='copying and cutting through the standard shortcuts';
    await js(`(()=>{const node=document.querySelector('.tiptap');node.focus();const range=document.createRange();range.selectNodeContents(node);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);})()`);
    await clipboard.write([new ClipboardItem({'text/plain':'Copy sentinel'})]);
    await key('C');await until(async()=>/Clipboard heading/.test(await clipboard.readText()),'Native copy did not reach the system clipboard');
    const html=(await clipboard.read()).find(item=>item.types.includes('text/html'));assert.ok(html);assert.match(await (await html.getType('text/html')).text(),/<ul[\s>]/);
    await key('X');await until(()=>js(`document.querySelector('.tiptap').textContent===''`),'Native cut did not remove the selection');
    await key('V');await until(()=>js(`!!document.querySelector('.tiptap li')`),'Pasting copied content did not restore the list');
    stage='pasting plain text';await focusEnd();await clipboard.write([new ClipboardItem({'text/plain':' Plain clipboard text'})]);await key('V');
    await until(()=>js(`document.querySelector('.tiptap').textContent.includes('Plain clipboard text')`),'Plain text paste failed');
    stage='pasting a screenshot';await focusEnd();await screenshot();await key('V');
    await until(()=>js(`!!document.querySelector('.tiptap img[src*="/assets-local/"]')`),'Native screenshot paste failed');
    await key('S');await until(async()=>JSON.stringify((await api('/api/document/'+encodeURIComponent(doc.id))).document).includes('assets-local'),'Pasted image was not saved');
    stage='copying a selected image to the system clipboard';
    const selectImage=async()=>{
      await js(`document.querySelector('.tiptap .image-node img').scrollIntoView({block:'center'})`);
      await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
      const point=await js(`(()=>{const box=document.querySelector('.tiptap .image-node img').getBoundingClientRect();return {x:Math.round(box.left+box.width/2),y:Math.round(box.top+box.height/2)};})()`);
      wc.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});wc.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
      await until(()=>js(`!!document.querySelector('.tiptap .image-node.selected')`),'The image was not selected');
    };
    await selectImage();await clipboard.write([new ClipboardItem({'text/plain':'Image copy sentinel'})]);await key('C');
    await until(async()=>(await clipboard.read()).some(item=>item.types.includes('image/png')),'Copying the selected image did not put PNG data on the clipboard');
    const copiedImage=(await clipboard.read()).find(item=>item.types.includes('image/png'));
    const bitmap=nativeImage.createFromBuffer(Buffer.from(await (await copiedImage.getType('image/png')).arrayBuffer()));
    assert.deepEqual(bitmap.getSize(),{width:1,height:1});assert.deepEqual(bitmap.toBitmap(),nativeImage.createFromBuffer(png).toBitmap());
    // A separate, ordinary web page consumes the system clipboard without any
    // Borg preload, paste handler or document assets: this is a portable image.
    stage='pasting the copied image outside Borg';
    const receiver=new BrowserWindow({width:500,height:300,webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false}});
    try{
      await receiver.loadURL('data:text/html,<div contenteditable="true" id="paste">Paste image here</div>');receiver.show();receiver.focus();
      await receiver.webContents.executeJavaScript(`document.querySelector('#paste').focus();document.addEventListener('paste',event=>{window.pastedTypes=[...(event.clipboardData?.files||[])].map(file=>file.type);});`,true);
      await receiver.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))',true);
      receiver.webContents.paste();
      await until(()=>receiver.webContents.executeJavaScript(`window.pastedTypes?.includes('image/png')`),'An external page did not receive the image');
    }finally{receiver.destroy();window.focus();wc.focus();}
    stage='cutting and pasting a selected image';
    await selectImage();await key('X');await until(()=>js(`!document.querySelector('.tiptap .image-node')`),'Image cut did not remove the copied image');
    await focusEnd();await key('V');await until(()=>js(`!!document.querySelector('.tiptap .image-node img')`),'Copied image could not be pasted back into Borg');
    await key('S');
  }
  window.destroy();await command('--stop');clearTimeout(timeout);
  console.log('Native clipboard checks passed.');app.exit(0);
}).catch(async error=>{console.error('Native clipboard test failed while '+stage,error);if(window&&!window.isDestroyed())try{console.error('Native input diagnostics:',JSON.stringify({events:nativeEvents,windowFocus:window.isFocused(),contentsFocus:window.webContents.isFocused(),focusedFrame:window.webContents.focusedFrame?.url}));console.error('Editor diagnostics:',JSON.stringify(await window.webContents.executeJavaScript(`({focus:document.hasFocus(),active:document.activeElement?.outerHTML?.slice(0,1500),editors:[...document.querySelectorAll('.tiptap')].map(node=>node.innerHTML),events:window.clipboardEvents})`)));console.error('Clipboard text:',await clipboard.readText());}catch{}window?.destroy();try{await command?.('--stop');}catch{}clearTimeout(timeout);app.exit(1);});
