import {Node,mergeAttributes} from '@tiptap/react';
import {TextSelection} from '@tiptap/pm/state';
import {Fragment} from '@tiptap/pm/model';
import {closeHistory} from '@tiptap/pm/history';
import {typedListRule} from './list-input.mjs';
import {todayTimestamp,timestampLabel,validTimestamp} from '../lib/note-tools.mjs';

export const Timestamp=Node.create({
  name:'timestamp',group:'inline',inline:true,atom:true,
  addOptions(){return {onEdit:null};},
  addAttributes(){return {value:{default:'',parseHTML:el=>el.getAttribute('data-timestamp')}};},
  parseHTML(){return [{tag:'time[data-timestamp]:not([data-date-heading])',getAttrs:el=>validTimestamp(el.getAttribute('data-timestamp'))?{}:false}];},
  renderHTML({node,HTMLAttributes}){return ['time',{...HTMLAttributes,'data-timestamp':node.attrs.value,datetime:node.attrs.value.replace(' ','T'),class:'note-timestamp'},timestampLabel(node.attrs.value)];},
  renderText({node}){return timestampLabel(node.attrs.value);},
  addCommands(){return {
    insertTimestamp:(value=todayTimestamp(),mode='auto')=>({commands,state,tr,dispatch})=>{
      if(!validTimestamp(value))return false;
      const heading=mode==='heading'||(mode==='auto'&&state?.selection.empty&&state.selection.$from.parent.type.name==='paragraph'&&state.selection.$from.parentOffset===0&&state.selection.$from.depth===1);
      if(heading&&state?.selection.$from.parent.type.name==='paragraph'&&state.selection.empty&&state.schema.nodes.dateHeading)return !!insertDateHeading(dispatch?tr:state.tr,value);
      return commands.insertContent([{type:'timestamp',attrs:{value}},{type:'text',text:' '}]);
    },
    updateTimestampAt:(pos,value,expected)=>({tr,dispatch})=>{
      if(!validTimestamp(value)||!Number.isInteger(pos)||pos<0||pos>=tr.doc.content.size)return false;
      const node=tr.doc.nodeAt(pos);if(!['timestamp','dateHeading'].includes(node?.type.name)||(expected!==undefined&&node.attrs.value!==expected))return false;
      if(dispatch)closeHistory(tr).setNodeMarkup(pos,undefined,{...node.attrs,value});return true;
    },
  };},
  addKeyboardShortcuts(){return {'Mod-;':()=>this.editor.commands.insertTimestamp()};},
  addNodeView(){const onEdit=this.options.onEdit;return ({node,editor,getPos})=>{
    let current=node;const kind=node.type.name;const dom=document.createElement('time');dom.className=kind==='dateHeading'?'note-date-heading':'note-timestamp';dom.contentEditable='false';
    function sync(){if(current.attrs.referenceId)dom.id='reference-'+current.attrs.referenceId;dom.textContent=timestampLabel(current.attrs.value);dom.dataset.timestamp=current.attrs.value;dom.dateTime=current.attrs.value.replace(' ','T');if(editor.isEditable&&onEdit){dom.setAttribute('role','button');dom.tabIndex=0;dom.title='Edit timestamp';dom.setAttribute('aria-label','Edit timestamp: '+timestampLabel(current.attrs.value));}}
    function edit(event){const pos=getPos();if(!editor.isEditable||!onEdit||typeof pos!=='number')return;event.preventDefault();event.stopPropagation();editor.view.focus();editor.commands.setNodeSelection(pos);onEdit({editor,pos,anchor:dom});}
    sync();dom.addEventListener('mousedown',event=>event.preventDefault());dom.addEventListener('click',edit);dom.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')edit(event);});
    return {dom,update(next){if(next.type.name!==kind)return false;current=next;sync();return true;},selectNode(){dom.classList.add('ProseMirror-selectednode');},deselectNode(){dom.classList.remove('ProseMirror-selectednode');},stopEvent:event=>['mousedown','click'].includes(event.type)||(event.type==='keydown'&&(event.key==='Enter'||event.key===' ')),ignoreMutation:()=>true};
  };},
});

