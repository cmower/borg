// Browser-safe tree operations shared by the picker, drag handles and server.
const fail = message => { throw Object.assign(new Error(message),{status:400}); };
export function findSection(items,id,parent=null,depth=0) {
  for(let index=0;index<items.length;index++) {
    const section=items[index];if(section.id===id)return {section,items,index,parent,depth};
    const found=findSection(section.children,id,section,depth+1);if(found)return found;
  }
}
export function sectionIds(section) { return [section.id,...section.children.flatMap(sectionIds)]; }
export function sectionHeight(section) { return section.children.length?1+Math.max(...section.children.map(sectionHeight)):0; }
export function checkPlacement(source,sectionId,destination,targetId,position) {
  const found=findSection(source.sections,sectionId);if(!found)fail('The section no longer exists. Reload the document.');
  const same=source===destination,target=targetId?findSection(destination.sections,targetId):null;
  if(targetId&&!target)fail('The destination heading no longer exists. Choose another.');
  if(targetId&&!['before','after','inside'].includes(position)||!targetId&&!['start','end'].includes(position))fail('Choose a valid position.');
  if(same&&target&&sectionIds(found.section).includes(targetId))fail('A section cannot be moved into itself or its subsections.');
  const depth=target?target.depth+(position==='inside'?1:0):0;
  // The document validator reserves depth 16 for an empty child array.
  if(depth+sectionHeight(found.section)>15)fail('This move would exceed the maximum section nesting depth.');
  return {found,target};
}
export function relocateSection(source,sectionId,destination,targetId,position) {
  const {found}=checkPlacement(source,sectionId,destination,targetId,position);
  const [section]=found.items.splice(found.index,1);
  // Locate again: removing an earlier sibling changes the destination index.
  const target=targetId?findSection(destination.sections,targetId):null;
  if(!target)destination.sections.splice(position==='start'?0:destination.sections.length,0,section);
  else if(position==='inside'){target.section.children.push(section);target.section.collapsed=false;}
  else target.items.splice(target.index+(position==='after'?1:0),0,section);
  let parent=target?.parent;
  while(parent){parent.collapsed=false;parent=findSection(destination.sections,parent.id)?.parent;}
  return section;
}
export function structureOptions(doc,id) {
  const f=findSection(doc.sections,id);if(!f)return {};
  return {up:f.index>0,down:f.index<f.items.length-1,indent:f.index>0&&f.depth+1+sectionHeight(f.section)<=15,outdent:!!f.parent};
}
