import {DOMSerializer,Fragment,Slice} from '@tiptap/pm/model';
import {closeHistory} from '@tiptap/pm/history';
import {timestampLabel} from '../lib/note-tools.mjs';
import {validTextColour} from '../lib/text-colour.mjs';
import {copyImageSelection} from './image-clipboard.mjs';

// Tiptap reads a colour even from spans with unrelated styles (e.g. font-size).
// Discard unusable ink before insertion, retaining other marks and list structure.
export function cleanPastedColours(slice) {
  function clean(fragment) {
    const children=[];
    fragment.forEach(node=>{
      if(!node.isLeaf)node=node.copy(clean(node.content));
      for(const mark of node.marks){
        const type=mark.type.name;
        if(!['textStyle','highlight'].includes(type)||validTextColour(mark.attrs.color))continue;
        const marks=mark.removeFromSet(node.marks);
        node=node.mark(type==='highlight'?mark.type.create().addToSet(marks):marks);
      }
      children.push(node);
    });
    return Fragment.fromArray(children);
  }
  return new Slice(clean(slice.content),slice.openStart,slice.openEnd);
}

export function selectionClipboardSlice(selection) {
  const slice=selection.content(),starts=[];
  for(let depth=1;depth<=selection.$from.depth;depth++){
    const node=selection.$from.node(depth);
    if(node.type.name==='orderedList')starts.push((node.attrs.start||1)+selection.$from.index(depth));
  }
  function firstBranch(node){
    let attrs=node.attrs;
    if(node.type.name==='orderedList'&&starts.length)attrs={...attrs,start:starts.shift()};
    if(node.isLeaf)return node;
    const children=[];node.forEach((child,offset,index)=>children.push(index===0?firstBranch(child):child));
    return node.type.create(attrs,children,node.marks);
  }
  const children=[];slice.content.forEach((node,offset,index)=>children.push(index===0?firstBranch(node):node));
  return new Slice(Fragment.fromArray(children),slice.openStart,slice.openEnd);
}

export function clipboardPlainText(fragment) {
  function inline(node){
    if(node.isText)return node.text;
    if(node.type.name==='hardBreak')return '\n';
    if(['timestamp','dateHeading'].includes(node.type.name))return timestampLabel(node.attrs.value);
    if(['equation','inlineEquation'].includes(node.type.name))return node.type.name==='inlineEquation'?'$'+node.attrs.latex+'$':node.attrs.latex;
    if(node.type.name==='image')return node.attrs.caption||node.attrs.alt||'[Image]';
    const parts=[];node.forEach(child=>parts.push(inline(child)));return parts.join('');
  }
  function block(node,depth=0){
    const name=node.type.name;
    if(['bulletList','orderedList','taskList'].includes(name)){
      const items=[];node.forEach((item,offset,index)=>{
        const prefix=name==='orderedList'?`${(node.attrs.start||1)+index}. `:name==='taskList'?`- [${item.attrs.checked?'x':item.attrs.partial?'-':' '}] `:'- ';
        const parts=[];item.forEach((child,childOffset,childIndex)=>{
          if(['bulletList','orderedList','taskList'].includes(child.type.name))parts.push(block(child,depth+1));
          else parts.push((childIndex===0?'  '.repeat(depth)+prefix:'  '.repeat(depth+1))+block(child));
        });items.push(parts.join('\n'));
      });return items.join('\n');
    }
    if(name==='table'){const rows=[];node.forEach(row=>{const cells=[];row.forEach(cell=>cells.push(block(cell).replace(/\n+/g,' ')));rows.push(cells.join('\t'));});return rows.join('\n');}
    if(node.isTextblock||node.isLeaf||node.isInline)return inline(node);
    const parts=[];node.forEach(child=>parts.push(block(child,depth)));return parts.join('\n\n');
  }
  const parts=[];fragment.forEach(node=>parts.push(block(node)));return parts.join('\n\n');
}

