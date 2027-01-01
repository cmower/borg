import {fileId,validRelative} from './locations.mjs';
import {problem} from './source-files.mjs';
import {newDocument,validateDocument} from './model.mjs';
import {exportOrg} from './org-export.mjs';
import {moveDocument} from './move-document.mjs';

// New documents, conversions and recovery copies always use exclusive creation.
// The title of an exact source copy need not match the new filename.
export async function createFile(store,{rootId='',directory='',format='borg',title,document,source}) {
  if(typeof title!=='string'||!title.trim()||title.length>300||/[\r\n\0]/.test(title))throw problem('Enter a title on one line.');
  if(!['borg','org'].includes(format)||!store.roots.some(r=>r.id===rootId&&!r.offline&&r.kind!=='file'))throw problem('Choose a connected folder and a format.');
  if(directory!==''&&(!validRelative(directory)||directory.split('/').includes('assets')||/^@[0-9a-f]{16}(?:\/|$)/.test(directory)))throw problem('Invalid folder.');
  title=title.trim();
  let name=title.replace(/[\x00-\x1f<>:"/\\|?*]/gu,'-').replace(/^\.+/,'').slice(0,70).replace(/[. ]+$/,'')||'Notes';
  if(!validRelative(name))name='Notes-'+name;
  const doc=document?validateDocument(structuredClone(document)):newDocument(title);
  delete doc.archived;delete doc.quickInbox;
  doc.title=title;
  if(format==='org'&&source===undefined)source=document?exportOrg(doc):'#+TITLE: '+title+'\n#+TODO: TODO | DONE CANCELLED\n\n* Notes\n';
  if(format==='borg'&&source!==undefined)throw problem('Choose Org to save source text.');
  return store.serial(async()=>{
    for(let i=1;i<=1000;i++){
      const relative=(directory?directory+'/':'')+name+(i===1?'':' ('+i+')')+'.'+format;
      const id=fileId(rootId,relative);
      try{
        await store.saveUnlocked(id,doc,null,false,{source});
        return await store.read(id);
      }catch(e){
        if(e.code!=='EEXIST'&&!(e.status===409&&e.message.startsWith('The file changed')))throw e;
      }
    }
    throw problem('Choose another filename.');
  });
}

export async function libraryAPI(store,path,method,body={}) {
  if(method==='POST'&&path==='/api/create')return createFile(store,body);
  if(method==='POST'&&path==='/api/move-document')return moveDocument(store,body);
  if(path.startsWith('/api/history/')){
    const id=decodeURIComponent(path.slice('/api/history/'.length));
    if(method==='GET')return {versions:await store.versions(id)};
    if(method==='POST')return store.version(id,body.key);
  }
  if(method==='PUT'&&path.startsWith('/api/document/')){
    const id=decodeURIComponent(path.slice('/api/document/'.length));
    if(typeof body.revision!=='string')throw problem('Reopen the document before saving.',409);
    return store.save(id,body.document,body.revision,{baseDocument:body.baseDocument,source:body.source});
  }
}
