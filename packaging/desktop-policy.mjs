import path from 'node:path';
export function clipboardContent(value){
  if(!value||typeof value.text!=='string'||typeof value.html!=='string'||value.text.length>8*1024*1024||value.html.length>16*1024*1024)return null;
  return {text:value.text,html:value.html};
}
export async function writeClipboardRequest(event,value,owner,write){
  try{
    if(event.sender===owner&&event.senderFrame===owner.mainFrame){
      const content=clipboardContent(value);
      if(content){await write(content);return true;}
    }
  }catch{}
  return false;
}
export async function readClipboardImageRequest(event,owner,read){
  if(event.sender!==owner||event.senderFrame!==owner.mainFrame)return null;
  try{
    const items=await read();
    for(const item of items){
      const type=['image/png','image/jpeg','image/webp','image/gif'].find(type=>item.types.includes(type));
      if(!type)continue;
      const blob=await item.getType(type);
      if(!blob.size)continue;
      if(blob.size>12*1024*1024)return {error:'This image exceeds 12 MB. Save a smaller copy and insert it instead.'};
      return {type,base64:Buffer.from(await blob.arrayBuffer()).toString('base64')};
    }
    return null;
  }catch{return {error:'Could not read the screenshot from the clipboard. Try copying it again.'};}
}
export function desktopURL(value){try{const url=new URL(value);return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.port&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash?url.href:null;}catch{return null;}}
export function externalURL(value){try{const url=new URL(value);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
export function electronExecutable(root,platform=process.platform){return path.join(root,...(platform==='win32'?['electron.exe']:platform==='darwin'?['Electron.app','Contents','MacOS','Electron']:['electron']));}
