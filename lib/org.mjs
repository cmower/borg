import {validDay} from './review.mjs';
import {timestampNodes} from './note-tools.mjs';
// Browser-safe Org importer. Unsupported constructs remain visible as text.
const paragraph = text => ({type:'paragraph', ...(text ? {content:inline(text)} : {})});
function inline(text) {
  const output=[];
  const re=/\[\[([^\]]+)\](?:\[([^\]]*)\])?\]|(^|[\s(])([*\/_+=~])([^\n]+?)\4(?=$|[\s).,;:!?])/g;
  let cursor=0, match;
  const plain=s=>{if(s)output.push(...timestampNodes(s));};
  while((match=re.exec(text))) {
    plain(text.slice(cursor,match.index));
    if(match[1]) {
      const href=match[1], label=match[2]||href;
      if(/^(https?:\/\/|mailto:|id:)/i.test(href)||/^(?:file:)?[^\n]+\.(?:org|borg)(?:::.*)?$/i.test(href)||/^borg-ref-[\w-]{1,100}$/.test(href)||href.startsWith('#')||href.startsWith('*')) output.push({type:'text',text:label,marks:[{type:'link',attrs:{href}}]});
      else plain(match[2]?`${label} (${href})`:href);
    } else {
      plain(match[3]); const mark={'*':'bold','/':'italic','_':'underline','+':'strike','=':'code','~':'code'}[match[4]];
      output.push({type:'text',text:match[5],marks:[{type:mark}]});
    }
    cursor=re.lastIndex;
  }
  plain(text.slice(cursor)); return output;
}
const imagePattern=/\[\[(?:file:)?([^\]]+\.(?:png|jpe?g|gif|webp))(?:\]\[[^\]]*)?\]\]/gi;
export function orgImagePaths(source) { return [...new Set([...source.matchAll(imagePattern)].map(m=>m[1]))]; }

