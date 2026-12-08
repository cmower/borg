import {Node,mergeAttributes,wrappingInputRule} from '@tiptap/react';
import {todayTimestamp,timestampLabel,validTimestamp} from '../lib/note-tools.mjs';

export const Timestamp=Node.create({
  name:'timestamp',group:'inline',inline:true,atom:true,
  addAttributes(){return {value:{default:'',parseHTML:el=>el.getAttribute('data-timestamp')}};},
  parseHTML(){return [{tag:'time[data-timestamp]',getAttrs:el=>validTimestamp(el.getAttribute('data-timestamp'))?{}:false}];},
  renderHTML({node}){return ['time',{'data-timestamp':node.attrs.value,datetime:node.attrs.value.replace(' ','T'),class:'note-timestamp'},timestampLabel(node.attrs.value)];},
  renderText({node}){return timestampLabel(node.attrs.value);},
  addCommands(){return {insertTimestamp:()=>({commands})=>commands.insertContent([{type:'timestamp',attrs:{value:todayTimestamp()}},{type:'text',text:' '}])};},
  addKeyboardShortcuts(){return {'Mod-Shift-t':()=>this.editor.commands.insertTimestamp()};},
});

export const TaskList=Node.create({
  name:'taskList',group:'block list',content:'taskItem+',
  parseHTML(){return [{tag:'ul[data-type="taskList"]'}];},
  renderHTML({HTMLAttributes}){return ['ul',mergeAttributes(HTMLAttributes,{'data-type':'taskList',class:'checklist'}),0];},
  addCommands(){return {toggleTaskList:()=>({commands})=>commands.toggleList('taskList','taskItem')};},
});
export const TaskItem=Node.create({
  name:'taskItem',content:'paragraph block*',defining:true,
  addAttributes(){return {checked:{default:false,parseHTML:el=>el.getAttribute('data-checked')==='true',renderHTML:attrs=>({'data-checked':attrs.checked})},partial:{default:false,parseHTML:el=>el.getAttribute('data-partial')==='true',renderHTML:attrs=>({'data-partial':attrs.partial})}};},
  parseHTML(){return [{tag:'li[data-type="taskItem"]'}];},
  renderHTML({node,HTMLAttributes}){return ['li',mergeAttributes(HTMLAttributes,{'data-type':'taskItem'}),['label',{contenteditable:'false'},['input',{type:'checkbox',...(node.attrs.checked?{checked:'checked'}:{})}]],['div',{},0]];},
  addKeyboardShortcuts(){return {Enter:()=>this.editor.commands.splitListItem(this.name,{checked:false,partial:false}),'Tab':()=>this.editor.commands.sinkListItem(this.name),'Shift-Tab':()=>this.editor.commands.liftListItem(this.name)};},
  addInputRules(){return [wrappingInputRule({find:/^\s*\[([ xX-])\]\s$/,type:this.type,getAttributes:m=>({checked:/x/i.test(m[1]),partial:m[1]==='-'})})];},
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
