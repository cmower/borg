import { randomUUID } from 'node:crypto';
import { section, validateDocument, flatten } from './model.mjs';

const invalid = message => Object.assign(new Error(message), {status:400});

// Capture reads the latest document inside the same queue as ordinary saves.
// The client keeps its UUID on retry, so a lost response cannot add a second task.
export function captureTask(store, input) {
  return store.serial(async () => {
    if (!input || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.captureId || '')) throw invalid('Invalid capture ID.');
    if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 500) throw invalid('Give your task a name (up to 500 characters).');
    if (input.documentId != null && typeof input.documentId !== 'string') throw invalid('Choose a document.');
    const notes = input.notes ?? '';
    if (typeof notes !== 'string' || notes.length > 20000) throw invalid('Notes must be at most 20,000 characters.');
    const task = section(input.title.trim(), {
      id:input.captureId, status:'TODO', priority:input.priority ?? '',
      deadline:input.deadline ?? '', scheduled:input.scheduled ?? '',
      tags:input.tags ?? [], repeat:input.repeat ?? null,
      body:{type:'doc',content:notes.split(/\r?\n/).map(text => ({type:'paragraph',...(text ? {content:[{type:'text',text}]} : {})}))},
    });
    const fresh = {format:'borg',version:1,title:'Quick',quickInbox:true,sections:[task]};
    validateDocument(fresh);
    let loaded;
    if (input.documentId) loaded = await store.read(input.documentId);
    else {
      const {documents} = await store.list();
      const inbox = documents.filter(d=>!d.rootId&&d.quickInbox&&!d.archived).sort((a,b)=>a.id.localeCompare(b.id))[0];
      if (inbox) loaded = await store.read(inbox.id);
    }
    if (loaded) {
      if (!flatten(loaded.document.sections).some(s=>s.id===task.id)) {
        loaded.document.sections.push(task);
        const saved = await store.saveUnlocked(loaded.id,loaded.document,loaded.revision);
        if(saved.source!==undefined)return {...saved,sectionId:saved.document.sections.at(-1)?.id};
        loaded.revision = saved.revision;
      }
    } else {
      // Do not claim or overwrite a user's pre-existing quick.borg file.
      const id = 'quick-' + randomUUID() + '.borg';
      loaded = {...await store.saveUnlocked(id,fresh,null),document:fresh};
    }
    return {...loaded,sectionId:task.id};
  });
}
