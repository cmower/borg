import {closeHistory} from '@tiptap/pm/history';
import {fullCrop,validateImageStyle} from '../lib/image-style.mjs';

export function selectedClipboardImage(selection) {
  const content=selection.content().content;
  return content.childCount===1&&content.firstChild.type.name==='image'?content.firstChild:null;
}

export function imageClipboardLayout(attrs,width,height) {
  validateImageStyle(attrs);
  if(!(width>0&&height>0))throw new Error('The image could not be loaded.');
  const crop=attrs.crop||fullCrop;
  const source={x:width*crop.x/100,y:height*crop.y/100,width:width*crop.width/100,height:height*crop.height/100};
  const displayWidth=Math.max(64,Number(attrs.width)||480),cssBorder=attrs.borderWidth||0;
  const scale=source.width/(displayWidth-2*cssBorder),border=cssBorder*scale;
  return {source,border,radius:(attrs.cornerRadius||0)*scale,width:Math.max(1,Math.ceil(source.width+2*border)),height:Math.max(1,Math.ceil(source.height+2*border))};
}

export async function imageClipboardPNG(attrs,document,resolveURL=src=>src) {
  const image=new document.defaultView.Image();
  const src=resolveURL(attrs.src);if(!src)throw new Error('The image is no longer available.');
  image.src=src;
  await image.decode();
  const {source,border,radius,width,height}=imageClipboardLayout(attrs,image.naturalWidth,image.naturalHeight);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('The image could not be copied.');
  const rounded=(x,y,w,h,r)=>{ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(r,w/2,h/2));};
  rounded(0,0,width,height,radius);ctx.clip();
  if(border){ctx.fillStyle=attrs.borderColor||'#718398';ctx.fillRect(0,0,width,height);}
  rounded(border,border,width-2*border,height-2*border,Math.max(0,radius-border));ctx.clip();
  ctx.drawImage(image,source.x,source.y,source.width,source.height,border,border,width-2*border,height-2*border);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('The image could not be copied.')),'image/png'));
}

export function writeImageClipboard(attrs,document,resolveURL) {
  const window=document.defaultView;
  if(!window.navigator.clipboard?.write||!window.ClipboardItem)throw new Error('This browser cannot copy images. Open Borg in an up-to-date browser.');
  // Start the write within the trusted copy gesture; image decoding can finish
  // asynchronously. PNG is understood by image editors and other applications.
  return window.navigator.clipboard.write([new window.ClipboardItem({'image/png':imageClipboardPNG(attrs,document,resolveURL)})]);
}

export function copyImageSelection(view,event,{resolveURL,onError=()=>{},write=writeImageClipboard}={}) {
  const node=selectedClipboardImage(view.state.selection);if(!node)return false;
  const state=view.state,{from,to}=state.selection;
  event.preventDefault();
  try{
    Promise.resolve(write(node.attrs,view.dom.ownerDocument,resolveURL)).then(()=>{
      if(event.type!=='cut'||view.isDestroyed)return;
      // Never delete another selection or discard edits made while copying.
      if(view.state.doc!==state.doc){onError('Image copied. The document changed while copying, so the image was not cut.');return;}
      view.dispatch(closeHistory(view.state.tr).delete(from,to).scrollIntoView().setMeta('uiEvent','cut'));
    }).catch(()=>onError('Could not copy the image to the clipboard. Please try again.'));
  }catch(error){onError(error.message||'Could not copy the image to the clipboard. Please try again.');}
  return true;
}
