import {fileId,isOrg,splitDocumentId,parentFolder} from '../lib/locations.mjs';
import {documentPlace,sameDirectory} from '../lib/destinations.mjs';
import {saveDraft,getDraft,listDrafts,clearDraft} from '../lib/recovery.mjs';
import {RecoveryDialog} from './recovery';
import {LocationDialog,NewFileDialog,FileBar,pathLabel} from './library-locations';
import {TemplatesPage,TemplateMenu,UseTemplateDialog} from './templates';
import {instantiateTemplate} from '../lib/templates.mjs';
import {taskStatuses,isClosedStatus,closedDate,closedDateField,closedDateLabel} from '../lib/task-status.mjs';
import {AgendaTimeline} from './agenda-timeline';
import {agendaDateLabel} from '../lib/agenda.mjs';
import {SettingsContext,SettingsDialog} from './settings';
import {defaultSettings,themeVariables} from '../lib/settings.mjs';
import {browserMode,desktopMode,appBase,preferences,request} from './client.mjs';
import {createAutosave} from '../lib/autosave.mjs';
import {portableDocumentJSON} from '../lib/portable.mjs';
import {exportOrg, orgFilename} from '../lib/org-export.mjs';
import {repositoryURL, reportIssueURL, authorURL} from '../lib/project-links.mjs';
import {ArrowUpRight, Github} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen, CalendarDays, Search, Plus, ChevronRight, ChevronDown, FileText, PanelLeftClose, PanelLeftOpen, Settings2, Check, CheckCheck, Circle, X, Download, Upload, FolderOpen, ArrowUp, ArrowDown, IndentIncrease, IndentDecrease, Trash2, HelpCircle, ChevronsUpDown, Undo2, MoreHorizontal, GripVertical, Pin, Tags, BarChart3, FileSymlink, Zap, Move } from 'lucide-react';
import {ArchiveNavigation} from './archive-navigation';
import {ArchiveView,ArchivedDocument} from './archive-view';
import {DocumentTitle,SectionHeading} from './editable-heading';
import { RichEditor, Toolbar, OrgDocumentContext } from './editor';
import { ImportDialog, LibraryExportDialog } from './importer';
import { DocumentMenu, RenameDialog, TrashView, DeleteDocumentDialog } from './document-menu';
import { FolderLibrary, FolderDialog, MoveDocumentDialog } from './folders';
import { validateFolders, removeWorkspaceFolder } from '../lib/folders.mjs';
import { figureOffsets } from '../lib/figures.mjs';
import { AgendaTaskDialog } from './agenda-task-dialog';
import { QuickTaskDialog, quickDraft } from './quick-task-dialog';
import { MoveSectionDialog } from './move-section-dialog';
import { checkPlacement, findSection, relocateSection, structureOptions } from '../lib/section-tree.mjs';
import { taskTone, groupTasks, inAgendaScope, sortCompletedTasks, completedTaskSorts } from '../lib/agenda.mjs';
import { CodeApiContext } from './code-block';
import { arrangeDocuments, reorderDocuments, cleanTags, tagColour, matchesTags } from '../lib/workspace.mjs';
import { DismissibleDetails } from './dismissible-details';
import { Review } from './review';
import { RepeatFields, RepeatBadge, CompletionHistory, CompletionDateDialog } from './repeating-task';
import { completionDates } from '../lib/review.mjs';
import {CompletionStamp} from './completion-stamp';
import { referenceMap, referenceTargets } from '../lib/references.mjs';
import { ReferenceContext } from './rich-blocks';
import { SearchDialog } from './search-dialog';
import { LinkPreview } from './link-preview';
import { DocumentExport } from './document-export';
import './styles.css';
import './rich-content.css';
import './customization.css';
import './task-status.css';
import './templates.css';
import './library-transfer.css';

function TagPills({tags}) { return <span className="tag-pills">{cleanTags(tags).map(tag=><span key={tag} className={'tag-pill tag-colour-'+tagColour(tag)}>{tag}</span>)}</span>; }

