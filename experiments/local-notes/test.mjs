import test from 'node:test';
import assert from 'node:assert/strict';
import {fingerprint,noteName,readNote,saveNote,createNote,maxBytes} from './files.mjs';
import {createAutosave} from './autosave.mjs';

function fileHandle(initial,{failWrite=false,failClose=false}={}) {
  let bytes=new TextEncoder().encode(initial),aborted=false;
  return {name:'note.txt',kind:'file',get text(){return new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes);},get aborted(){return aborted;},
    external(text){bytes=new TextEncoder().encode(text);},
    async getFile(){return new Blob([bytes]);},
    async createWritable(){let staged;return {async write(text){if(failWrite)throw new Error('Disk full');staged=new TextEncoder().encode(text);},async close(){if(failClose)throw new Error('Access lost');bytes=staged;},async abort(){aborted=true;}};}
  };
}
test('read and write UTF-8, preserving non-ASCII and BOM',async()=>{
  const handle=fileHandle('\uFEFFHello α 🌿\r\n'),loaded=await readNote(handle);
  assert.equal(loaded.text,handle.text);assert.equal(loaded.revision,await fingerprint(handle.text));
  const revision=await saveNote(handle,loaded.text+'New note',loaded.revision);
  assert.equal(handle.text,loaded.text+'New note');assert.equal(revision,await fingerprint(handle.text));
});
test('an external edit is never overwritten by stale text',async()=>{
  const handle=fileHandle('Original'),loaded=await readNote(handle);handle.external('Edited elsewhere');
  await assert.rejects(saveNote(handle,'My edit',loaded.revision),/changed outside/);assert.equal(handle.text,'Edited elsewhere');
});
test('write and close failures retain original contents and abort',async()=>{
  for(const options of [{failWrite:true},{failClose:true}]){const h=fileHandle('Original',options);await assert.rejects(saveNote(h,'Changed',(await readNote(h)).revision));assert.equal(h.text,'Original');assert.equal(h.aborted,true);}
});
test('binary, non-UTF-8 and oversized files cannot be edited',async()=>{
  await assert.rejects(readNote(fileHandle('a\0b')),/plain-text/);
  await assert.rejects(readNote({getFile:async()=>new Blob([new Uint8Array([0xff,0xfe])])}),/UTF-8/);
  await assert.rejects(readNote(fileHandle('x'.repeat(maxBytes+1))),/2 MB/);
  const h=fileHandle('Original');await assert.rejects(saveNote(h,'x'.repeat(maxBytes+1),(await readNote(h)).revision),/2 MB/);assert.equal(h.text,'Original');
});
test('new note names are portable and stay inside the chosen folder',()=>{
  assert.equal(noteName(' Shopping '),'Shopping.txt');assert.equal(noteName('Ideas.TXT'),'Ideas.TXT');
  for(const name of ['', '../notes','folder/note','C:\\notes','.secret','CON','LPT1.txt','a?b','a\0b','x'.repeat(105)])assert.throws(()=>noteName(name),name);
});
test('creation refuses an existing case variant without opening for writing',async()=>{
  let created=false;const folder={async *entries(){yield ['Note.txt',{}];},getFileHandle:async()=>{created=true;}};
  await assert.rejects(createNote(folder,'note'),/already exists/);assert.equal(created,false);
  await createNote(folder,'Other');assert.equal(created,true);
});
test('autosave waits for a typing pause and flushes the newest text',t=>{
  t.mock.timers.enable({apis:['setTimeout']});let text='',saved=[];
  const auto=createAutosave(()=>saved.push(text));
  text='First';auto.schedule();t.mock.timers.tick(500);
  text='Second';auto.schedule();t.mock.timers.tick(799);assert.deepEqual(saved,[]);
  t.mock.timers.tick(1);assert.deepEqual(saved,['Second']);t.mock.timers.tick(5000);assert.equal(saved.length,1);
});
test('continuous typing still saves within five seconds',t=>{
  t.mock.timers.enable({apis:['setTimeout']});let count=0;
  const auto=createAutosave(()=>count++);
  for(let i=0;i<10;i++){auto.schedule();t.mock.timers.tick(500);}
  assert.equal(count,1);t.mock.timers.tick(5000);assert.equal(count,1);
});
test('switching or disconnecting cancels old timers; manual flush saves immediately',t=>{
  t.mock.timers.enable({apis:['setTimeout']});let count=0;
  const auto=createAutosave(()=>count++);auto.schedule();auto.cancel();t.mock.timers.tick(6000);assert.equal(count,0);
  auto.schedule();auto.flush();assert.equal(count,1);t.mock.timers.tick(6000);assert.equal(count,1);
});
