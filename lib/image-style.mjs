export const fullCrop={x:0,y:0,width:100,height:100};
export function validCrop(c){return c===null||!!c&&typeof c==='object'&&['x','y','width','height'].every(k=>Number.isFinite(c[k]))&&c.x>=0&&c.y>=0&&c.width>=5&&c.height>=5&&c.x+c.width<=100.001&&c.y+c.height<=100.001;}
export function validateImageStyle(a={}){
  if(a.crop!==undefined&&!validCrop(a.crop))throw new Error('Invalid image crop.');
  for(const [key,max] of [['borderWidth',20],['cornerRadius',150]])if(a[key]!=null&&(!Number.isFinite(a[key])||a[key]<0||a[key]>max))throw new Error('Invalid image border.');
  if(a.borderColor!=null&&!/^#[a-f\d]{6}$/i.test(a.borderColor))throw new Error('Invalid image border colour.');
}
export function cropCorner(c,corner,dx,dy){
  let l=c.x,t=c.y,r=c.x+c.width,b=c.y+c.height;
  if(corner.includes('w'))l=Math.max(0,Math.min(r-5,l+dx));else r=Math.min(100,Math.max(l+5,r+dx));
  if(corner.includes('n'))t=Math.max(0,Math.min(b-5,t+dy));else b=Math.min(100,Math.max(t+5,b+dy));
  return {x:l,y:t,width:r-l,height:b-t};
}
