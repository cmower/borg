import {app,clipboard,ClipboardItem,nativeImage} from 'electron';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

if(process.env.CI!=='true')throw new Error('CI only.');
const [payload,temp]=process.argv.slice(2);
app.setPath('userData',temp);
const timeout=setTimeout(()=>app.exit(1),30000);
await app.whenReady();
try{
  const {writeClipboardRequest,readClipboardImageRequest}=await import(pathToFileURL(path.join(payload,'desktop-policy.mjs')));
  const owner={mainFrame:{}},event={sender:owner,senderFrame:owner.mainFrame};
  const content={text:'Borg clipboard test',html:'<strong>Borg clipboard test</strong>'};
  assert.equal(await writeClipboardRequest(event,content,owner,value=>clipboard.write([new ClipboardItem({'text/plain':value.text,'text/html':value.html})])),true);
  assert.equal(await clipboard.readText(),content.text);
  const entries=await clipboard.read(),html=entries.find(item=>item.types.includes('text/html'));
  assert.ok(html);assert.match(await (await html.getType('text/html')).text(),/<strong>Borg clipboard test<\/strong>/);
  const png=nativeImage.createFromBitmap(Buffer.from([100,150,200,255]),{width:1,height:1}).toPNG();
  assert.ok(png.length);
  await clipboard.write([new ClipboardItem({'image/png':new Blob([new Uint8Array(png)],{type:'image/png'})})]);
  const image=await readClipboardImageRequest(event,owner,()=>clipboard.read());
  assert.equal(image?.type,'image/png');assert.equal(nativeImage.createFromBuffer(Buffer.from(image.base64,'base64')).isEmpty(),false);
  assert.equal(await readClipboardImageRequest({...event,senderFrame:{}},owner,()=>{throw Error('Must not read');}),null);
  console.log('Native clipboard checks passed.');
  clearTimeout(timeout);app.exit(0);
}catch(error){console.error(error);clearTimeout(timeout);app.exit(1);}
