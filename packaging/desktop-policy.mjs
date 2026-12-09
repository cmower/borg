import path from 'node:path';
export function desktopURL(value){try{const url=new URL(value);return url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.port&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash?url.href:null;}catch{return null;}}
export function externalURL(value){try{const url=new URL(value);return ['https:','http:','mailto:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}}
export function electronExecutable(root,platform=process.platform){return path.join(root,...(platform==='win32'?['electron.exe']:platform==='darwin'?['Electron.app','Contents','MacOS','Electron']:['electron']));}
