import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X,Crop} from 'lucide-react';
import {assetURL} from './client.mjs';
import {fullCrop,cropCorner} from '../lib/image-style.mjs';
export function StyledImage({attrs,alt='',className=''}){
  const [ratio,setRatio]=useState(1),crop=attrs.crop;
  return <span className={'styled-image '+className} style={{border:attrs.borderWidth?`${attrs.borderWidth}px solid ${attrs.borderColor||'#718398'}`:undefined,borderRadius:attrs.cornerRadius||0,aspectRatio:crop?ratio*crop.width/crop.height:undefined}}>
    <img src={assetURL(attrs.src)} alt={alt} draggable="false" onLoad={e=>setRatio(e.currentTarget.naturalWidth/e.currentTarget.naturalHeight||1)} style={crop?{position:'absolute',width:10000/crop.width+'%',maxWidth:'none',height:'auto',left:-crop.x/crop.width*100+'%',top:-crop.y/crop.height*100+'%',borderRadius:0}:undefined}/>
  </span>;
}
export function CropDialog({attrs,save,close}){
  const [crop,setCrop]=useState(()=>attrs.crop||{...fullCrop}),area=useRef(),cleanup=useRef(()=>{});
  useEffect(()=>()=>cleanup.current(),[]);
  function drag(e,corner){e.preventDefault();const box=area.current.getBoundingClientRect(),start={...crop},x=e.clientX,y=e.clientY;
    const move=p=>{const dx=(p.clientX-x)/box.width*100,dy=(p.clientY-y)/box.height*100;setCrop(corner?cropCorner(start,corner,dx,dy):{...start,x:Math.max(0,Math.min(100-start.width,start.x+dx)),y:Math.max(0,Math.min(100-start.height,start.y+dy))});};
    cleanup.current=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);};const stop=()=>cleanup.current();window.addEventListener('pointermove',move);window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
  }
  function inset(key,value){setCrop(c=>{const edges={left:c.x,right:100-c.x-c.width,top:c.y,bottom:100-c.y-c.height},opposite={left:'right',right:'left',top:'bottom',bottom:'top'};edges[key]=Math.max(0,Math.min(95-edges[opposite[key]],value));return {x:edges.left,y:edges.top,width:100-edges.left-edges.right,height:100-edges.top-edges.bottom};});}
  return createPortal(<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)close();}}><div className="modal crop-dialog" role="dialog" aria-modal="true" aria-labelledby="crop-title" onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape')close();}}><button className="modal-close" aria-label="Cancel crop" onClick={close}><X/></button><h2 id="crop-title"><Crop size={24}/> Crop image</h2><p>Drag the corners or move the crop area. The original image is kept.</p>
    <div className="crop-area" ref={area}><img src={assetURL(attrs.src)} alt="Original image for cropping" draggable="false"/><div className="crop-selection" style={{left:crop.x+'%',top:crop.y+'%',width:crop.width+'%',height:crop.height+'%'}} onPointerDown={e=>drag(e)}>{['nw','ne','sw','se'].map(c=><button className={'crop-handle '+c} key={c} aria-label={'Drag '+c+' crop corner'} onPointerDown={e=>{e.stopPropagation();drag(e,c);}}/>)}</div></div>
    <div className="crop-insets">{[['left',crop.x],['right',100-crop.x-crop.width],['top',crop.y],['bottom',100-crop.y-crop.height]].map(([key,value])=><label key={key}>{key} (%)<input type="number" min="0" max="95" step="1" value={Math.round(value*10)/10} onChange={e=>inset(key,+e.target.value)}/></label>)}</div>
    <div className="dialog-actions"><button onClick={()=>setCrop({...fullCrop})}>Reset crop</button><button onClick={close}>Cancel</button><button className="primary" onClick={()=>{save(crop.width===100&&crop.height===100?null:crop);close();}}>Apply crop</button></div>
  </div></div>,document.body);
}