export function clipboardHTML(slice,schema,document) {
  const root=document.createElement('div');
  // Keep all list ancestors: ProseMirror's default copy flattens a single
  // selected list item into a paragraph plus editor-only context metadata.
  root.append(DOMSerializer.fromSchema(schema).serializeFragment(slice.content,{document}));
  if(root.firstChild?.nodeType===3){const span=document.createElement('span');while(root.firstChild)span.append(root.firstChild);root.append(span);}
  const wrappers={tr:['table','tbody'],td:['table','tbody','tr'],th:['table','tbody','tr'],tbody:['table'],thead:['table']};
  const wrap=wrappers[root.firstElementChild?.localName]||[];
  for(const tag of [...wrap].reverse()){const parent=document.createElement(tag);while(root.firstChild)parent.append(root.firstChild);root.append(parent);}
  root.firstElementChild?.setAttribute('data-pm-slice',`${slice.openStart} ${slice.openEnd}${wrap.length?' -'+wrap.length:''} []`);
  const style=(selector,values)=>root.querySelectorAll(selector).forEach(node=>Object.assign(node.style,values));
  style('ul',{listStyleType:'disc',paddingLeft:'24px'});style('ol',{listStyleType:'decimal',paddingLeft:'24px'});
  style('li',{display:'list-item'});style('li > p',{margin:'0'});
  style('strong',{fontWeight:'bold'});style('em',{fontStyle:'italic'});style('u',{textDecoration:'underline'});style('s',{textDecoration:'line-through'});
  style('blockquote',{borderLeft:'3px solid #b9d9f2',paddingLeft:'14px',marginLeft:'0'});
  style('pre',{whiteSpace:'pre-wrap',backgroundColor:'#f3f7fc',padding:'12px'});style('pre,code',{fontFamily:'Consolas,monospace'});
  style('table',{borderCollapse:'collapse'});style('th,td',{border:'1px solid #c5d8ea',padding:'6px 10px'});
  style('time[data-timestamp]',{fontFamily:'Arial,sans-serif',fontSize:'0.85em',color:'#45779d',backgroundColor:'#eaf4ff',padding:'2px 7px',borderRadius:'6px'});
  style('time[data-date-heading]',{display:'block',fontWeight:'bold',margin:'12px 0',width:'fit-content'});
  style('ul[data-type="taskList"]',{listStyleType:'none',paddingLeft:'0'});
  root.querySelectorAll('li[data-type="taskItem"]').forEach(item=>{
    item.style.display='block';const label=item.querySelector(':scope > label');
    if(label){label.textContent=item.dataset.checked==='true'?'☑ ':item.dataset.partial==='true'?'◩ ':'☐ ';label.style.color='#348bd1';}
    const body=item.querySelector(':scope > div');if(body){body.style.display='inline';const paragraph=body.querySelector(':scope > p');if(paragraph)paragraph.style.display='inline';}
  });
  root.querySelectorAll('[contenteditable]').forEach(node=>node.removeAttribute('contenteditable'));
  root.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  return root.innerHTML;
}

export function copyRichSelection(view,event,options) {
  if(!event.clipboardData||view.state.selection.empty||event.target?.closest?.('input,textarea,select'))return false;
  if(copyImageSelection(view,event,options))return true;
  let slice=selectionClipboardSlice(view.state.selection);
  view.someProp('transformCopied',transform=>{slice=transform(slice,view);});
  const html=clipboardHTML(slice,view.state.schema,view.dom.ownerDocument),text=clipboardPlainText(slice.content);
  event.clipboardData.clearData();event.clipboardData.setData('text/html',html);event.clipboardData.setData('text/plain',text);event.preventDefault();
  if(event.type==='cut')view.dispatch(closeHistory(view.state.tr).deleteSelection().scrollIntoView().setMeta('uiEvent','cut'));
  return true;
}

export async function desktopClipboardImage(bridge=globalThis.borgDesktop) {
  const result=await bridge?.readClipboardImage?.();
  if(!result)return null;
  if(result.error)throw new Error(result.error);
  if(!['image/png','image/jpeg','image/webp','image/gif'].includes(result.type)||typeof result.base64!=='string'||result.base64.length>16*1024*1024)throw new Error('Invalid clipboard image.');
  const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
  return new File([bytes],'image.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[result.type]),{type:result.type});
}

export function pastedImageFiles(data) {
  const files=[...(data?.files||[])].filter(f=>f.type.startsWith('image/'));
  if(files.length)return files;
  return [...(data?.items||[])].filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
}
