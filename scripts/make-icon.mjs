import { Resvg } from '@resvg/resvg-js';
import fs from 'node:fs/promises';
const svg=await fs.readFile(new URL('../public/borg.svg',import.meta.url),'utf8');
const sizes=[16,32,48,64,128,256];
const images=sizes.map(width=>Buffer.from(new Resvg(svg,{fitTo:{mode:'width',value:width}}).render().asPng()));
const header=Buffer.alloc(6+16*sizes.length);header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);let offset=header.length;
images.forEach((png,i)=>{const at=6+i*16;header[at]=header[at+1]=sizes[i]===256?0:sizes[i];header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(png.length,at+8);header.writeUInt32LE(offset,at+12);offset+=png.length;});
await fs.writeFile(new URL('../public/borg.ico',import.meta.url),Buffer.concat([header,...images]));
console.log('Created public/borg.ico (16–256 px).');