export function insertDateHeading(tr,value){
  const {$from}=tr.selection,paragraph=$from.parent,start=$from.before(),offset=$from.parentOffset,parts=[];
  if(offset)parts.push(paragraph.copy(paragraph.content.cut(0,offset)));
  parts.push(tr.doc.type.schema.nodes.dateHeading.create({value,referenceId:crypto.randomUUID()}));
  parts.push(paragraph.copy(paragraph.content.cut(offset)));
  const parent=$from.node(-1),index=$from.index(-1);
  if(!parent.canReplace(index,index+1,Fragment.fromArray(parts))){
    if(offset)return null;
    parts.unshift(paragraph.copy(Fragment.empty));
    if(!parent.canReplace(index,index+1,Fragment.fromArray(parts)))return null;
  }
  tr.replaceWith(start,start+paragraph.nodeSize,parts);
  const pos=start+parts.slice(0,-1).reduce((sum,node)=>sum+node.nodeSize,0)+1;
  tr.setSelection(TextSelection.create(tr.doc,pos));return closeHistory(tr);
}
export const DateHeading=Timestamp.extend({
  name:'dateHeading',group:'block',inline:false,
  addCommands(){return {};},addKeyboardShortcuts(){return {};},
  parseHTML(){return [{tag:'time[data-date-heading]',getAttrs:el=>validTimestamp(el.getAttribute('data-timestamp'))?{}:false}];},
  renderHTML({node,HTMLAttributes}){return ['time',{...HTMLAttributes,'data-date-heading':'','data-timestamp':node.attrs.value,datetime:node.attrs.value.replace(' ','T'),class:'note-date-heading'},timestampLabel(node.attrs.value)];}
});

export const TaskList=Node.create({
  name:'taskList',group:'block list',content:'taskItem+',
  parseHTML(){return [{tag:'ul[data-type="taskList"]',priority:60}];},
  renderHTML({HTMLAttributes}){return ['ul',mergeAttributes(HTMLAttributes,{'data-type':'taskList',class:'checklist'}),0];},
  addCommands(){return {toggleTaskList:()=>({commands})=>commands.toggleList('taskList','taskItem')};},
});
export const TaskItem=Node.create({
  name:'taskItem',content:'paragraph block*',defining:true,
  addAttributes(){return {checked:{default:false,parseHTML:el=>el.getAttribute('data-checked')==='true',renderHTML:attrs=>({'data-checked':attrs.checked})},partial:{default:false,parseHTML:el=>el.getAttribute('data-partial')==='true',renderHTML:attrs=>({'data-partial':attrs.partial})}};},
  parseHTML(){return [{tag:'li[data-type="taskItem"]',priority:60,contentElement:'div'}];},
  renderHTML({node,HTMLAttributes}){return ['li',mergeAttributes(HTMLAttributes,{'data-type':'taskItem'}),['label',{contenteditable:'false'},['input',{type:'checkbox',...(node.attrs.checked?{checked:'checked'}:{})}]],['div',{},0]];},
  addKeyboardShortcuts(){return {Enter:()=>this.editor.commands.splitListItem(this.name,{checked:false,partial:false}),'Tab':()=>this.editor.commands.sinkListItem(this.name),'Shift-Tab':()=>this.editor.commands.liftListItem(this.name)};},
  addInputRules(){return [typedListRule(this.type,'task')];},
  addNodeView(){return ({node,editor,getPos})=>{
    let current=node;
    const dom=document.createElement('li'),label=document.createElement('label'),checkbox=document.createElement('input'),contentDOM=document.createElement('div');
    dom.dataset.type='taskItem';label.contentEditable='false';checkbox.type='checkbox';checkbox.setAttribute('aria-label','Complete checklist item');label.append(checkbox);dom.append(label,contentDOM);
    const sync=()=>{checkbox.checked=!!current.attrs.checked;checkbox.indeterminate=!!current.attrs.partial;checkbox.disabled=!editor.isEditable;dom.dataset.checked=String(checkbox.checked);dom.dataset.partial=String(checkbox.indeterminate);};sync();
    checkbox.addEventListener('mousedown',e=>e.preventDefault());
    checkbox.addEventListener('change',()=>{const pos=getPos();if(!editor.isEditable||typeof pos!=='number')return;editor.view.dispatch(editor.state.tr.setNodeMarkup(pos,undefined,{...current.attrs,checked:checkbox.checked,partial:false}));});
    return {dom,contentDOM,update(next){if(next.type.name!=='taskItem')return false;current=next;sync();return true;},stopEvent:e=>label.contains(e.target),ignoreMutation:m=>!contentDOM.contains(m.target)&&m.type!=='selection'};
  };},
});
