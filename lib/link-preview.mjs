import {bodyText,referenceTargets,visitBody} from './references.mjs';
const snippet=(text,max=280)=>{const clean=text.replace(/\s+/g,' ').trim();return clean.length>max?clean.slice(0,max-1)+'…':clean;};
export function documentPreview(doc,link) {
  const targets=referenceTargets(doc),reference=link.targetId?targets.find(t=>t.targetId===link.targetId):null;
  if(link.targetId&&!reference)throw new Error('This reference no longer exists.');
  const sectionId=reference?.sectionId??link.sectionId;
  let section,trail;
  function walk(items,parents=[]){for(const item of items){const names=[...parents,item.title];if(item.id===sectionId){section=item;trail=names.join(' / ');}walk(item.children,names);}}
  walk(doc.sections);
  if(sectionId&&!section)throw new Error('This section no longer exists.');
  if(reference&&!section){section=doc;trail='';}
  if(!section){
    const text=doc.sections.map(s=>s.title+' — '+bodyText(s.body));
    if(doc.body)text.unshift(bodyText(doc.body));
    return {title:doc.title,kind:'Document',trail:'',text:snippet(text.filter(Boolean).join(' · ')),sections:doc.sections.slice(0,4).map(s=>s.title)};
  }
  const preview={title:doc.title,kind:reference?.kind||'Section',trail,subtitle:reference?.label||section.title,text:snippet(bodyText(section.body))};
  if(reference){
    let block;visitBody(section.body,node=>{if(node.attrs?.referenceId===link.targetId)block=node;});
    if(!block)throw new Error('This reference no longer exists.');
    preview.text=snippet(bodyText(block));
    if(['equation','inlineEquation'].includes(block.type)){preview.latex=block.attrs.latex;preview.inline=block.type==='inlineEquation';preview.text='';}
    if(block.type==='image'){preview.image=block.attrs.src;preview.imageAttrs=block.attrs;preview.text=block.attrs.caption||block.attrs.alt||'';}
    if(block.type==='table'){preview.table=block.content.slice(0,4).map(row=>row.content.slice(0,4).map(cell=>snippet(bodyText(cell),55)));preview.text='';}
  }
  return preview;
}
