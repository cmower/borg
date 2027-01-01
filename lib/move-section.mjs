import {randomUUID} from 'node:crypto';
import {flatten} from './model.mjs';
import {findSection,sectionIds,relocateSection} from './section-tree.mjs';
import {referenceTargets,visitBody,visitDocumentBodies} from './references.mjs';
import {linkedTarget,documentHref} from './links.mjs';
import {commitDocuments} from './document-transaction.mjs';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
export function moveSection(store,input) {
  return store.serial(async()=>{
    if(!input||!['sourceId','sourceRevision','destinationId','destinationRevision','sectionId','targetId','position'].every(k=>typeof input[k]==='string'))fail('Invalid section move.');
    if(process.platform==='win32'&&input.sourceId!==input.destinationId&&input.sourceId.toLowerCase()===input.destinationId.toLowerCase())fail('Choose the document using its original filename.');
    if([input.sourceId,input.destinationId].some(id=>!id.endsWith('.borg')||id.startsWith('@')))fail('Move sections between documents in your main Borg library only.');
    const source=await store.read(input.sourceId),same=input.sourceId===input.destinationId;
    const destination=same?source:await store.read(input.destinationId);
    if(source.revision!==input.sourceRevision||destination.revision!==input.destinationRevision)fail('A document changed elsewhere. Close this window, reload and try again.',409);
    if(source.document.archived||destination.document.archived)fail('Archived documents are read-only. Restore them before moving sections.',409);
    const originals=new Map([[source.id,structuredClone(source)],[destination.id,structuredClone(destination)]]);
    const original=findSection(source.document.sections,input.sectionId)?.section;
    if(!original)fail('The section no longer exists.',409);
    const movedIds=new Set(sectionIds(original));
    const targets=referenceTargets({sections:[original]}).filter(t=>t.targetId);
    const targetSections=new Map(targets.map(t=>[t.targetId,t.sectionId]));
    const moved=relocateSection(source.document,input.sectionId,destination.document,input.targetId,input.position);
    const idMap=new Map(),targetMap=new Map();
    if(!same) {
      // Imported copies may share IDs; give only colliding moved objects new IDs.
      const existingIds=new Set(flatten(originals.get(destination.id).document.sections).map(s=>s.id));
      for(const section of flatten([moved])){if(existingIds.has(section.id)){const id=randomUUID();idMap.set(section.id,id);section.id=id;}existingIds.add(section.id);}
      const existingTargets=new Set(referenceTargets(originals.get(destination.id).document).map(t=>t.targetId).filter(Boolean));
      for(const section of flatten([moved]))visitBody(section.body,node=>{const id=node.attrs?.referenceId;if(!id)return;if(existingTargets.has(id)){const next=randomUUID();targetMap.set(id,next);node.attrs.referenceId=next;}existingTargets.add(node.attrs.referenceId);});
    }
    const changed=new Map([[destination.id,destination],[source.id,source]]);
    const warnings=[];
    if(!same) {
      const list=await store.list();warnings.push(...list.errors.filter(e=>e.id.endsWith('.borg')).map(e=>e.id));
      for(const file of list.documents) {
        if(!file.id.endsWith('.borg')||file.id.startsWith('@'))continue;
        if(file.archived){warnings.push(file.id);continue;}
        const loaded=changed.get(file.id)||await store.read(file.id),before=changed.has(file.id)?null:structuredClone(loaded);let updated=false;
        visitDocumentBodies(loaded.document,body=>visitBody(body,node=>{
          for(const mark of node.marks||[]) {
            const link=mark.type==='link'&&linkedTarget(mark.attrs?.href);if(!link||link.id!==source.id)continue;
            // A block target takes precedence over its containing section.
            const follows=link.targetId?targetSections.has(link.targetId):movedIds.has(link.sectionId);
            if(!follows)continue;
            const sectionId=link.targetId?targetSections.get(link.targetId):link.sectionId;
            mark.attrs.href=documentHref(destination.id,idMap.get(sectionId)||sectionId,targetMap.get(link.targetId)||link.targetId);updated=true;
          }
        }));
        if(updated&&!changed.has(file.id)){originals.set(file.id,before);changed.set(file.id,loaded);}
      }
    }
    const saved=await commitDocuments(store,[...changed.values()]);
    const undoToken=randomUUID();store.sectionUndos??=new Map();
    store.sectionUndos.set(undoToken,{changes:saved.map(s=>({...originals.get(s.id),revision:s.revision})),sourceId:source.id,sectionId:input.sectionId});
    while(store.sectionUndos.size>10)store.sectionUndos.delete(store.sectionUndos.keys().next().value);
    return {source:saved.find(s=>s.id===source.id),destination:saved.find(s=>s.id===destination.id),sectionId:idMap.get(input.sectionId)||input.sectionId,undoToken,warnings};
  });
}
export function undoSectionMove(store,token) {
  return store.serial(async()=>{
    const undo=store.sectionUndos?.get(token);if(!undo)fail('This move can no longer be undone. Move the section back using its handle.',409);
    const saved=await commitDocuments(store,undo.changes);store.sectionUndos.delete(token);
    return {source:saved.find(s=>s.id===undo.sourceId),sectionId:undo.sectionId};
  });
}
