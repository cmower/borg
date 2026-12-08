export const maxBytes=2*1024*1024;
export async function fingerprint(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');}
export function noteName(value) {
  let name=value.trim();if(!name.toLowerCase().endsWith('.txt'))name+='.txt';
  if(name.length>104||!name.slice(0,-4).trim()||/[<>:"/\\|?*\x00-\x1f]/.test(name)||name.startsWith('.')||/[. ]\./.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name))throw new Error('Use a simple file name without slashes or special characters.');
  return name;
}
export async function readNote(handle) {
  const file=await handle.getFile();if(file.size>maxBytes)throw new Error('This demo supports text files up to 2 MB.');
  // Decode strictly: do not corrupt binary or legacy-encoded files on save.
  const bytes=await file.arrayBuffer();let text;
  try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{throw new Error('Choose a UTF-8 text file for this test.');}
  if(text.includes('\0'))throw new Error('This does not look like a plain-text note.');
  return {text,revision:await fingerprint(text)};
}
export async function saveNote(handle,text,revision) {
  if(new TextEncoder().encode(text).length>maxBytes)throw new Error('This demo supports notes up to 2 MB.');
  if((await readNote(handle)).revision!==revision)throw new Error('This file changed outside this tab. Download your unsaved note, then reload the disk version.');
  const writer=await handle.createWritable();
  try {await writer.write(text);await writer.close();}catch(e){await writer.abort().catch(()=>{});throw e;}
  return fingerprint(text);
}
export async function createNote(folder,name) {
  name=noteName(name);
  // Never overwrite an existing file, including case variants on Windows.
  for await(const [existing] of folder.entries())if(existing.toLowerCase()===name.toLowerCase())throw new Error('A file with that name already exists.');
  return folder.getFileHandle(name,{create:true});
}