export function importOrg(source, { filename='Imported.org', images={}, makeId=()=>crypto.randomUUID() }={}) {
  source=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  const lines=source.split('\n'), warnings=new Set(), open=new Set(['TODO','NEXT','WAITING','STARTED','IN-PROGRESS']), done=new Set(['DONE','CANCELLED','CANCELED']);
  const anchors={};
  const doc={format:'borg',version:1,title:filename.replace(/\.org$/i,''),sections:[]};
  const title=source.match(/^#\+TITLE:\s*(.*)$/im); if(title?.[1])doc.title=title[1].trim().slice(0,300);
  for(const m of source.matchAll(/^#\+(?:SEQ_)?TODO:\s*(.*)$/gim)) {
    const parts=m[1].split('|'); const words=s=>s.trim().split(/\s+/).map(w=>w.replace(/\(.*\)/,''));
    if(parts.length===1){const states=words(parts[0]);states.slice(0,-1).forEach(w=>open.add(w));done.add(states.at(-1));}
    else {words(parts[0]).forEach(w=>open.add(w));words(parts[1]).forEach(w=>done.add(w));}
  }
  const newSection=title=>({id:makeId(),title,status:'',priority:'',deadline:'',scheduled:'',tags:[],collapsed:false,body:{type:'doc',content:[]},children:[]});
  let current=null, stack=[], body=[];const repeatRules=new WeakMap();
  function blocks(input) {
    const out=[], names=new Map(); let paragraphLines=[];
    const flush=()=>{if(paragraphLines.length){out.push(paragraph(paragraphLines.join(' ')));paragraphLines=[];}};
    let i=0, caption='';
    function readList(indent) {
      const first=input[i].match(/^(\s*)([-+] |\d+[.)] )(.*)$/); const ordered=/^\d/.test(first[2]),checklist=/^\[[ xX-]\](?:\s|$)/.test(first[3]);
      const list={type:checklist?'taskList':ordered?'orderedList':'bulletList',content:[],...(ordered?{attrs:{start:parseInt(first[2])}}:{})};
      while(i<input.length) {
        const m=input[i].match(/^(\s*)([-+] |\d+[.)] )(.*)$/); if(!m||m[1].length!==indent||/^\d/.test(m[2])!==ordered||/^\[[ xX-]\](?:\s|$)/.test(m[3])!==checklist)break;
        const check=m[3].match(/^\[([ xX-])\]\s*/),text=checklist?m[3].slice(check[0].length):m[3];
        const item={type:checklist?'taskItem':'listItem',...(checklist?{attrs:{checked:/x/i.test(check[1]),partial:check[1]==='-'}}:{}),content:[paragraph(text)]}; i++;
        while(i<input.length) {
          const nested=input[i].match(/^(\s*)([-+] |\d+[.)] )(.*)$/);
          if(nested&&nested[1].length>indent){item.content.push(readList(nested[1].length));continue;}
          if(!nested&&/^\s+\S/.test(input[i])&&input[i].match(/^\s*/)[0].length>indent){item.content.push(paragraph(input[i].trim()));i++;continue;}
          break;
        }
        list.content.push(item);
      }
      return list;
    }
    while(i<input.length) {
      const line=input[i];
      if(!line.trim()){flush();i++;continue;}
      // Borg exports referenceable blocks with a name and optional caption.
      // Only consume our marker if the next block actually imports successfully.
      const name=line.match(/^#\+NAME: borg-ref-([\w-]{1,100})$/);
      if(name) {
        flush();
        names.set(out.length,name[1]);
        out.push(paragraph(line));
        i++;continue;
      }
      const captionLine=line.match(/^\s*#\+CAPTION:\s*(.*)$/i);
      if(captionLine){const next=input.slice(i+1).find(s=>s.trim())||'';if(/^\s*\|/.test(next)||new RegExp(imagePattern.source,'i').test(next)||['\\[','$$'].includes(next.trim())){flush();caption=captionLine[1];i++;continue;}}
      if(line.trim()==='\\[' || line.trim()==='$$'){
        const end=line.trim()==='\\['?'\\]':'$$',equation=[];flush();i++;
        while(i<input.length&&input[i].trim()!==end)equation.push(input[i++]);
        if(i<input.length){i++;out.push({type:'equation',attrs:{latex:equation.join('\n'),caption}});caption='';}
        else {out.push(paragraph(line+'\n'+equation.join('\n')));warnings.add('An unclosed equation was preserved as text.');}
        continue;
      }
      const begin=line.match(/^\s*#\+BEGIN_(SRC|EXAMPLE|QUOTE|EXPORT)\b\s*(.*)$/i);
      if(begin){flush();const type=begin[1].toUpperCase(),content=[];i++;while(i<input.length&&!new RegExp('^\\s*#\\+END_'+type+'\\s*$','i').test(input[i]))content.push(input[i++]);i++;out.push(type==='QUOTE'?{type:'blockquote',content:blocks(content)}:{type:'codeBlock',attrs:{language:type==='SRC'?(begin[2].split(/\s/)[0]||null):null},...(content.length?{content:[{type:'text',text:content.join('\n')}]}:{})});continue;}
      const image=[...line.matchAll(imagePattern)];
      if(image.length){flush();let cursor=0;for(const match of image){if(line.slice(cursor,match.index).trim())out.push(paragraph(line.slice(cursor,match.index)));const src=images[match[1]];if(src)out.push({type:'image',attrs:{src,alt:match[1].split(/[\\/]/).pop(),width:480,caption}});else{out.push(paragraph('Image: '+match[1]+' (not imported)'));warnings.add('Some images were not supplied. Select their files alongside the .org file to include them.');}cursor=match.index+match[0].length;}if(line.slice(cursor).trim())out.push(paragraph(line.slice(cursor)));caption='';i++;continue;}
      const list=line.match(/^(\s*)([-+] |\d+[.)] )(.*)$/);if(list){flush();out.push(readList(list[1].length));continue;}
      if(/^\s*\|/.test(line)){
        flush();const rows=[];let header=false;
        while(i<input.length&&/^\s*\|/.test(input[i])){
          const row=input[i++].trim();
          if(/^\|[-+|\s]+\|?$/.test(row)){if(rows.length===1)header=true;continue;}
          rows.push(row.replace(/^\|/,'').replace(/\|$/,'').split('|').map(s=>s.trim()));
        }
        const columns=Math.max(1,...rows.map(r=>r.length));
        if(rows.length)out.push({type:'table',attrs:{caption},content:rows.map((row,index)=>({type:'tableRow',content:Array.from({length:columns},(_,c)=>({type:header&&index===0?'tableHeader':'tableCell',content:[paragraph(row[c]||'')]}))}))});
        caption='';continue;
      }
      if(/^\s*-{5,}\s*$/.test(line)){flush();out.push({type:'horizontalRule'});i++;continue;}
      if(/^\s*(#\+|:[A-Z_]+:)/i.test(line)){flush();out.push(paragraph(line));warnings.add('Properties, drawers, and unsupported directives were preserved as text.');i++;continue;}
      paragraphLines.push(line);i++;
    }
    flush();
    if (!out.length) return [{type:'paragraph'}];
    if (!names.size) return out;
    return out.filter((_,at)=>{
      if (!names.has(at)) return true;
      const node=out[at+1];
      if (['table','image','equation'].includes(node?.type)) {
        node.attrs.referenceId=names.get(at);
        return false;
      }
      warnings.add('A name without an imported block was preserved as text.');
      return true;
    });
  }
  function finish() {
    if (!current) return;
    // The anchor was already recorded during parsing. Consume only Borg's
    // own exact drawer. User-defined properties must remain visible.
    if (body[0] === ':PROPERTIES:' && /^:CUSTOM_ID: borg-s-[\w-]+$/.test(body[1])) {
      const repeat = body[2]?.match(/^:BORG_REPEAT: (\+\+|\.\+|\+)([1-9]\d{0,2})([dwmy])$/);
      if (body[2] === ':END:') body.splice(0, 3);
      else if (repeat && body[3] === ':END:' && !current.scheduled && !current.deadline) {
        current.repeat = {every:Number(repeat[2]), unit: {d:'day',w:'week',m:'month',y:'year'}[repeat[3]],
          from: {'+':'step','++':'schedule','.+':'completion'}[repeat[1]]};
        body.splice(0, 4);
      }
    }
    const entries=repeatRules.get(current)||[],rules=entries.map(e=>e.rule);
    if(rules.length){
      if(current.status&&rules.every(r=>r&&JSON.stringify(r)===JSON.stringify(rules[0])))current.repeat=rules[0];
      else {body.push(...entries.map(e=>e.text));warnings.add('Conflicting or unsupported repeat schedules were preserved as text. Choose a repeat schedule in task properties.');}
    }
    current.body.content=blocks(body);
    body=[];
  }
  let block=null;
  for(const line of lines) {
    if(/^#\+(TITLE|(?:SEQ_)?TODO):/i.test(line)&&!block)continue;
    const begin=line.match(/^\s*#\+BEGIN_(\w+)/i);if(begin)block=begin[1].toUpperCase();
    const heading=!block&&line.match(/^(\*+)\s+(.*)$/);
    if(heading){
      finish();let level=heading[1].length, title=heading[2], s=newSection('');
      const tags=title.match(/\s+:([\p{L}\p{N}_@#%:.-]+):\s*$/u);if(tags){s.tags=tags[1].split(':').filter(Boolean).slice(0,30);title=title.slice(0,tags.index);}
      const keyword=title.split(/\s/)[0];if(open.has(keyword)||done.has(keyword)){s.status=['CANCELLED','CANCELED'].includes(keyword)?'CANCELLED':done.has(keyword)?'DONE':'TODO';title=title.slice(keyword.length).trim();if(!['TODO','NEXT','WAITING','DONE','CANCELLED','CANCELED'].includes(keyword))warnings.add('Custom task states were mapped to TODO or DONE.');}
      const priority=title.match(/^\[#([A-Z0-9])\]\s*/);if(priority){s.priority=['A','B','C'].includes(priority[1])?priority[1]:'B';title=title.slice(priority[0].length);}
      s.title=title.slice(0,500);while(stack.length&&stack.at(-1).level>=level)stack.pop();
      if(stack.length>16){stack=stack.slice(0,16);warnings.add('Sections deeper than 16 levels were moved up.');}
      (stack.length?stack.at(-1).section.children:doc.sections).push(s);stack.push({level,section:s});current=s;continue;
    }
    if(!current){if(!line.trim())continue;current=newSection('Notes');doc.sections.push(current);}
    if(!block){const anchor=line.match(/^\s*:(?:CUSTOM_ID|ID):\s+(\S+)\s*$/i);if(anchor)anchors[anchor[1]]=current.id;}
    if(!block&&/\b(?:CLOSED|SCHEDULED|DEADLINE):/.test(line)){
      const remaining=line.replace(/\b(CLOSED|SCHEDULED|DEADLINE):\s*[<\[](\d{4}-\d{2}-\d{2})([^>\]]*)[>\]]/g,(text,kind,date,extra)=>{
        if(!validDay(date))return text;
        if(kind==='CLOSED'){if(current.status==='CANCELLED')current.cancelledOn=date;else{current.status='DONE';current.completedOn=date;}}
        else current[kind==='DEADLINE'?'deadline':'scheduled']=date;
        const rep=extra.match(/(\+\+|\.\+|\+)(\d+)([hdwmy])(\/\d+[hdwmy])?/);
        if(rep){const rules=repeatRules.get(current)||[],every=Number(rep[2]),unit={d:'day',w:'week',m:'month',y:'year'}[rep[3]];rules.push({text,rule:unit&&every>=1&&every<=999&&!rep[4]?{every,unit,from:{'+':'step','++':'schedule','.+':'completion'}[rep[1]]}:null});repeatRules.set(current,rules);}
        if(/\d{2}:\d{2}/.test(extra))warnings.add('Planning times were converted to calendar dates; Borg does not schedule by time of day.');
        return '';
      }).trim();
      if(remaining)body.push(remaining);continue;
    }
    body.push(line);if(/^\s*#\+END_\w+/i.test(line))block=null;
  }
  finish();if(!doc.sections.length)doc.sections.push(newSection('Notes'));
  for(const s of doc.sections)if(!s.body.content.length)s.body.content=[{type:'paragraph'}];
  return {document:doc,anchors,warnings:[...warnings]};
}
