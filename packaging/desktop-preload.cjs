const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('borgDesktop',{
  isDesktop:true,
  writeClipboard(content){return ipcRenderer.invoke('borg:write-clipboard',content);},
  readClipboardImage(){return ipcRenderer.invoke('borg:read-clipboard-image');},
  onBeforeClose(callback){
    if(typeof callback!=='function')throw new TypeError('Expected a save callback.');
    const handler=async(_event,id)=>{try{await callback();ipcRenderer.send('borg:close-ready',{id,ok:true});}catch(error){ipcRenderer.send('borg:close-ready',{id,ok:false,error:String(error?.message||error)});}};
    ipcRenderer.on('borg:save-before-close',handler);
    return()=>ipcRenderer.removeListener('borg:save-before-close',handler);
  }
});
