import './style.css';
import {connection} from './connection.mjs';
import {createNote,readNote,saveNote} from './files.mjs';
const $=id=>document.getElementById(id),supported=!!window.showDirectoryPicker&&!!navigator.locks&&!!window.indexedDB;
let folder=null,current=null,dirty=false,busy=false,revision='',generation=0;
const locked=fn=>navigator.locks.request('local-notes-file-access',fn);
function message(text='',error=false){$('message').textContent=text;$('message').hidden=!text;$('message').classList.toggle('error',error);}
function failure(e){message(e.name==='NotAllowedError'?'Folder access was removed. Download unsaved text before disconnecting and choosing the folder again.':e.message,true);$('recovery').hidden=!dirty;}
function buttons(){for(const id of ['save','new','refresh','disconnect','forget-open'])$(id).disabled=busy||(id==='save'&&(!current||!dirty));for(const button of $('file-list').querySelectorAll('button'))button.disabled=busy;$('note').disabled=!current||busy;}
async function operation(fn){if(busy)return;busy=true;buttons();try{await fn();}catch(e){failure(e);}finally{busy=false;buttons();}}
function discard(){return !dirty||window.confirm('Discard your unsaved edits? Save or download them first if you want to keep them.');}
function showWelcome(){folder=null;current=null;revision='';dirty=false;generation++;$('note').value='';$('file-list').replaceChildren();$('workspace').hidden=true;$('welcome').hidden=false;$('recovery').hidden=true;}
async function savedConnection(){const saved=await connection('get');$('reconnect').hidden=!saved;$('forget').hidden=!saved;$('reconnect').textContent=saved?'Reconnect to '+saved.name:'Reconnect';return saved;}
async function open(handle){const next=await readNote(handle);current=handle;revision=next.revision;dirty=false;generation++;$('note').value=next.text;$('filename').textContent=handle.name;$('save-status').textContent='Saved locally';$('recovery').hidden=true;for(const button of $('file-list').children)button.classList.toggle('active',button.textContent===handle.name);buttons();}
async function refresh(autoOpen=false){
  const notes=[];for await(const [name,handle] of folder.entries())if(handle.kind==='file'&&name.toLowerCase().endsWith('.txt'))notes.push(handle);
  notes.sort((a,b)=>a.name.localeCompare(b.name));$('file-list').replaceChildren();
  for(const handle of notes){const button=document.createElement('button');button.textContent=handle.name;button.className=current?.name===handle.name?'active':'';button.addEventListener('click',()=>{if(discard())operation(async()=>{message();await open(handle);});});$('file-list').append(button);}
  if(!notes.length){const p=document.createElement('p');p.className='small';p.textContent='No notes yet. Create your first one above.';$('file-list').append(p);}
  if(autoOpen&&notes.length)await open(notes[0]);
}
async function connect(handle,remember){
  // Validate access before remembering or replacing the active connection.
  const entries=handle.entries();await entries.next();
  folder=handle;current=null;dirty=false;$('note').value='';$('filename').textContent='Choose or create a note';$('folder-name').textContent=handle.name;$('workspace').hidden=false;$('welcome').hidden=true;message();
  if(remember)try{await connection('set',handle);}catch{message('The folder is open, but this browser could not remember it for next time.');}
  await refresh(true);
}
$('choose').addEventListener('click',async()=>{
  try{const picked=await window.showDirectoryPicker({id:'local-notes-test',mode:'readwrite',startIn:'documents'});await operation(()=>connect(picked,true));}catch(e){if(e.name!=='AbortError')failure(e);}
});
$('reconnect').addEventListener('click',async()=>{
  try{const saved=await savedConnection();if(!saved)return;const allowed=await saved.requestPermission({mode:'readwrite'});if(allowed==='granted')await operation(()=>connect(saved,false));else message('Allow access to reconnect to your folder.',true);}catch(e){failure(e);}
});
async function forget(){if(!discard())return;await operation(async()=>{await connection('delete');showWelcome();await savedConnection();message('Connection forgotten. Your files are unchanged.');});}
$('forget').addEventListener('click',forget);$('forget-open').addEventListener('click',forget);
$('disconnect').addEventListener('click',()=>{if(discard())operation(async()=>{showWelcome();await savedConnection();message('Disconnected. The folder connection is still remembered.');});});
$('refresh').addEventListener('click',()=>operation(()=>refresh()));
$('new').addEventListener('click',()=>{if(!discard())return;$('new-name').value='';$('new-error').textContent='';$('new-dialog').showModal();$('new-name').focus();});
$('cancel-new').addEventListener('click',()=>$('new-dialog').close());
$('new-dialog').addEventListener('click',e=>{if(e.target===$('new-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('new-form').addEventListener('submit',e=>{e.preventDefault();if(busy)return;operation(async()=>{try{const handle=await locked(()=>createNote(folder,$('new-name').value));await open(handle);await refresh();$('new-dialog').close();message();}catch(err){$('new-error').textContent=err.message;}});});
$('note').addEventListener('input',()=>{dirty=true;generation++;$('save-status').textContent='Unsaved changes';buttons();});
async function save(){if(!current||!dirty)return;await operation(async()=>{
  const text=$('note').value,gen=generation;$('save-status').textContent='Saving…';
  try{revision=await locked(()=>saveNote(current,text,revision));dirty=generation!==gen;$('save-status').textContent=dirty?'Unsaved changes':'Saved locally';$('recovery').hidden=true;message();}
  catch(e){$('save-status').textContent='Not saved';throw e;}
});}
$('save').addEventListener('click',save);
window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save();}});
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
$('download').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([$('note').value],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='unsaved-'+(current?.name||'note.txt');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('reload').addEventListener('click',()=>{if(current&&discard())operation(async()=>{await open(current);message();});});
if(!supported){$('connect-actions').hidden=true;$('unsupported').hidden=false;}
else operation(async()=>{const saved=await savedConnection();if(saved&&await saved.queryPermission({mode:'readwrite'})==='granted')await connect(saved,false);});
