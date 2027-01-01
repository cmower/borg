import path from 'node:path';
import {flatten} from './model.mjs';
import {referenceMap,visitBody,visitDocumentBodies} from './references.mjs';
import {documentHref} from './links.mjs';

// Resolve after every document has been parsed, so forward references work.
export function resolveOrgLinks(prepared,mapping) {
  function unique(items){return items.length===1?items[0]:null;}
  const references=new Map();
  function referenceFor(item,fragment) {
    if (!fragment.startsWith('borg-ref-')) return;
    if (!references.has(item)) references.set(item, referenceMap(item.doc));
    const targets=references.get(item), id=fragment.slice('borg-ref-'.length);
    return Object.hasOwn(targets,id) ? targets[id] : undefined;
  }
  for(const source of prepared.filter(p=>/\.org$/i.test(p.name))) {
    visitDocumentBodies(source.doc,body=>visitBody(body,node=>{
      node.marks=(node.marks||[]).flatMap(mark=>{
        if(mark.type!=='link'||/^(https?:\/\/|mailto:|\/#document=)/i.test(mark.attrs?.href||''))return [mark];
        const original=mark.attrs?.href||'';let href;try{href=decodeURIComponent(original).replaceAll('\\','/');}catch{href=original;}
        let target=null,sectionId='',fragment='',targetId='';
        if(href.startsWith('id:')) {
          const key=href.slice(3);target=unique(prepared.filter(p=>Object.hasOwn(p.anchors||{},key)));sectionId=target?.anchors[key]||'';
        } else {
          const parts=href.replace(/^file:/,'').split('::');let filename=parts.shift();fragment=parts.join('::');
          if(filename.startsWith('#')||filename.startsWith('*')||/^borg-ref-[\w-]{1,100}$/.test(filename)){fragment=filename;filename='';}
          if(!filename)target=source;
          else {
            const relative=path.posix.normalize(path.posix.join(path.posix.dirname(source.name),filename));
            target=unique(prepared.filter(p=>p.name===relative))||unique(prepared.filter(p=>p.name.toLowerCase()===relative.toLowerCase()))||unique(prepared.filter(p=>path.posix.basename(p.name).toLowerCase()===path.posix.basename(filename).toLowerCase()));
          }
          if(target&&fragment) {
            const ref=referenceFor(target,fragment);
            if(ref){sectionId=ref.sectionId;targetId=ref.targetId;}
            else if(fragment.startsWith('#')){
              const key=fragment.slice(1);
              if(Object.hasOwn(target.anchors||{},key))sectionId=target.anchors[key];
              else target=null;
            } else {
              const title=fragment.replace(/^\*+\s*/,'');
              sectionId=unique(flatten(target.doc.sections).filter(s=>s.title===title))?.id||'';
              if(!sectionId)target=null;
            }
          }
        }
        if(target){mark.attrs={...mark.attrs,href:documentHref(mapping.get(target.name),sectionId,targetId)};return [mark];}
        source.result.warnings.push('Link target not found or ambiguous: '+original+'. Import linked files together.');
        if(node.type==='text'&&node.text!==original)node.text+=' ('+original+')';
        return [];
      });
      if(!node.marks.length)delete node.marks;
    }));
    source.result.warnings=[...new Set(source.result.warnings)];
  }
}
