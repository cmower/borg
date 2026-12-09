import path from 'node:path';
export function clipboardContent(value){
  if(!value||typeof value.text!=='string'||typeof value.html!=='string'||value.text.length>8*1024*1024||value.html.length>16*1024*1024)return null;
  return {text:value.text,html:value.html};
}
export function replyToClipboardWrite(event,value,owner,write){
  let ok=false;
  try{
    if(event.sender===owner&&event.senderFrame===owner.mainFrame){
      const content=clipboardContent(value);
      if(content){write(content);ok=true;}
    }
  }catch{}
  // Setting returnValue sends the synchronous IPC reply. Set it once, after
  // the clipboard write, so the renderer never receives a premature failure.
  event.returnValue=ok;
}
export function desktopURL(value){try{const url=new URL(value);return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.port&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash?url.href:null;}catch{return null;}}
export function externalURL(value){try{const url=new URL(value);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
export function electronExecutable(root,platform=process.platform){return path.join(root,...(platform==='win32'?['electron.exe']:platform==='darwin'?['Electron.app','Contents','MacOS','Electron']:['electron']));}
