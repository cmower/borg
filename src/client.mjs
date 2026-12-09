export const browserMode = import.meta.env.MODE === 'web';
export const desktopMode = !browserMode && globalThis.borgDesktop?.isDesktop === true;
export const appBase = import.meta.env.BASE_URL;
let handler;
export function setLocalHandler(value) { handler=value; }
export function request(url, options) {
  if(browserMode) { if(!handler)throw new Error('Choose a local folder first.'); return handler(url,options); }
  return fetch(url,options);
}
const memory=new Map();
// The browser edition persists only the directory handle, never note contents.
export const preferences = browserMode ? {getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,String(value)),removeItem:key=>memory.delete(key)} : globalThis.localStorage;
export function resetLibrary() { handler=null; memory.clear(); clearImages(); }
const images = new Map();
export function assetURL(src) { return browserMode ? images.get(src)||'' : src; }
export function rememberImage(src,blob) { if(!images.has(src))images.set(src,URL.createObjectURL(blob)); return images.get(src); }
export function clearImages() { for(const url of images.values())URL.revokeObjectURL(url); images.clear(); }