const emptyBody = () => ({ type:'doc', content:[{type:'paragraph'}] });
const makeSection = () => ({ id:crypto.randomUUID(), title:'Untitled section', status:'', priority:'', deadline:'', scheduled:'', tags:[], collapsed:false, body:emptyBody(), children:[] });
const flatten = (items, depth=0, parent=null) => items.flatMap(s=>[{...s,depth,parent},...flatten(s.children,depth+1,s.id)]);
function mapSections(items,id,fn) { return items.flatMap(s => s.id === id ? fn(s) : [{...s,children:mapSections(s.children,id,fn)}]); }
function locate(items,id,parent=null) { for (let i=0;i<items.length;i++) { if(items[i].id===id) return {items,index:i,parent}; const found=locate(items[i].children,id,items[i]); if(found) return found; } }
const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const prettyDate = d => d ? new Date(d+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short'}) : '';
const taskDate = t => [t.deadline,t.scheduled].filter(Boolean).sort()[0] || '';
function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function borgFilename(id){return id.split('/').at(-1).replace(/\.(?:org|borg)$/i,'.borg');}
function download(name, value) { downloadBlob(name, new Blob([portableDocumentJSON(value)],{type:'application/json'})); }

function App({disconnect,pickRoot,demo=false,browserLibrary=false,startImport=false}) {
  const [config,setConfig] = useState(null), [library,setLibrary] = useState([]), [fileErrors,setFileErrors] = useState([]), [current,setCurrent] = useState(null);
  const [view,setView] = useState('documents'), [query,setQuery] = useState(''), [status,setStatus] = useState('Loading…'), [error,setError] = useState('');
  const [editor,setEditor] = useState(null), [sidebar,setSidebar] = useState(()=>!window.matchMedia('(max-width:650px)').matches), [help,setHelp] = useState(false), [epoch,setEpoch] = useState(0), [scope,setScope] = useState('week');
  const [taskFilter,setTaskFilter] = useState('all'), [undo,setUndo] = useState(null), [busy,setBusy] = useState(false), [newTitle,setNewTitle] = useState(null);
  const [transfer,setTransfer] = useState(startImport ? 'import' : null);
  const [menu,setMenu]=useState(null), [renaming,setRenaming]=useState(null), [trash,setTrash]=useState([]), [trashErrors,setTrashErrors]=useState([]), [trashLoading,setTrashLoading]=useState(false), [notice,setNotice]=useState(null), [selectedTasks,setSelectedTasks]=useState([]);
  const [taskEditing,setTaskEditing]=useState(null);
  const [templateMenu,setTemplateMenu]=useState(null),[usingTemplate,setUsingTemplate]=useState(null);
  const [settingsOpen,setSettingsOpen]=useState(false),[topFolded,setTopFolded]=useState(false);
  const [doneSort,setDoneSort]=useState(()=>{try{const saved=preferences.getItem('borg:agenda:completed-sort');if(completedTaskSorts.some(([id])=>id===saved))return saved;}catch{}return 'completed-newest';});
  function chooseDoneSort(value){setDoneSort(value);try{preferences.setItem('borg:agenda:completed-sort',value);}catch{}}
  const [quickOpen,setQuickOpen]=useState(false),[quickValues,setQuickValues]=useState(quickDraft);
  const [searching,setSearching]=useState(false),[exporting,setExporting]=useState(null);
  const [workspace,setWorkspace]=useState({order:[],pinned:[],revision:null}),[dragging,setDragging]=useState(null),[dropTarget,setDropTarget]=useState(null),[tagFilter,setTagFilter]=useState([]),[deleting,setDeleting]=useState(null);
  useEffect(()=>{const styles=themeVariables(workspace.settings||defaultSettings);for(const [key,value] of Object.entries(styles))document.documentElement.style.setProperty(key,value);},[workspace.settings]);
  const [folderEditing,setFolderEditing]=useState(null),[movingFile,setMovingFile]=useState(null);
  const [reveal,revealPlace]=useState(null);
  const [movingSection,setMovingSection]=useState(null),[sectionDragging,setSectionDragging]=useState(null),[sectionDrop,setSectionDrop]=useState(null);
  const [folderMenu,setFolderMenu]=useState(null),[newFolder,setNewFolder]=useState('');
  const sectionDragCleanup=useRef();
  const introduction=useRef(null);
  useEffect(()=>()=>sectionDragCleanup.current?.(),[]);
  const actionLock=useRef(false);
  const state = useRef(null), dirty = useRef(false), generation = useRef(0), pending = useRef(null), timer = useRef(), configRef = useRef();
  configRef.current = config;
  if(!timer.current)timer.current=createAutosave(()=>flush().catch(()=>{}));
  const draftKey = id => "borg-draft:" + (configRef.current?.root || "") + ":" + id;
  const api = async (url, options = {}) => {
    const res = await request(url,{...options,headers:{'Content-Type':'application/json','X-Borg-Token':configRef.current?.token || '',...options.headers}});
    const value = await res.json(); if(!res.ok) throw Object.assign(new Error(value.error),{status:res.status}); return value;
  };
  const [locations,setLocations]=useState({roots:[],directories:[],canConnect:false});
  const [locationDialog,setLocationDialog]=useState(null),[recovery,setRecovery]=useState(null),[drafts,setDrafts]=useState([]);
  const libraryId=()=>configRef.current?.libraryId||configRef.current?.root;
  const getFile=id=>api('/api/document/'+encodeURIComponent(id));
  const post=(path,body,method='POST')=>api(path,{method,body:JSON.stringify(body)});
  const historyPath=id=>'/api/history/'+encodeURIComponent(id);
  const pendingDraft=useRef(Promise.resolve());
  function queueDraft(fn){
    if(demo)return Promise.resolve();
    pendingDraft.current=pendingDraft.current.then(fn).catch(()=>setError('Recovery storage is unavailable. Keep Borg open until the file is saved.'));
    return pendingDraft.current;
  }
  function remember(snapshot){const key=libraryId();return queueDraft(()=>saveDraft(key,snapshot));}
  function forget(id){
    const key=libraryId();
    try{preferences.removeItem(draftKey(id));}catch{}
    setDrafts(items=>items.filter(row=>row.id!==id));
    return queueDraft(()=>clearDraft(key,id));
  }
  async function readDraft(id){
    if(demo)return null;
    await pendingDraft.current;
    try{return await getDraft(libraryId(),id)||JSON.parse(preferences.getItem(draftKey(id))||'null');}
    catch{setError('Could not check for local recovery drafts.');return null;}
  }
  async function refresh() {
    const result=await api('/api/documents');
    setSelectedTasks(selected=>selected.filter(t=>result.documents.some(d=>d.id===t.file&&t.revision===d.revision)));
    setLibrary(result.documents);setFileErrors(result.errors);setWorkspace(result.workspace);
    setLocations(old=>({...old,directories:result.directories||[]}));
    return result;
  }
  async function refreshRoots(){
    const roots=await api('/api/roots');setLocations(old=>({...old,...roots}));
  }
  async function manageLocation(options){
    const picker=pickRoot&&['connect','reconnect'].includes(options.action);
    if(picker&&dirty.current)throw new Error('Save your changes before connecting a folder.');
    if(!picker)await flush();
    const updated=picker?await pickRoot(options.id,options):await post('/api/roots',options);
    setLocations(old=>({...old,...updated}));
    if(options.action==='connect')revealPlace({rootId:updated.roots.at(-1).id});
    if(options.action==='disconnect'&&splitDocumentId(state.current?.id)?.rootId===options.id)showSnapshot(null);
    setSelectedTasks([]);
    await refresh();
  }
  function showSnapshot(next){
    apply(next);setEditor(null);setEpoch(n=>n+1);setView('documents');setUndo(null);setStatus(next?'Saved locally':'Ready');
  }
  async function reviewFile(history=false,id=state.current?.id){
    if(!id)return;
    try{
      if(state.current?.id!==id)await flush();
      timer.current.cancel();
      if(pending.current)await pending.current.catch(()=>{});
      const draft=dirty.current&&state.current?.id===id?state.current:await readDraft(id);
      const disk=await getFile(id).catch(e=>{if([403,404].includes(e.status)&&draft)return null;throw e;});
      const emacs=disk?.emacsRecovery?await post(historyPath(id),{key:'emacs'}).catch(()=>null):null;
      const versions=history?(await api(historyPath(id))).versions:undefined;
      setRecovery({id,disk,draft,emacs,versions});
    }catch(e){setError(e.message);}
  }
  async function finishReview(snapshot,keepDraft=false){
    const id=recovery.id;
    if(state.current?.id===id){dirty.current=false;timer.current.cancel();}
    if(keepDraft){await remember(recovery.draft);setDrafts(await listDrafts(libraryId()).catch(()=>[]));}
    else await forget(id);
    setRecovery(null);setError('');showSnapshot(snapshot);
    await refresh().catch(e=>setError(e.message));
  }
  async function applyRecovery(snapshot){
    const {id,disk}=recovery;
    const result=await post('/api/document/'+encodeURIComponent(id),{revision:disk.revision,...(isOrg(id)?{source:snapshot.source}:{document:snapshot.document})},'PUT');
    await finishReview({...snapshot,...result,raw:false,baseDocument:undefined});
  }
  async function copyRecovery(snapshot,{keptDraft}={}){
    const loc=splitDocumentId(recovery.id);
    const online=locations.roots.some(r=>r.id===loc.rootId&&!r.offline&&r.kind!=='file');
    const directory=parentFolder(loc.relative);
    const target=online&&(!directory||locations.directories.some(d=>d.rootId===loc.rootId&&d.relative===directory))?{rootId:loc.rootId,directory}:{};
    const source=snapshot.source;
    const saved=await post('/api/create',{...target,title:(snapshot.document.title.slice(0,285)+' (recovered)'),format:source!==undefined?'org':'borg',source,document:snapshot.document});
    await finishReview(saved,recovery.draft&&!keptDraft);
    setNotice({message:'Saved a separate copy. The original file was left untouched.'});
  }
  async function toggleSource(){
    try{
      await flush();
      const previous=state.current;
      if(!previous||!isOrg(previous.id))return;
      const disk=await getFile(previous.id);
      if(previous!==state.current)return;
      showSnapshot({...disk,raw:!previous.raw});
    }catch(e){setError(e.message);}
  }
  function sourceChanged(value){
    const file=state.current;
    const eol=file.source.match(/\r\n|\n|\r/)?.[0]||'\n';
    const source=value.replace(/\r?\n/g,eol);
    changed({...file,source,raw:true});
  }
  function apply(value) {
    if(value?.source!==undefined&&!value.baseDocument)value={...value,baseDocument:value.document};
    state.current=value; setCurrent(value);
    // Follow incoming document links but keep local filenames out of hosted
    // browser history and the address bar, including during autosave.
    if(browserMode){
      if(location.hash) window.history.replaceState(null,'',location.pathname);
    }else{
      const url=value?appBase+'#document='+encodeURIComponent(value.id):appBase;
      if(location.pathname+location.hash!==url)window.history.replaceState(null,'',url);
    }
  }
  async function flush() {
    timer.current.cancel();
    if(pending.current) { await pending.current; if(dirty.current) return flush(); return; }
    if(!dirty.current || !state.current) return;
    pending.current=(async()=>{
      while(dirty.current) {
        const snapshot=state.current, gen=generation.current; setStatus('Saving…');
        try {
          const result=await post('/api/document/'+encodeURIComponent(snapshot.id),{
            revision:snapshot.revision,...(snapshot.raw?{source:snapshot.source}:{document:snapshot.document,baseDocument:snapshot.baseDocument})
          },'PUT');
          const now=state.current;
          if(snapshot.raw)apply({...now,revision:result.revision,document:result.document,baseDocument:result.document,warnings:result.warnings});
          else if(isOrg(snapshot.id))apply({...now,revision:result.revision,source:result.source,baseDocument:snapshot.document,warnings:result.warnings});
          else apply({...now,revision:result.revision});
          if(gen===generation.current){dirty.current=false;forget(snapshot.id);setError('');}
          else remember(state.current);
          setStatus(dirty.current?'Saving…':'Saved locally');
        } catch(e) { setStatus(e.status===409?'Conflict — edits kept':'Not saved'); setError(e.message); throw e; }
      }
      await refresh();
    })();
    try { await pending.current; } finally { pending.current=null; }
    if(dirty.current) return flush();
  }
  function changed(next){
    apply(next);dirty.current=true;generation.current++;setStatus('Unsaved changes');
    remember(next);timer.current.schedule();
  }
  function change(fn) {
    const before=state.current;
    if(!before||before.document.archived||before.raw)return;
    try{changed({...before,document:completionDates(fn(structuredClone(before.document)),before.document)});}
    catch(e){setError(e.message);}
  }
  function addSections(parentId,items=[makeSection()]) {
    if(!state.current||state.current.document.archived)return;
    const before=structuredClone(state.current.document);
    if(parentId&&!locate(before.sections,parentId))throw new Error('The destination section no longer exists.');
    change(doc=>({...doc,sections:parentId?mapSections(doc.sections,parentId,s=>[{...s,collapsed:false,children:[...s.children,...items]}]):[...doc.sections,...items]}));
    setUndo({document:before,fileId:state.current.id,generation:generation.current});
    revealMovedSection(items[0].id);
  }
  function showTemplates(event,parentId=null,depth=-1){
    event.preventDefault();event.stopPropagation();const anchor=event.currentTarget,box=anchor.getBoundingClientRect();
    setTemplateMenu({x:event.clientX||box.left,y:event.clientY||box.bottom,parentId,depth,fileId:state.current.id,anchor});
  }
  const updateSection = (id,patch) => change(doc=>({...doc,sections:mapSections(doc.sections,id,s=>[{...s,...patch}])}));
  function updateIntroduction(body) {
    change(doc=>{
      const [first]=body.content;
      if(body.content.length===1&&first.type==='paragraph'&&!first.content?.length)delete doc.body;
      else doc.body=body;
      return doc;
    });
  }
  async function openDocument(id,sectionId,targetId) {
    setBusy(true);
    try {
      await flush(); const next=await api('/api/document/'+encodeURIComponent(id));
      const draft=await readDraft(id);
      if(draft&&!next.document.archived){await reviewFile(false,id);return;}
      showSnapshot(next);
      if(targetId) { const target=referenceTargets(next.document).find(t=>t.targetId===targetId); if(target)sectionId=target.sectionId;else setNotice({message:'This reference target no longer exists. The document has been opened.'}); }
      if(sectionId||targetId) {
        if(sectionId&&!next.document.archived&&!isOrg(id))change(doc=>{ let found=locate(doc.sections,sectionId); if(found)found.items[found.index].collapsed=false; let parent=found?.parent; while(parent) { parent.collapsed=false; parent=locate(doc.sections,parent.id)?.parent; } return doc; });
        setTimeout(()=>{
          const element=(targetId&&document.getElementById('reference-'+targetId))||document.getElementById('section-'+sectionId);
          element?.scrollIntoView({behavior:'smooth',block:'center'});
          element?.classList.add('reference-flash');
          setTimeout(()=>element?.classList.remove('reference-flash'),2500);
        },180);
      }
      else if(sectionId==='') requestAnimationFrame(()=>window.scrollTo(0,0));
      else if(dirty.current) timer.current.schedule();
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  useEffect(()=>{
    (async()=>{ try { const c=await api('/api/config'); configRef.current=c; setConfig(c); await refreshRoots();const result=await refresh(); if(!demo)setDrafts(await listDrafts(libraryId()).catch(()=>[])); const requested=new URLSearchParams(location.hash.slice(1)).get('document');if(requested)await openDocument(requested,new URLSearchParams(location.hash.slice(1)).get('section'),new URLSearchParams(location.hash.slice(1)).get('target'));else if(result.documents.length) await openDocument(result.documents[0].id); else setStatus('Ready'); } catch(e) { setError(e.message); setStatus('Disconnected'); } })();
    const unload=e=>{ if(dirty.current || pending.current) { e.preventDefault(); e.returnValue=''; } };
    const hidden=()=>{if(document.visibilityState==='hidden')flush().catch(()=>{});};
    window.addEventListener('beforeunload',unload);document.addEventListener('visibilitychange',hidden);
    const removeClose=desktopMode?globalThis.borgDesktop.onBeforeClose(()=>flush()):null;
    return ()=>{removeClose?.();window.removeEventListener('beforeunload',unload);document.removeEventListener('visibilitychange',hidden);timer.current.cancel();};
  },[]);
  useEffect(()=>{ const key=e=>{ if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key==='Enter'&&!e.repeat&&!document.querySelector('[role=dialog]')) { e.preventDefault();if(config&&!busy)setQuickOpen(true); } if((e.ctrlKey||e.metaKey)&&e.key==='s') { e.preventDefault(); flush().catch(()=>{}); } if((e.ctrlKey||e.metaKey)&&e.key==='k' && !transfer && editor && !editor.isDestroyed) { e.preventDefault(); document.querySelector('[aria-label="Add link"]')?.click(); } }; window.addEventListener('keydown',key); return ()=>window.removeEventListener('keydown',key); });
  useEffect(()=>{
    let running=false,stopped=false;
    async function check(full=false){
      if(running||document.hidden||!configRef.current||dirty.current||pending.current||document.querySelector('[role=dialog]'))return;
      running=true;
      const file=state.current;
      try{
        if(full){await refreshRoots();await refresh();}
        if(!file||file!==state.current||stopped||demo)return;
        const latest=await getFile(file.id);
        if(stopped||file!==state.current||dirty.current||pending.current)return;
        if(file.revision!==latest.revision){
          apply({...latest,raw:file.raw});setEpoch(n=>n+1);setEditor(null);setUndo(null);
          setNotice({message:'Reloaded changes saved outside Borg.',historyId:isOrg(file.id)?file.id:null});
          if(!full)await refresh();
        }else if(latest.lock!==file.lock||latest.emacsRecovery!==file.emacsRecovery)apply({...file,lock:latest.lock,emacsRecovery:latest.emacsRecovery});
      }catch(e){
        if(!stopped&&file===state.current&&e.status===404)setError('This file is no longer available. Reconnect its folder or save a separate copy.');
      }finally{running=false;}
    }
    const focus=()=>check(true);
    window.addEventListener('focus',focus);
    const interval=setInterval(()=>check(false),7500);
    return ()=>{stopped=true;clearInterval(interval);window.removeEventListener('focus',focus);};
  },[]);
  function canUndoStructure(){return undo&&undo.fileId===state.current?.id&&undo.generation===generation.current;}
  function undoStructure(){if(!canUndoStructure()||busy||actionLock.current)return;if(undo.moveToken){undoSectionMove(undo.moveToken);return;}change(()=>undo.document);setEpoch(n=>n+1);setEditor(null);setUndo(null);}
  useEffect(()=>{const key=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.shiftKey&&view==='documents'&&canUndoStructure()&&!document.querySelector('[role=dialog],[role=alertdialog]')){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)undoStructure();}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);});
  async function createDocument({copy,...options}) {
    setBusy(true);
    try {
      await flush();
      const next=await post('/api/create',{...options,...(copy?{document:state.current.document}:{})});
      showSnapshot(next);
      if(newFolder){
        const {workspace:ws}=await api('/api/documents');
        await post('/api/workspace',{workspace:{...ws,documentFolders:{...ws.documentFolders,[next.id]:newFolder}},revision:ws.revision},'PUT');
      }
      revealPlace({...options,folderId:newFolder,folders:workspace.folders});
      setNewFolder('');await refresh();
    }finally{setBusy(false);}
  }
  function saveAs(format) {
    const file=state.current,loc=splitDocumentId(file.id);
    const single=locations.roots.some(r=>r.id===loc.rootId&&r.kind==='file');
    setNewFolder('');setNewTitle({title:file.document.title,format,rootId:single?'':loc.rootId,directory:parentFolder(loc.relative),copy:true});
  }
  async function captureQuickTask(values) {
    if(actionLock.current)throw new Error('Please wait for the current action.');
    actionLock.current=true;setBusy(true);
    try {
      await flush();
      const saved=await api('/api/tasks/quick',{method:'POST',body:JSON.stringify(values)});
      if(state.current?.id===saved.id){apply(saved);setEpoch(n=>n+1);setEditor(null);setUndo(null);}
      setQuickValues(quickDraft());setStatus('Saved locally');
      setNotice({message:'Todo added to “'+saved.document.title+'”.',taskLink:{file:saved.id,id:saved.sectionId}});
      // A refresh failure must not turn an already-saved capture into a retry.
      try {await refresh();}catch(e){setError(e.message);}
    } finally {actionLock.current=false;setBusy(false);}
  }
  async function upload(file) {
    const id=current?.id;
    if(!id||state.current?.id!==id)throw new Error('Reopen the document before adding images.');
    if(isOrg(id))throw new Error('Use a file link in Org source, or save as Borg to embed images.');
    if(locations.roots.some(root=>root.id===splitDocumentId(id)?.rootId&&root.kind==='file'))throw new Error('To insert images, disconnect this file and connect its containing folder.');
    if(file.size>12*1024*1024) throw new Error('Images must be smaller than 12 MB.');
    setStatus('Adding image…'); const result=await api('/api/images?document='+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':file.type},body:file}); return result.src;
  }
  async function loadLinkDocument(id) { return state.current?.id===id?structuredClone(state.current.document):(await api('/api/document/'+encodeURIComponent(id))).document; }
  useEffect(()=>{const find=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'&&!e.altKey){if(desktopMode&&workspace.settings?.emacs&&!e.shiftKey&&e.target.closest?.('.tiptap'))return;e.preventDefault();if(!document.querySelector('[role=dialog]'))showSearch();}};window.addEventListener('keydown',find);return()=>window.removeEventListener('keydown',find);});
  async function showSearch() { try { await flush(); setSearching(true); } catch(e) { setError(e.message); } }
  async function downloadLibrary(org = false) {
    if(actionLock.current)throw new Error('Please wait for the current action.');
    actionLock.current=true;setBusy(true);
    try {
      await flush();
      const res=await request(org?'/api/library.org.zip':'/api/library.zip',{headers:{'X-Borg-Token':configRef.current.token}});
      if(!res.ok)throw new Error((await res.json()).error);
      downloadBlob((org?'borg-org-':'borg-library-')+localDate()+'.zip',await res.blob());
      setNotice({message:org?'Org ZIP downloaded. Extract the whole ZIP to keep links and images together.':'Library ZIP downloaded: documents, images, order, and pins.'});
    }
    finally { actionLock.current=false;setBusy(false); }
  }
  async function importZip(file) { await flush();const result=await api('/api/import/zip',{method:'POST',headers:{'Content-Type':'application/zip'},body:file});await refresh();return result.results; }
  function restructure(id,action) {
    const before=structuredClone(state.current.document),doc=structuredClone(before),f=findSection(doc.sections,id);
    if(!f)return;
    try {
      const options=structureOptions(doc,id);if(action!=='delete'&&!options[action])return;
      if(action==='delete')f.items.splice(f.index,1);
      if(action==='up')relocateSection(doc,id,doc,f.items[f.index-1].id,'before');
      if(action==='down')relocateSection(doc,id,doc,f.items[f.index+1].id,'after');
      if(action==='indent')relocateSection(doc,id,doc,f.items[f.index-1].id,'inside');
      if(action==='outdent')relocateSection(doc,id,doc,f.parent.id,'after');
      change(()=>doc);setUndo({document:before,fileId:state.current.id,generation:generation.current});
    }catch(e){setError(e.message);}
  }
  async function openSectionMove(sectionId,initialDestination) {
    if(busy)return;setBusy(true);
    try {await flush();await refresh();setMovingSection({source:structuredClone(state.current),sectionId,initialDestination});}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const loadMoveDocument=id=>api('/api/document/'+encodeURIComponent(id));
  function revealMovedSection(id){setTimeout(()=>document.getElementById('section-'+id)?.scrollIntoView({behavior:'auto',block:'center'}),120);}
  async function saveSectionMove(values) {
    if(actionLock.current)throw new Error('Please wait for the current action.');actionLock.current=true;setBusy(true);
    try {
      if(values.sourceId===values.destinationId&&(isOrg(values.sourceId)||splitDocumentId(values.sourceId)?.rootId)){
        const before=state.current.document;
        change(doc=>{relocateSection(doc,values.sectionId,doc,values.targetId,values.position);return doc;});
        setUndo({document:before,fileId:values.sourceId,generation:generation.current});
        revealMovedSection(values.sectionId);return;
      }
      await flush();const result=await api('/api/sections/move',{method:'POST',body:JSON.stringify(values)});
      apply(result.destination);setView('documents');setEpoch(n=>n+1);setEditor(null);setUndo({moveToken:result.undoToken,fileId:result.destination.id,generation:generation.current});setStatus('Saved locally');
      setNotice({message:'Section moved to “'+result.destination.document.title+'”.'+(result.warnings.length?' Links in unreadable files could not be updated.':''),moveUndo:result.undoToken});
      revealMovedSection(result.sectionId);try{await refresh();}catch(e){setError(e.message);}
    }finally{actionLock.current=false;setBusy(false);}
  }
  async function undoSectionMove(token) {
    if(actionLock.current||!token)return;actionLock.current=true;setBusy(true);
    try {await flush();const result=await api('/api/sections/undo',{method:'POST',body:JSON.stringify({token})});apply(result.source);setView('documents');setEpoch(n=>n+1);setEditor(null);setUndo(null);setNotice({message:'Section move undone.'});setStatus('Saved locally');revealMovedSection(result.sectionId);await refresh();}
    catch(e){setError(e.message);}finally{actionLock.current=false;setBusy(false);}
  }
  async function moveSectionDrop(id,drop) {
    setBusy(true);
    try {await flush();const source=state.current,destination=drop.fileId===source.id?source:await loadMoveDocument(drop.fileId);await saveSectionMove({sourceId:source.id,sourceRevision:source.revision,destinationId:destination.id,destinationRevision:destination.revision,sectionId:id,targetId:drop.id||'',position:drop.position});}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function startSectionDrag(event,id) {
    if(busy||event.button!==0)return;event.preventDefault();sectionDragCleanup.current?.();
    const handle=event.currentTarget,origin={x:event.clientX,y:event.clientY},source=state.current;
    let point=origin,moved=false,target=null,frame;
    function hit(){
      const element=document.elementFromPoint(point.x,point.y),file=element?.closest('[data-document-id]'),heading=element?.closest('.section-heading');
      let next=null;
      if(file)next={fileId:file.dataset.documentId,position:'end',label:'Move to '+(library.find(d=>d.id===file.dataset.documentId)?.title||'document')};
      else if(heading){const row=heading.closest('[data-section-id]'),box=heading.getBoundingClientRect(),ratio=(point.y-box.top)/box.height,position=ratio<0.28?'before':ratio>0.72?'after':'inside';
        if(row)try{checkPlacement(source.document,id,source.document,row.dataset.sectionId,position);next={fileId:source.id,id:row.dataset.sectionId,position,label:({before:'Before ',after:'After ',inside:'Nest inside '})[position]+findSection(source.document.sections,row.dataset.sectionId).section.title};}catch{}
      }
      target=next;setSectionDrop(old=>JSON.stringify(old)===JSON.stringify(next)?old:next);
    }
    function tick(){if(moved){const speed=point.y<85?-12:point.y>innerHeight-60?12:0;if(speed){const list=document.querySelector('.file-list'),box=list?.getBoundingClientRect();if(box&&point.x>=box.left&&point.x<=box.right)list.scrollTop+=speed;else window.scrollBy(0,speed);hit();}}frame=requestAnimationFrame(tick);}
    function move(e){point={x:e.clientX,y:e.clientY};if(!moved&&Math.hypot(point.x-origin.x,point.y-origin.y)<5)return;if(!moved){moved=true;setSectionDragging(id);document.body.classList.add('section-drag-active');}hit();}
    function cleanup(){cancelAnimationFrame(frame);window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cleanup);window.removeEventListener('blur',cleanup);window.removeEventListener('keydown',key);document.body.classList.remove('section-drag-active');setSectionDragging(null);setSectionDrop(null);if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);sectionDragCleanup.current=null;}
    function finish(){const drop=target;cleanup();if(moved&&drop)moveSectionDrop(id,drop);}
    function key(e){if(e.key==='Escape'){e.preventDefault();cleanup();}}
    handle.setPointerCapture(event.pointerId);window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cleanup);window.addEventListener('blur',cleanup);window.addEventListener('keydown',key);sectionDragCleanup.current=cleanup;frame=requestAnimationFrame(tick);
  }

  function closeMenu(restoreFocus = false) {
    const target = menu?.target; setMenu(null);
    if (restoreFocus && target?.isConnected) requestAnimationFrame(()=>target.focus());
  }
  function showMenu(event,file,atPointer=false) {
    event.preventDefault();event.stopPropagation();if(busy)return;
    const target=event.currentTarget.matches('button')?event.currentTarget:event.currentTarget.querySelector('button'), box=event.currentTarget.getBoundingClientRect();
    setMenu({file,single:locations.roots.some(r=>r.id===file.rootId&&r.kind==='file'),x:atPointer?event.clientX:box.right,y:atPointer?event.clientY:box.bottom,target});
  }
  async function refreshTrash(){setTrashLoading(true);try{const result=await api('/api/trash');setTrash(result.entries);setTrashErrors(result.errors);}finally{setTrashLoading(false);}}
  async function showTrash(){try{await flush();setView('trash');setQuery('');await refreshTrash();}catch(e){setError(e.message);}}
  async function renameDocument(id,title){
    if(actionLock.current)throw new Error('Please wait for the current action.');
    actionLock.current=true;setBusy(true);
    try{
      await flush();const loaded=await api('/api/document/'+encodeURIComponent(id));
      const doc={...loaded.document,title};
      const saved=await api('/api/document/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({document:doc,revision:loaded.revision})});
      if(state.current?.id===id){apply({...saved,document:saved.document||doc});setEpoch(n=>n+1);setEditor(null);}
      await refresh();setNotice({message:'Document renamed.'});
    }finally{actionLock.current=false;setBusy(false);}
  }
  const dragCleanup=useRef();
  useEffect(()=>()=>dragCleanup.current?.(),[]);
  function startDocumentDrag(event,file){
    if(busy||event.button!==0||!event.isPrimary)return;
    const rowButton=event.currentTarget.classList.contains('file');
    if(rowButton&&event.pointerType!=='mouse')return;
    if(!rowButton)event.preventDefault();
    dragCleanup.current?.();
    const origin={x:event.clientX,y:event.clientY},handle=event.currentTarget;
    let moved=false,target=null;
    const move=e=>{
      if(!moved&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)<4)return;
      moved=true;setDragging(file.id);
      const list=document.querySelector('.file-list'),bounds=list.getBoundingClientRect();
      if(e.clientY<bounds.top+20)list.scrollTop-=12;else if(e.clientY>bounds.bottom-20)list.scrollTop+=12;
      const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-folder-id],[data-root-id],[data-document-id]');
      target=null;
      if(row?.hasAttribute('data-root-id'))target={rootId:row.dataset.rootId,directory:row.dataset.directory,folderId:''};
      else if(row?.hasAttribute('data-folder-id'))target={rootId:'',directory:'',folderId:row.dataset.folderId};
      else if(row?.dataset.documentId&&row.dataset.documentId!==file.id){
        const box=row.getBoundingClientRect();
        target={id:row.dataset.documentId,side:e.clientY>box.top+box.height/2?'after':'before'};
      }
      setDropTarget(target);
    };
    const key=e=>{if(e.key==='Escape')cleanup();};
    const finish=()=>{
      cleanup();
      if(!moved)return;
      // A mouse drag on the document title also produces a click on release.
      if(rowButton){
        const suppress=e=>{e.preventDefault();e.stopImmediatePropagation();};
        handle.addEventListener('click',suppress,{once:true,capture:true});
        setTimeout(()=>handle.removeEventListener('click',suppress,true),0);
      }
      if(!target)return;
      if(target.id)moveDocument(file.id,target.id,target.side==='after');
      else if(!sameDirectory(documentPlace(file.id,workspace),target))setMovingFile({file,initial:target});
      else moveToFolder(file.id,target.folderId).catch(e=>setError(e.message));
    };
    function cleanup(){
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);
      window.removeEventListener('pointercancel',cleanup);window.removeEventListener('blur',cleanup);
      window.removeEventListener('keydown',key);setDragging(null);setDropTarget(null);dragCleanup.current=null;
      if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
    }
    handle.setPointerCapture(event.pointerId);
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',finish);
    window.addEventListener('pointercancel',cleanup);window.addEventListener('blur',cleanup);
    window.addEventListener('keydown',key);dragCleanup.current=cleanup;
  }
  async function saveArrangement(next,raise=false){
    if(actionLock.current){if(raise)throw new Error('Please wait for the current action.');return;}actionLock.current=true;setBusy(true);
    try{const saved=await api('/api/workspace',{method:'PUT',body:JSON.stringify({workspace:next,revision:workspace.revision})});setWorkspace(saved);setLibrary(items=>arrangeDocuments(items,saved));return saved;}
    catch(e){setError(e.message);await refresh();if(raise)throw e;}finally{actionLock.current=false;setBusy(false);}
  }
  async function moveDocument(moving,target,after=false){
    const from=library.find(d=>d.id===moving),to=library.find(d=>d.id===target);if(!from||!to||from.id===to.id)return;
    const destination=documentPlace(to.id,workspace);
    if(!to.pinned&&!sameDirectory(documentPlace(from.id,workspace),destination)){
      if(locations.roots.some(root=>root.id===destination.rootId&&root.kind==='file')){
        setError('Drop the document on a folder or the main library heading.');return;
      }
      setMovingFile({file:from,initial:destination});return;
    }
    const pinned=new Set(workspace.pinned);if(to.pinned)pinned.add(moving);else pinned.delete(moving);
    const documentFolders={...(workspace.documentFolders||{})};
    if(!to.pinned){
      if(destination.folderId)documentFolders[moving]=destination.folderId;
      else delete documentFolders[moving];
    }
    await saveArrangement({...workspace,order:reorderDocuments(library,moving,target,after),pinned:[...pinned],documentFolders});
  }
  async function placeDocument(file,place,copyOnly){
    if(sameDirectory(documentPlace(file.id,workspace),place))return moveToFolder(file.id,place.folderId);
    if(actionLock.current)throw new Error('Please wait for the current action.');
    actionLock.current=true;setBusy(true);
    try{
      await flush();
      const open=state.current?.id===file.id;
      const nextId=fileId(place.rootId,(place.directory?place.directory+'/':'')+file.relative.split('/').at(-1));
      if(await readDraft(file.id)||await readDraft(nextId))throw new Error('Review the recovery draft for this file before moving it.');
      const result=await post('/api/move-document',{id:file.id,revision:open?state.current.revision:file.revision,...place,copyOnly});
      if(open||copyOnly)showSnapshot({...result,raw:open&&state.current.raw});
      revealPlace({...place,folders:workspace.folders});
      setSelectedTasks([]);setError('');
      setNotice({message:(copyOnly?'Copied to ':'Moved to ')+pathLabel(result.id,locations.roots)});
      await refresh().catch(e=>setError(e.message));
    }catch(e){await refresh().catch(()=>{});throw e;}
    finally{actionLock.current=false;setBusy(false);}
  }
  async function saveFolder(folder){
    const folders=[...(workspace.folders||[]).filter(f=>f.id!==folder.id),folder],next={...workspace,folders};validateFolders(next);await saveArrangement(next,true);
  }
  async function removeFolder(id){
    const previous=structuredClone(workspace),folder=workspace.folders.find(f=>f.id===id);
    const saved=await saveArrangement(removeWorkspaceFolder(workspace,id),true);
    setNotice({message:'“'+folder.name+'” deleted. Its documents and subfolders were kept.',folderUndo:{workspace:previous,revision:saved.revision}});
  }
  async function undoFolderRemoval(){
    if(!notice?.folderUndo||workspace.revision!==notice.folderUndo.revision)return;
    try{await saveArrangement(notice.folderUndo.workspace,true);setNotice({message:'Folder restored.'});}catch(e){setError(e.message);}
  }
  async function moveToFolder(id,folder){
    if(folder&&!(workspace.folders||[]).some(f=>f.id===folder))throw new Error('This folder no longer exists.');
    const documentFolders={...(workspace.documentFolders||{})};if(folder)documentFolders[id]=folder;else delete documentFolders[id];
    await saveArrangement({...workspace,documentFolders},true);
    revealPlace({...documentPlace(id,workspace),folderId:folder,folders:workspace.folders});
  }
  async function permanentlyDelete(entry){
    if(actionLock.current)throw new Error('Please wait for the current action.');actionLock.current=true;setBusy(true);
    try{const selected=Array.isArray(entry)?entry:[entry],result=await api('/api/trash/batch',{method:'DELETE',body:JSON.stringify({ids:selected.map(e=>e.trashId),confirm:true})});await refreshTrash();setNotice({message:result.deleted.length+' document'+(result.deleted.length===1?'':'s')+' permanently deleted.'});if(result.errors.length){setDeleting(selected.filter(e=>result.errors.some(f=>f.id===e.trashId)));throw new Error(result.errors.map(e=>e.message).join(' '));}}
    finally{actionLock.current=false;setBusy(false);}
  }
  function showFolderMenu(event,folder,atPointer=false){const box=event.currentTarget.getBoundingClientRect();event.preventDefault();event.stopPropagation();setFolderMenu({file:{...folder,title:folder.name},x:atPointer?event.clientX:box.right,y:atPointer?event.clientY:box.bottom,target:event.currentTarget});}
  function folderAction(action,file){setFolderMenu(null);if(action==='new'){setNewFolder(file.id);setNewTitle({});}else if(action==='subfolder')setFolderEditing({parentId:file.id});else setFolderEditing({folder:file,initialDeleting:action==='delete'});}
  async function documentAction(action,file){
    closeMenu(false);
    if(action==='open'){await openDocument(file.id);return;}
    if(action==='folder'){setMovingFile({file});return;}
    if(action==='configure'){setLocationDialog(locations.roots.find(r=>r.id===file.rootId));return;}
    if(action==='pin'){const pins=new Set(workspace.pinned);if(pins.has(file.id))pins.delete(file.id);else pins.add(file.id);await saveArrangement({...workspace,pinned:[...pins]});return;}
    if(action==='up'||action==='down'){const group=library.filter(d=>file.pinned?d.pinned:!d.pinned&&parentFolder(d.id)===parentFolder(file.id)&&(workspace.documentFolders?.[d.id]||'')===(workspace.documentFolders?.[file.id]||'')),index=group.findIndex(d=>d.id===file.id),target=group[index+(action==='up'?-1:1)];if(target)await moveDocument(file.id,target.id,action==='down');return;}
    if(action==='rename'){setRenaming({...file,title:state.current?.id===file.id?state.current.document.title:file.title});return;}
    if(actionLock.current)return;actionLock.current=true;setBusy(true);
    try{
      await flush();const loaded=await api('/api/document/'+encodeURIComponent(file.id));
      if(action==='archive'){const saved=await api('/api/archive/'+encodeURIComponent(file.id),{method:'POST',body:JSON.stringify({archived:!loaded.document.archived,revision:loaded.revision})});if(state.current?.id===file.id){apply(saved);setEpoch(n=>n+1);setEditor(null);setUndo(null);}setSelectedTasks([]);await refresh();setNotice({message:saved.document.archived?'Document archived. It is read-only and excluded from Agenda.':'Document restored from Archive.'});}
      if(action==='export')download(borgFilename(file.id),loaded.document);
      if(action==='org'){
        const text=loaded.source??exportOrg(loaded.document,{id:file.id});
        downloadBlob(orgFilename(file.id).split('/').at(-1),new Blob([text],{type:'text/plain;charset=utf-8'}));
        if(!isOrg(file.id)&&text.includes('[[file:'))setNotice({message:'This .org file links to other files. Choose Export → Export library as .org (ZIP) to include documents and images.'});
      }
      if(action==='pdf')setExporting(loaded);
      if(action==='duplicate'){
        const doc=structuredClone(loaded.document);delete doc.quickInbox;delete doc.archived;doc.title=(doc.title.slice(0,293)+' (copy)').slice(0,300);
        const renew=items=>items.forEach(item=>{item.id=crypto.randomUUID();renew(item.children);});renew(doc.sections);
        const loc=splitDocumentId(file.id);
        const next=await post('/api/create',{title:doc.title,document:doc,rootId:loc.rootId,directory:parentFolder(loc.relative),format:isOrg(file.id)?'org':'borg',source:loaded.source});
        apply(next);setEpoch(n=>n+1);setEditor(null);setUndo(null);setView('documents');setQuery('');setStatus('Saved locally');
        await refresh();setNotice({message:'Document duplicated.'});
      }
      if(action==='trash'){
        const result=await api('/api/document/'+encodeURIComponent(file.id),{method:'DELETE',body:JSON.stringify({revision:loaded.revision})});
        if(state.current?.id===file.id){apply(null);window.history.replaceState(null,'',appBase);setEditor(null);setUndo(null);setEpoch(n=>n+1);setStatus('Saved locally');}
        forget(file.id);setSelectedTasks(items=>items.filter(item=>item.file!==file.id));
        await refresh();setNotice({message:'“'+loaded.document.title+'” moved to Trash.',trashId:result.trashId});
      }
    }catch(e){setError(e.message);}finally{actionLock.current=false;setBusy(false);}
  }
  async function restoreDocument(trashId){
    if(actionLock.current)return;actionLock.current=true;setBusy(true);
    try{await flush();const restored=await api('/api/trash/'+encodeURIComponent(trashId),{method:'POST'});await refresh();if(view==='trash')await refreshTrash();setNotice({message:'“'+restored.document.title+'” restored.'});}
    catch(e){setError(e.message);}finally{actionLock.current=false;setBusy(false);}
  }
  async function editAgendaTask(task){
    if(actionLock.current)return;actionLock.current=true;setBusy(true);
    try{await flush();const loaded=await api('/api/document/'+encodeURIComponent(task.file));if(isOrg(task.file)&&task.revision&&loaded.revision!==task.revision){await refresh();throw new Error('The Org outline changed. Select the task again.');}const section=flatten(loaded.document.sections).find(s=>s.id===task.id);if(!section||(!section.status&&!task.completionId))throw new Error('This task no longer exists. Refresh the agenda.');const event=task.completionId?section.completions?.find(e=>e.id===task.completionId):null;if(task.completionId&&!event)throw new Error('This completion no longer exists. Refresh Review.');setTaskEditing({task:{...task,...section},event,loaded});}
    catch(e){setError(e.message);}finally{actionLock.current=false;setBusy(false);}
  }
  async function saveAgendaTask(values){
    if(actionLock.current)throw new Error('Please wait for the current action.');actionLock.current=true;setBusy(true);
    try{await flush();const {loaded,task}=taskEditing;const doc={...loaded.document,sections:mapSections(loaded.document.sections,task.id,s=>[{...s,...values}])};completionDates(doc,loaded.document);const saved=await api('/api/document/'+encodeURIComponent(loaded.id),{method:'PUT',body:JSON.stringify({document:doc,revision:loaded.revision})});if(state.current?.id===loaded.id){apply({...saved,document:saved.document||doc});setEpoch(n=>n+1);setEditor(null);}await refresh();setNotice({message:'Task updated.'});}
    finally{actionLock.current=false;setBusy(false);}
  }
  async function saveCompletionDate(completedOn){
    if(actionLock.current)throw new Error('Please wait for the current action.');actionLock.current=true;setBusy(true);
    try {await flush();const {loaded,task,event}=taskEditing;const doc={...loaded.document,sections:mapSections(loaded.document.sections,task.id,s=>[{...s,completions:s.completions.map(e=>e.id===event.id?{...e,completedOn}:e)}])};const saved=await api('/api/document/'+encodeURIComponent(loaded.id),{method:'PUT',body:JSON.stringify({document:doc,revision:loaded.revision})});if(state.current?.id===loaded.id){apply({...saved,document:saved.document||doc});setEpoch(n=>n+1);setEditor(null);}await refresh();setNotice({message:'Completion date updated.'});}finally{actionLock.current=false;setBusy(false);}
  }
  const taskKey=t=>JSON.stringify([t.file,t.id]);
  function selectTask(task,checked){setSelectedTasks(items=>checked?[...items.filter(t=>taskKey(t)!==taskKey(task)),{file:task.file,id:task.id,revision:task.revision}]:items.filter(t=>taskKey(t)!==taskKey(task)));}
  async function batchTasks(targetStatus){
    if(actionLock.current||!selectedTasks.length)return;actionLock.current=true;setBusy(true);
    try{
      await flush();
      const groups=[...Map.groupBy(selectedTasks,t=>t.file)].map(([id,tasks])=>({id,revision:tasks[0].revision,sectionIds:tasks.map(t=>t.id)}));
      const result=await api('/api/tasks/batch',{method:'POST',body:JSON.stringify({groups,status:targetStatus})});
      const success=new Set(result.updated.map(taskKey));setSelectedTasks(items=>items.filter(t=>!success.has(taskKey(t))));
      if(result.updated.some(t=>t.file===state.current?.id)){const refreshed=await api('/api/document/'+encodeURIComponent(state.current.id));apply(refreshed);setEpoch(n=>n+1);setEditor(null);}
      await refresh();setNotice({message:result.updated.length+' task'+(result.updated.length===1?'':'s')+(targetStatus==='DONE'?' completed. Repeating tasks have advanced to their next occurrence.':targetStatus==='CANCELLED'?' cancelled.':' reopened.')});
      if(result.errors.length)setError(result.errors.map(e=>e.id+': '+e.message).join(' '));
    }catch(e){setError(e.message);}finally{actionLock.current=false;setBusy(false);}
  }
  useEffect(()=>{setSelectedTasks([]);},[scope,query,taskFilter,view,tagFilter]);
  const figureStarts=figureOffsets(current?.document.sections||[],current?.document.body);
  const sections=current?flatten(current.document.sections):[];
  const activeLibrary=library.filter(file=>!file.archived);
  const reviewTasks=library.filter(file=>file.agenda!==false).flatMap(file=>file.tasks.map(t=>({...t,file:file.id,fileTitle:file.title,revision:file.revision,archived:file.archived})));
  const tasks=activeLibrary.filter(file=>file.agenda!==false).flatMap(file=>file.tasks.map(t=>({...t,file:file.id,fileTitle:file.title,revision:file.revision})));
  const today=localDate(), weekEnd=localDate(new Date(new Date().getFullYear(),new Date().getMonth(),new Date().getDate()+6));
  const allOpen=tasks.filter(t=>t.status&&!isClosedStatus(t.status));
  const availableTags=cleanTags(tasks.flatMap(t=>t.tags)).sort((a,b)=>a.localeCompare(b));
  const visibleTasks=tasks.filter(t=>inAgendaScope(t,scope,today) && (taskFilter==='all'||t.priority===taskFilter) && matchesTags(t,tagFilter) && (!query||[t.title,t.fileTitle,...t.tags].join(' ').toLowerCase().includes(query.toLowerCase()))).sort((a,b)=>(taskDate(a)||'9999').localeCompare(taskDate(b)||'9999')||(a.priority||'Z').localeCompare(b.priority||'Z'));
  const groups=groupTasks(scope==='done'?sortCompletedTasks(visibleTasks,doneSort):visibleTasks,today);
  const groupLabel=label=>agendaDateLabel(label,today);
  const names=new Map();
  for(const file of activeLibrary){
    const key=file.title+(isOrg(file.id)?'.org':'.borg');
    names.set(key,(names.get(key)||0)+1);
  }
  function renderFile(file,prefix=''){
    const single=locations.roots.some(r=>r.id===file.rootId&&r.kind==='file');
    const extension=isOrg(file.id)?'.org':'.borg';
    const label=names.get(file.title+extension)>1?file.relative.split('/').at(-1):file.title;
    return (
        <div key={prefix+file.id} data-document-id={file.id} className={'file-row '+(sectionDrop?.fileId===file.id&&!sectionDrop.id?'section-drop-document ':'')+(current?.id===file.id&&view==='documents'?'selected ':'')+(dragging===file.id?'dragging ':'')+(dropTarget?.id===file.id?'drop-'+dropTarget.side:'')} onContextMenu={e=>showMenu(e,file,true)} onKeyDown={e=>{if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10'))showMenu(e,file);}}>
          <button className="document-grip" aria-label={'Drag to move or reorder '+file.title} title="Drag to a folder or use the document menu" onPointerDown={e=>startDocumentDrag(e,file)}><GripVertical size={15}/></button>
          <button className="file" onPointerDown={e=>startDocumentDrag(e,file)} title={pathLabel(file.id,locations.roots)} disabled={busy} onClick={()=>openDocument(file.id)}>{file.pinned?<Pin size={16}/>:single?<FileSymlink size={17}/>:<FileText size={17}/>}<span>{label}</span>{isOrg(file.id)&&<em className="org-badge">Org</em>}{file.tasks.filter(t=>t.status&&!isClosedStatus(t.status)).length>0&&<small>{file.tasks.filter(t=>t.status&&!isClosedStatus(t.status)).length}</small>}</button><button className="file-menu-button" aria-label={'Actions for '+file.title} aria-haspopup="menu" aria-expanded={menu?.file.id===file.id} disabled={busy} onClick={e=>showMenu(e,file)}><MoreHorizontal size={18}/></button>
        </div>
  );}

  return <SettingsContext.Provider value={workspace.settings||defaultSettings}><CodeApiContext.Provider value={api}><ReferenceContext.Provider value={current?referenceMap(current.document):{}}><div className={'app '+(!sidebar?'sidebar-hidden ':'')+(topFolded?'top-folded ':'')+((workspace.settings?.compact??true)?'compact-layout':'')}>
    <aside className="sidebar">
      <div className="sidebar-brand">
        <a className="brand" href="#" onClick={e=>{e.preventDefault();setView('documents');}}><img src={appBase+'borg.svg'} alt="Borg cyborg head"/><span>borg<span className="brand-dot">.</span><small>BROWSER ORG</small></span></a>
      </div>
      <button className="search search-launcher" aria-label="Search documents" onClick={showSearch}><Search size={17}/><span>Find anything…</span></button>
      <FolderLibrary reveal={reveal} locations={locations} configure={setLocationDialog} create={options=>{setNewFolder('');setNewTitle(options);}} documents={activeLibrary} workspace={workspace} storageKey={'borg-folders:'+(config?.root||'')} renderFile={renderFile} createFolder={parentId=>setFolderEditing({parentId})} showMenu={showFolderMenu} dropTarget={dropTarget} busy={busy}/>
      <div className="sidebar-bottom">
        <div className="local-folder"><FolderOpen size={18}/><div><strong>{demo?'Temporary demo':browserLibrary?'In this browser':'On your computer'}</strong><span title={browserLibrary?'Download a ZIP before clearing site data':config?.root}>{browserLibrary?location.host:config?.root || 'Connecting…'}</span></div></div>
        {browserMode&&!demo&&<button disabled={busy} onClick={async()=>{try{await flush();await disconnect();}catch(e){setError(e.message);}}}><FolderOpen size={17}/>{browserLibrary?'Close library':'Change main folder'}</button>}
        <button onClick={()=>setHelp(true)}><HelpCircle size={17}/>A little help</button>
        <div className="library-actions">
          <button disabled={busy} aria-haspopup="dialog" onClick={()=>setTransfer('import')}><Upload size={16}/>Import</button>
          <button disabled={busy} aria-haspopup="dialog" onClick={()=>setTransfer('export')}><Download size={16}/>Export</button>
        </div>
        <div className="sidebar-foot">
          <button className={view==='trash'?'trash-link active':'trash-link'} onClick={showTrash}><Trash2 size={17}/>Trash</button>
          <button className="icon-button" aria-label="Appearance and keyboard settings" title="Settings" onClick={()=>setSettingsOpen(true)}><Settings2 size={19}/></button>
        </div>
      </div>
    </aside>
    <div className="main-shell"><div className="fixed-top">
      <header className="topbar"><button className="icon-button" aria-label="Toggle sidebar" onClick={()=>setSidebar(!sidebar)}>{sidebar?<PanelLeftClose size={20}/>:<PanelLeftOpen size={20}/>}</button>      <nav className="main-nav"><button className={view==='documents'?'active':''} onClick={()=>setView('documents')}><BookOpen size={19}/>Document</button><button className={view==='agenda'?'active':''} onClick={async()=>{try{await flush();await refreshRoots();await refresh();setView('agenda');setQuery('');}catch{}}}><CalendarDays size={19}/>Agenda<span>{allOpen.length}</span></button><button className={view==='review'?'active':''} onClick={async()=>{try{await flush();await refresh();setView('review');setQuery('');}catch(e){setError(e.message);}}}><BarChart3 size={19}/>Review</button><button className={view==='templates'?'active':''} onClick={async()=>{try{await flush();await refresh();setView('templates');setQuery('');}catch(e){setError(e.message);}}}><FileText size={19}/>Templates</button><ArchiveNavigation documents={library} currentId={view==='documents'?current?.id:null} active={view==='archive'} busy={busy} onView={async()=>{try{await flush();await refresh();setView('archive');setQuery('');}catch(e){setError(e.message);}}} onOpen={openDocument} onActions={showMenu}/></nav><div className="breadcrumbs">Viewer <ChevronRight size={14}/><span>{view==='agenda'?'Agenda':view==='review'?'Review':view==='trash'?'Trash':view==='archive'?'Archive':view==='templates'?'Templates':current?.document.title || 'Documents'}</span></div><span className={'save-status '+(status.includes('Conflict')||status==='Not saved'?'warning':'')} role="status">{status==='Saved locally'&&<Check size={15}/>} {status==='Saved locally'&&demo?'In memory':status==='Saved locally'&&browserLibrary?'Saved in browser':status}</span><button className="quick-task-launch" aria-label="Quick todo" disabled={busy||!config} title="Quick todo (Ctrl/Cmd+Shift+Enter)" aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter" onClick={()=>setQuickOpen(true)}><Zap size={17}/><span>Quick todo</span></button>
        <a className="icon-button github-link" href={repositoryURL} target="_blank" rel="noopener noreferrer" aria-label="GitHub – Borg repository (opens in a new tab)" title="Star on GitHub">
          <Github size={18} strokeWidth={1.8} aria-hidden="true"/>
        </a>
        <button className="icon-button fold-top" aria-label={topFolded?"Expand top bars":"Collapse top bars"} aria-expanded={!topFolded} onClick={()=>setTopFolded(v=>!v)}>{topFolded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}</button></header>{view==='documents'&&!current?.document.archived&&!current?.raw&&!topFolded&&<Toolbar org={isOrg(current?.id)} editor={busy?null:editor} upload={upload} onError={setError} documents={library} workspace={workspace} loadDocument={loadLinkDocument}/>}</div>
      {error&&<div className="error-banner" role="alert"><span>{error}</span>
        {dirty.current&&<>
          <button onClick={()=>reviewFile()}>Review changes</button>
          <button onClick={()=>current.raw?downloadBlob('recovered-'+current.id.split('/').at(-1),new Blob([current.source],{type:'text/plain'})):download('recovered-'+borgFilename(current.id),current.document)}>Download edits</button>
          <button onClick={()=>flush().then(()=>setError('')).catch(()=>{})}>Retry save</button>
        </>}
        <button aria-label="Dismiss message" onClick={()=>setError('')}><X size={17}/></button>
      </div>}
      {drafts.length>0&&<div className="notice-banner" role="status"><span>Unsaved local drafts</span>{drafts.map(d=><button key={d.id} onClick={()=>reviewFile(false,d.id)}>{d.title}</button>)}</div>}
      {fileErrors.length>0&&<div className="error-banner">{fileErrors.map(e=>e.id).join(', ')} could not be opened. The original files are untouched.</div>}
      {notice&&<div className="notice-banner" role="status"><span>{notice.message}</span>{notice.historyId&&<button onClick={()=>reviewFile(true,notice.historyId)}>Version history</button>}{notice.taskLink&&<button disabled={busy} onClick={()=>openDocument(notice.taskLink.file,notice.taskLink.id)}>Open task</button>}{notice.moveUndo&&<button disabled={busy} title="Undo move (Ctrl+Z)" onClick={()=>undoSectionMove(notice.moveUndo)}>Undo move</button>}{notice.folderUndo&&workspace.revision===notice.folderUndo.revision&&<button disabled={busy} onClick={undoFolderRemoval}>Undo</button>}{notice.trashId&&<button disabled={busy} onClick={()=>restoreDocument(notice.trashId)}>Undo</button>}<button aria-label="Dismiss notification" onClick={()=>setNotice(null)}><X size={16}/></button></div>}
      {view!=='documents'&&<label className="view-search"><Search size={16}/><input placeholder="Filter this view…" aria-label="Filter current view" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="Clear filter" onClick={()=>setQuery('')}><X size={14}/></button>}</label>}
      {view==='templates'?<TemplatesPage templates={workspace.templates||[]} query={query} busy={busy} save={templates=>saveArrangement({...workspace,templates},true)}/>:view==='archive'?<ArchiveView documents={library} query={query} open={openDocument} action={documentAction} busy={busy}/>:view==='review'?<Review tasks={reviewTasks} library={library} query={query} onOpen={openDocument} onEdit={editAgendaTask} busy={busy}/>:view==='trash'?<TrashView entries={trash} errors={trashErrors} restore={restoreDocument} remove={setDeleting} busy={busy} loading={trashLoading} query={query}/>:view==='documents' ? <>

        {current?.document.archived?<ArchivedDocument key={current.id+':'+epoch} loaded={current} action={documentAction} navigate={openDocument} download={()=>download(current.id.replaceAll('/','-'),current.document)}/>:current?<div className="document-layout"><main className="document" inert={busy?true:undefined} key={current.id+':'+epoch}>
          <FileBar file={current} roots={locations.roots} toggle={toggleSource} review={reviewFile}/>
          {current.raw?<textarea className="org-source" aria-label="Org source" spellCheck={false} value={current.source} onChange={e=>sourceChanged(e.target.value)}/>:<>
          <div className="document-heading-row"><DocumentTitle value={current.document.title} onChange={title=>change(doc=>({...doc,title}))} onEnter={()=>introduction.current?.querySelector('.writing-area')?.focus()}/>
            <button className="document-add" aria-label="Add section" title="Add section · right-click for templates" onClick={()=>addSections(null)} onContextMenu={e=>showTemplates(e)}><Plus size={20}/></button>
          <DismissibleDetails className="document-options"><summary aria-label="Document options" title="Document options"><MoreHorizontal size={22}/></summary><div className="document-options-menu"><small>{pathLabel(current.id,locations.roots)}</small>
            <button onClick={e=>{e.currentTarget.closest('details').open=false;saveAs(isOrg(current.id)?'borg':'org');}}><FileText size={17}/>{isOrg(current.id)?'Save as Borg…':'Save as Org…'}</button>
            <button onClick={e=>{e.currentTarget.closest('details').open=false;reviewFile(true);}}><Undo2 size={17}/>Version history</button>
            <small>{sections.length} sections · {sections.filter(s=>s.status&&!isClosedStatus(s.status)).length} open tasks</small><button onClick={e=>{e.currentTarget.closest('details').open=false;const collapse=sections.some(s=>!s.collapsed);change(doc=>{const walk=items=>items.map(s=>({...s,collapsed:collapse,children:walk(s.children)}));return {...doc,sections:walk(doc.sections)};});}}><ChevronsUpDown size={17}/>Fold / unfold all</button><button onClick={e=>{e.currentTarget.closest('details').open=false;showTemplates(e);}}><Plus size={17}/>Add from template…</button><button onClick={e=>{e.currentTarget.closest('details').open=false;documentAction('pdf',current);}}><Download size={17}/>Export PDF…</button><button onClick={e=>{e.currentTarget.closest('details').open=false;download(borgFilename(current.id),current.document);}}><Download size={17}/>Download .borg</button><button onClick={e=>{e.currentTarget.closest('details').open=false;documentAction('org',current);}}><Download size={17}/>Download .org</button></div></DismissibleDetails></div>
          <OrgDocumentContext.Provider value={isOrg(current.id)}>
            <div className="document-introduction" ref={introduction} data-empty={!current.document.body}>
              <RichEditor body={current.document.body||emptyBody()} label="Document introduction" onChange={updateIntroduction} onActive={setEditor} upload={upload} onError={setError} onNavigate={openDocument}/>
            </div>
            <div className="section-list">{current.document.sections.map(s=><Section key={s.id} section={s} depth={0} update={updateSection} change={change} active={setEditor} upload={upload} onError={setError} restructure={restructure} onMove={openSectionMove} onDrag={startSectionDrag} dragId={sectionDragging} drop={sectionDrop} options={id=>structureOptions(current.document,id)} onSave={flush} onAdd={addSections} onTemplates={showTemplates} figureStarts={figureStarts} onNavigate={openDocument}/>)}</div>
          </OrgDocumentContext.Provider>

          {canUndoStructure() && <button className="undo-structure" disabled={busy} title="Ctrl+Z" onClick={undoStructure}><Undo2 size={16}/>{undo.moveToken?'Undo section move':'Undo section change'}</button>}
          </>}
          <footer className="document-footer"><img src={appBase+'borg.svg'} alt=""/>A collective for your thoughts.</footer>
        </main><aside className="outline"><h3>ON THIS PAGE</h3>{sections.map(s=><button key={s.id} className={'outline-status-'+s.status+(s.status&&!isClosedStatus(s.status)?' outline-open':'')} aria-label={(s.title||'Untitled')+(s.status?' — '+s.status:'')} style={{paddingLeft:12+Math.min(s.depth,4)*12}} onClick={()=>{ change(doc=>{ let f=locate(doc.sections,s.id); while(f?.parent) { f.parent.collapsed=false;f=locate(doc.sections,f.parent.id); } return doc; });setTimeout(()=>document.getElementById('section-'+s.id)?.scrollIntoView({behavior:'smooth',block:'center'}),40);}}>{s.status==='CANCELLED'?<X size={12} aria-hidden="true"/>:s.status==='DONE'?<Check size={12} aria-hidden="true"/>:s.status?<Circle size={12} aria-hidden="true"/>:<span className="outline-dot"/>}<span className="outline-item-text"><span className="outline-label">{s.title||'Untitled'}</span>{s.status&&<span className="outline-task-status">{s.status}</span>}</span></button>)}</aside></div>:<main className="empty"><BookOpen size={40}/><h1>Your next idea starts here.</h1><button className="primary" onClick={()=>{setNewFolder('');setNewTitle('');}}>Create a document</button></main>}
      </>:<main className="agenda"><div className="agenda-heading"><div><div className="eyebrow">A LITTLE CLARITY</div><h1>Your agenda<span>.</span></h1><p>What’s next, all in one place.</p></div><span className="today-label"><CalendarDays size={19}/>{new Date().toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</span></div>
        <div className="stats"><div><span>Open tasks</span><strong>{allOpen.length}</strong></div><div><span>Due today</span><strong>{allOpen.filter(t=>t.deadline===today).length}</strong></div><div><span>Overdue</span><strong className={allOpen.some(t=>t.deadline&&t.deadline<today)?'overdue':''}>{allOpen.filter(t=>t.deadline&&t.deadline<today).length}</strong></div><div><span>Completed</span><strong>{tasks.filter(t=>t.status==='DONE').length}</strong></div><div><span>Cancelled</span><strong>{tasks.filter(t=>t.status==='CANCELLED').length}</strong></div></div>
        <div className="agenda-filters"><div className="tabs">{[['today','Today'],['week','Next 7 days'],['fortnight','Next fortnight'],['month','This month'],['all','All tasks'],['unscheduled','No date'],['done','Done / cancelled']].map(([id,label])=><button key={id} aria-pressed={scope===id} onClick={()=>setScope(id)}>{label}</button>)}</div><div className="agenda-sort-controls">{scope==='done'&&<label>Sort<select aria-label="Sort closed tasks" value={doneSort} onChange={e=>chooseDoneSort(e.target.value)}>{completedTaskSorts.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}<select aria-label="Filter by priority" value={taskFilter} onChange={e=>setTaskFilter(e.target.value)}><option value="all">All priorities</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select></div></div>
        <div className="agenda-tag-filter"><DismissibleDetails><summary><Tags size={16}/>{tagFilter.length?tagFilter.length+' tags selected':'All tags'}</summary><div className="tag-filter-options"><p>Match any selected tag</p>{availableTags.length?availableTags.map(tag=><label key={tag}><input type="checkbox" checked={tagFilter.includes(tag)} onChange={e=>setTagFilter(old=>e.target.checked?[...old,tag]:old.filter(t=>t!==tag))}/><TagPills tags={[tag]}/></label>):<p>No tags yet.</p>}</div></DismissibleDetails>{tagFilter.length>0&&<><TagPills tags={tagFilter}/><button onClick={()=>setTagFilter([])}>Clear tags</button></>}</div>
        <AgendaTimeline tasks={visibleTasks} scope={scope} today={today}/>{scope!=='done'&&<div className="agenda-legend" aria-label="Task date colours"><span className="legend-overdue">Missed deadline</span><span className="legend-today">Today</span><span className="legend-soon">Due or scheduled within 7 days</span>{['week','fortnight','month','all'].includes(scope)&&<span className="legend-weekend">Weekend</span>}</div>}
        <div className="batch-toolbar"><label><input type="checkbox" aria-label="Select all visible tasks" disabled={busy||!visibleTasks.length} checked={visibleTasks.length>0&&visibleTasks.every(t=>selectedTasks.some(s=>taskKey(s)===taskKey(t)))} ref={el=>{if(el)el.indeterminate=visibleTasks.some(t=>selectedTasks.some(s=>taskKey(s)===taskKey(t)))&&!visibleTasks.every(t=>selectedTasks.some(s=>taskKey(s)===taskKey(t)));}} onChange={e=>setSelectedTasks(e.target.checked?visibleTasks.map(t=>({file:t.file,id:t.id,revision:t.revision})):[])}/>Select all</label><span>{selectedTasks.length?selectedTasks.length+' selected':visibleTasks.length+' tasks'}</span>{selectedTasks.length>0&&<><button className="batch-clear" disabled={busy} onClick={()=>setSelectedTasks([])}>Clear</button>{scope!=='done'&&<button disabled={busy} onClick={()=>batchTasks('CANCELLED')}><X size={16}/>Cancel selected</button>}<button className="primary" disabled={busy} onClick={()=>batchTasks(scope==='done'?'TODO':'DONE')}><CheckCheck size={17}/>{busy?'Saving…':scope==='done'?'Reopen selected':'Mark done'}</button></>}</div>
        {[...groups].map(([label,items])=><section className="agenda-group" key={label} tabIndex={-1} data-agenda-date={label==='Today'?today:/^\d{4}-\d{2}-\d{2}$/.test(label)?label:undefined}><h2 className={label==='Missed deadlines'?'overdue':''}>{groupLabel(label)}<span>{items.length}</span></h2>{items.map(t=><div className={'task-row timing-'+taskTone(t,today,weekEnd)+' '+(selectedTasks.some(s=>taskKey(s)===taskKey(t))?'task-selected':'')} key={taskKey(t)} tabIndex={-1} data-task-file={t.file} data-task-id={t.id}><input className="task-select" type="checkbox" aria-label={'Select task '+t.title} disabled={busy} checked={selectedTasks.some(s=>taskKey(s)===taskKey(t))} onChange={e=>selectTask(t,e.target.checked)}/><button className="task-name" onClick={()=>openDocument(t.file,t.id)}><strong className={isClosedStatus(t.status)?'done-text':''}>{t.title}</strong><span><FileText size={13}/>{t.fileTitle}<TagPills tags={t.tags}/><RepeatBadge repeat={t.repeat}/></span></button>{t.priority&&<span className={'priority priority-'+t.priority}>{t.priority}</span>}<span className={'status-badge status-'+t.status}>{t.status}</span><button className="task-dates" aria-label={'Edit dates and details for '+t.title} title="Edit task" disabled={busy} onClick={()=>editAgendaTask(t)}><CompletionStamp task={t}/>{t.deadline&&<span>{t.deadline===today?'Due today':'Due '+prettyDate(t.deadline)}</span>}{t.scheduled&&<small>{t.scheduled===today?'Scheduled today':'Scheduled '+prettyDate(t.scheduled)}</small>}{!t.deadline&&!t.scheduled&&!closedDate(t)&&<span>Add dates</span>}<Settings2 size={15}/></button></div>)}</section>)}
        {!visibleTasks.length&&<div className="empty agenda-empty"><CheckCheck size={38}/><h2>The collective can take a breather.</h2><p>No tasks in this view. Add a TODO to any section to get started.</p></div>}
      </main>}
    </div>
    {sectionDragging&&<div className="section-drag-hint" role="status">{sectionDrop?.label||"Drop above, below or inside a heading, or onto a document. Esc cancels."}</div>}
    {templateMenu&&<TemplateMenu menu={templateMenu} templates={workspace.templates||[]} close={()=>setTemplateMenu(null)} choose={template=>{setUsingTemplate({...templateMenu,template});setTemplateMenu(null);}} manage={()=>{setTemplateMenu(null);setView('templates');setQuery('');}}/>}
    {usingTemplate&&<UseTemplateDialog template={usingTemplate.template} parentDepth={usingTemplate.depth} close={()=>setUsingTemplate(null)} insert={(template,values)=>{if(state.current?.id!==usingTemplate.fileId)throw new Error('The destination document has changed. Open its template menu again.');addSections(usingTemplate.parentId,instantiateTemplate(template,values,{parentDepth:usingTemplate.depth}));}}/>}
    {movingSection&&<MoveSectionDialog {...movingSection} documents={activeLibrary.filter(d=>d.id===movingSection.source.id||(!isOrg(movingSection.source.id)&&!splitDocumentId(movingSection.source.id)?.rootId&&!d.rootId&&!isOrg(d.id)))} workspace={workspace} load={loadMoveDocument} close={()=>setMovingSection(null)} save={saveSectionMove}/>}
    {quickOpen&&<QuickTaskDialog documents={activeLibrary} workspace={workspace} values={quickValues} setValues={setQuickValues} close={()=>setQuickOpen(false)} save={captureQuickTask}/>}
    {searching&&<SearchDialog api={api} close={()=>setSearching(false)} open={openDocument}/>}
    {exporting&&<DocumentExport loaded={exporting} close={()=>setExporting(null)}/>}
    {deleting&&<DeleteDocumentDialog entry={deleting} close={()=>setDeleting(null)} remove={permanentlyDelete}/>}
    {folderMenu&&<DocumentMenu menu={folderMenu} folderActions action={folderAction} close={focus=>{if(focus)folderMenu.target?.focus();setFolderMenu(null);}}/>}
    {menu&&<DocumentMenu menu={menu} close={closeMenu} action={documentAction}/>}
    {taskEditing&&(taskEditing.event?<CompletionDateDialog task={taskEditing.task} event={taskEditing.event} close={()=>setTaskEditing(null)} save={saveCompletionDate}/>:<AgendaTaskDialog task={taskEditing.task} close={()=>setTaskEditing(null)} save={saveAgendaTask}/>)}
    <LinkPreview loadDocument={loadLinkDocument} onNavigate={openDocument}/>
    {folderEditing&&<FolderDialog {...folderEditing} folders={workspace.folders||[]} close={()=>setFolderEditing(null)} save={saveFolder} remove={removeFolder}/>}
    {movingFile&&<MoveDocumentDialog {...movingFile} locations={locations} workspace={workspace} close={()=>setMovingFile(null)} save={placeDocument}/>}
    {renaming&&<RenameDialog file={renaming} close={()=>setRenaming(null)} save={renameDocument}/>}
    {transfer==='import'&&<ImportDialog close={()=>setTransfer(null)} importZip={importZip}/>}
    {transfer==='export'&&<LibraryExportDialog close={()=>setTransfer(null)} download={downloadLibrary} busy={busy}/>}
    {locationDialog&&<LocationDialog root={locationDialog} picker={!!pickRoot} close={()=>setLocationDialog(null)} save={manageLocation}/>}
    {newTitle!==null&&<NewFileDialog initial={newTitle} locations={locations} virtual={!!newFolder} close={()=>{setNewTitle(null);setNewFolder('');}} create={createDocument}/>}
    {recovery&&<RecoveryDialog {...recovery} loadVersion={key=>post(historyPath(recovery.id),{key})} onApply={applyRecovery} onDisk={()=>finishReview(recovery.disk)} onCopy={copyRecovery} onClose={()=>{setRecovery(null);if(dirty.current)timer.current.schedule();}}/>}
    {help&&<div className="modal-backdrop" onClick={()=>setHelp(false)}><div className="modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="Close help" onClick={()=>setHelp(false)}><X/></button><img src={appBase+'borg.svg'} width="56" alt=""/><h2 id="help-title">Welcome to Borg.</h2>
      <p className="app-version">
        <span>Borg {config?.version||""}
          {browserMode&&<small className="workspace-credit">Created by <a href={authorURL} target="_blank" rel="noopener noreferrer">Christopher E. Mower</a></small>}
        </span>
        {browserMode&&document.documentElement.dataset.borgPage==='open'&&<a className="report-issue" href="/#home" target="_blank" rel="noopener noreferrer">
          Homepage <ArrowUpRight size={15} aria-hidden="true"/>
        </a>}
        <a className="report-issue" href={reportIssueURL} target="_blank" rel="noopener noreferrer">
          Report an issue <ArrowUpRight size={15} aria-hidden="true"/>
        </a>
      </p>
      <p>Your familiar outline, with a little more space to think.</p><h3>Write, organise, repeat.</h3><p>Click a heading to rename it. Fold sections with the chevron. Use the sliders beside a heading for task status, dates, tags, and priority. Move, nest, or delete sections from that panel.</p><h3>Give ideas room to move.</h3><p>Drag a heading’s dotted handle above, below, or into another heading. The middle of a heading nests the section inside it. Drop onto a document in the sidebar to move it there. The Move section button opens a searchable outline for precise placement. All subsections move together; Ctrl/Cmd+Z or Undo move restores the previous location, including moves between documents. The arrow buttons move among siblings.</p><h3>Pictures belong here, too.</h3><p>Paste a screenshot or use “Copy image” on a website, then paste into a section. You can also drop an image file. Click it and drag a corner, or enter a width. Add an optional caption to display Figure 1, Figure 2, and so on. Use the alignment icons for text or a selected image. Use the colour and highlighter icons on selected text. Insert tables and LaTeX equations from the toolbar. Click a table cell to show row and column controls below it, or right-click a cell for the table menu. Use Edit table beside its caption to change the caption or merge/split cells; Done closes the options. Use Shading or the right-click Cell shading menu to colour selected cells, rows, columns, or a whole table. No shading clears the fill, including on header cells. Table changes save automatically and can be undone from the editor toolbar. The link button can link to a website, document, section, figure, table, or equation. {!demo&&'Images stay in the local assets folder.'}</p><h3>Catch a quick thought.</h3><p>Use Quick todo in the top bar, or Ctrl/Cmd+Shift+Enter while Borg is open. Choose a document or leave it as Quick to collect it in the inbox. Optional details include dates, priority, tags, repeats, and notes. Tasks appear in Agenda; “Open task” jumps to the new heading.</p><h3>A few familiar shortcuts</h3><p><kbd>Ctrl B</kbd> bold · <kbd>Ctrl I</kbd> italic · <kbd>Ctrl K</kbd> link · <kbd>Ctrl S</kbd> save · <kbd>Ctrl Z</kbd> undo edits or the last section change or move · <kbd>Ctrl ;</kbd> insert today’s timestamp. The timestamp toolbar button lets you choose another date and optional time; click an existing timestamp to edit it. Use the Checklist toolbar button, or type <code>- [ ] </code> followed by your item text for checkboxes. Type <code>- </code> followed by text for a list or <code>&gt; </code> for a quote.</p>{demo?<><h3>Trying the demo</h3><p>This library lives in memory. Choose Export → Download library ZIP before leaving to keep your edits.</p></>:browserLibrary?<><h3>Your browser library</h3><p>Edits save in this browser on {location.host}. Import copies your notes here and leaves the originals unchanged. Use Export → Download library ZIP regularly to keep your notes and images outside the browser. Clearing site data or ending a private session can erase the library.</p></>:<><h3>Keep the collective current.</h3><p>To update an installed copy, wait for “Saved locally”, close your Borg browser tabs, then download and rerun the latest Assimilate installer. It detects the installed version and keeps your document folder. Repeat this on each laptop; installing an update does not sync your notes.</p><h3>Your files, your computer.</h3><p className="folder-path">{config?.root}</p><p>Changes save automatically. Borg retains the last 20 saved versions of each document in <code>.history</code>. Create nested folders with the folder button beside DOCUMENTS. Drag documents into folders, or use Move to folder in a document’s menu. Archive document in a document’s menu keeps a read-only copy in Archive and removes its tasks from Agenda. The arrow beside Archive opens a searchable list of archived documents; right-click an entry for its actions. Restore it to edit again. Completed work remains available in Review. Choose Export → Download library ZIP to save active and archived documents, images, folders, order, and pins. Use Import to open that ZIP on the other laptop. Trash, version history, and code runtime settings stay on this computer. Export a PDF from the document header or its menu; folded sections are included. Individual .borg downloads contain the document only.</p><p>For an installed copy, rerun Assimilate to choose a different document folder. When running from source, launch with <code>-DataDir "D:\Notes"</code> or set <code>BORG_HOME</code> before starting the server. Restart Borg after changing folders.</p></>}<button className="primary" onClick={()=>setHelp(false)}>Make yourself at home</button></div></div>}
  {settingsOpen&&<SettingsDialog settings={workspace.settings} close={()=>setSettingsOpen(false)} save={settings=>saveArrangement({...workspace,settings},true)}/>}</div></ReferenceContext.Provider></CodeApiContext.Provider></SettingsContext.Provider>;
}

function Section({section:s,depth,update,change,active,upload,onError,restructure,onMove,onDrag,dragId,drop,options,onSave,onAdd,onTemplates,figureStarts,onNavigate}) {
  const [properties,setProperties]=useState(false), [saving,setSaving]=useState(false);
  const available=options(s.id);
  async function saveAndClose() {
    setSaving(true);
    try { await onSave(); setProperties(false); }
    catch(error) { onError(error.message); }
    finally { setSaving(false); }
  }
  return <section data-section-id={s.id} id={'section-'+s.id} className={'outline-section depth-'+Math.min(depth,3)+(s.collapsed?' folded':'')+(dragId===s.id?' section-dragging':'')+(drop?.id===s.id?' section-drop-'+drop.position:'')}>
    <div className={'section-heading heading-status-'+s.status}><button className="section-drag-handle" aria-label={"Drag section "+s.title} title="Drag to move; Enter opens Move section" onPointerDown={e=>onDrag(e,s.id)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onMove(s.id);}}}><GripVertical size={15}/></button><button className="fold-button" aria-label={(s.collapsed?'Expand ':'Collapse ')+s.title} aria-expanded={!s.collapsed} onClick={()=>update(s.id,{collapsed:!s.collapsed})}>{s.collapsed?<ChevronRight size={20}/>:<ChevronDown size={20}/>}</button>
      {s.status&&<button className={'status-badge status-'+s.status} title={isClosedStatus(s.status)?'Reopen task':'Mark task done; open task properties to cancel'} onClick={()=>update(s.id,{status:isClosedStatus(s.status)?'TODO':'DONE'})}>{s.status}</button>}
      {s.priority&&<span className={'priority priority-'+s.priority}>{s.priority}</span>}<RepeatBadge repeat={s.repeat}/>
      <SectionHeading value={s.title} className={isClosedStatus(s.status)?'done-text':''} onChange={title=>update(s.id,{title})}/>
      {s.deadline&&<span className={'section-deadline '+(s.deadline<localDate()&&!isClosedStatus(s.status)?'overdue':'')} title={'Deadline '+s.deadline}><CalendarDays size={13}/>{prettyDate(s.deadline)}</span>}
      <div className="section-actions"><button className="section-step" disabled={!available.up} aria-label={"Move up "+s.title} title="Move up" onClick={()=>restructure(s.id,"up")}><ArrowUp size={15}/></button><button className="section-step" disabled={!available.down} aria-label={"Move down "+s.title} title="Move down" onClick={()=>restructure(s.id,"down")}><ArrowDown size={15}/></button><button aria-label={"Move section "+s.title} title="Move section…" onClick={()=>onMove(s.id)}><Move size={16}/></button><button aria-label={'Add subsection to '+s.title} title="Add subsection · right-click for templates" disabled={depth>=15} onClick={()=>onAdd(s.id)} onContextMenu={e=>onTemplates(e,s.id,depth)}><Plus size={17}/></button><button aria-label={'Properties for '+s.title} title="Task and section properties" aria-expanded={properties} onClick={()=>setProperties(!properties)}><Settings2 size={17}/></button><button className="section-delete" aria-label={"Delete section "+s.title} title="Delete section (Ctrl+Z to undo)" onClick={()=>restructure(s.id,"delete")}><Trash2 size={15}/></button></div>
    </div>
    <CompletionStamp task={s} className="section-completion"/>
    {cleanTags(s.tags).length>0&&<div className="section-tags"><TagPills tags={s.tags}/></div>}
    {properties&&<div className="properties" aria-busy={saving}><div className="property-grid"><label>Status<select value={s.status} onChange={e=>update(s.id,{status:e.target.value})}><option value="">Note</option>{taskStatuses.map(v=><option key={v}>{v}</option>)}</select></label><label>Priority<select value={s.priority} onChange={e=>update(s.id,{priority:e.target.value})}><option value="">None</option><option value="A">A · High</option><option value="B">B · Medium</option><option value="C">C · Low</option></select></label><label>Deadline<input type="date" value={s.deadline} onChange={e=>update(s.id,{deadline:e.target.value})}/></label><label>Scheduled<input type="date" value={s.scheduled} onChange={e=>update(s.id,{scheduled:e.target.value})}/></label></div>{isClosedStatus(s.status)&&<label className="completion-date-field">{closedDateLabel(s)}<input type="date" aria-label={closedDateLabel(s)} value={closedDate(s)} onChange={e=>update(s.id,{[closedDateField(s)]:e.target.value})}/><small>Leave blank if the date is unknown.</small></label>}{s.status&&<RepeatFields value={s.repeat} onChange={repeat=>update(s.id,{repeat})}/>}<label className="tags-input">Tags <input placeholder="work, ideas, personal" value={s.tags.join(', ')} onChange={e=>update(s.id,{tags:e.target.value.split(',').slice(0,30).map(t=>t.trim().slice(0,100))})}/></label><div className="structure-actions"><button disabled={!available.up} onClick={()=>restructure(s.id,'up')}><ArrowUp size={15}/>Move up</button><button disabled={!available.down} onClick={()=>restructure(s.id,'down')}><ArrowDown size={15}/>Move down</button><button disabled={!available.indent} onClick={()=>restructure(s.id,'indent')}><IndentIncrease size={15}/>Nest</button><button disabled={!depth} onClick={()=>restructure(s.id,'outdent')}><IndentDecrease size={15}/>Unnest</button><button onClick={()=>onMove(s.id)}><Move size={15}/>Move to…</button><button className="danger" onClick={()=>restructure(s.id,'delete')}><Trash2 size={15}/>Delete</button></div><div className="properties-footer"><button className="primary save-properties" disabled={saving} onClick={saveAndClose}><Check size={16}/>{saving ? 'Saving…' : 'Save & close'}</button></div></div>}
    <CompletionHistory task={s}/>
    {!s.collapsed&&<div className="section-body"><RichEditor figureOffset={figureStarts[s.id]||0} onNavigate={onNavigate} body={s.body} label={(s.title||'Section')+' content'} onChange={body=>update(s.id,{body})} onActive={active} upload={upload} onError={onError}/>{s.children.length>0&&<div className="nested-sections">{s.children.map(child=><Section key={child.id} section={child} depth={depth+1} update={update} change={change} active={active} upload={upload} onError={onError} restructure={restructure} onMove={onMove} onDrag={onDrag} dragId={dragId} drop={drop} options={options} onSave={onSave} onAdd={onAdd} onTemplates={onTemplates} figureStarts={figureStarts} onNavigate={onNavigate}/>)}</div>}</div>}
  </section>;
}

if(import.meta.env.MODE==='web')import('./browser/start.jsx').then(({start})=>start(App));
else createRoot(document.getElementById('root')).render(<App/>);
