import {Extension} from '@tiptap/react';
import {Plugin,Selection,TextSelection} from '@tiptap/pm/state';
import {joinBackward,joinForward} from '@tiptap/pm/commands';
let killBuffer=null;
const verticalMotion='borg-emacs-vertical';

// Let the browser find the adjacent visual line: a character's height does not
// include paragraph spacing, wrapped lines, headings, or list layout.
export function verticalPosition(view,head,direction,goalX){
  const selection=view.dom.ownerDocument.getSelection();
  if(!selection?.modify)return null;
  const original={anchor:selection.anchorNode,anchorOffset:selection.anchorOffset,focus:selection.focusNode,focusOffset:selection.focusOffset};
  const point=view.domAtPos(head);let position=head;
  try{
    selection.collapse(point.node,point.offset);
    selection.modify('move',direction<0?'backward':'forward','line');
    if(selection.focusNode&&view.dom.contains(selection.focusNode))position=view.posAtDOM(selection.focusNode,selection.focusOffset);
    if(position!==head){
      const line=view.coordsAtPos(position),hit=view.posAtCoords({left:goalX,top:(line.top+line.bottom)/2});
      if(hit&&view.state.doc.resolve(hit.pos).parent.isTextblock){
        const rect=view.coordsAtPos(hit.pos);
        if(Math.abs((rect.top+rect.bottom-line.top-line.bottom)/2)<2)position=hit.pos;
      }
    }
  }finally{
    if(original.anchor&&original.focus)selection.setBaseAndExtent(original.anchor,original.anchorOffset,original.focus,original.focusOffset);
  }
  return position;
}
export function emacsAction(state,action,storage,dispatch,view){
  const {selection,doc}=state,{$head,from,to}=selection;
  const vertical=action==='up'||action==='down';if(!vertical)storage.goalX=null;
  const send=tr=>{if(vertical)tr.setMeta(verticalMotion,true);dispatch?.(tr.scrollIntoView());return true;};
  const move=pos=>send(state.tr.setSelection(TextSelection.between(doc.resolve(storage.mark??Math.max(0,Math.min(doc.content.size,pos))),doc.resolve(Math.max(0,Math.min(doc.content.size,pos))))));
  const cut=(a,b)=>{if(a===b)return true;killBuffer=doc.slice(a,b);storage.mark=null;return send(state.tr.delete(a,b));};
  if(action==='mark'){storage.mark=selection.head;return true;}
  if(action==='cancel'){storage.mark=null;return move(selection.head);}
  if(action==='copy'){if(from!==to)killBuffer=doc.slice(from,to);storage.mark=null;return move(selection.head);}
  if(action==='cut')return cut(from,to);
  if(action==='yank'){storage.mark=null;return killBuffer?send(state.tr.replaceSelection(killBuffer)):true;}
  if(!$head.parent.isTextblock){
    if(['kill','delete','backspace','kill-word','backspace-word'].includes(action))return cut(from,to);
    const direction=['start','backward','word-left','up'].includes(action)?-1:1;
    return send(state.tr.setSelection(Selection.near(doc.resolve(direction<0?from:to),direction)));
  }
  const text=$head.parent.textBetween(0,$head.parent.content.size,'\n','\ufffc'),offset=$head.parentOffset;
  const boundaries=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)].map(s=>s.index).concat(text.length);
  const charLeft=()=>boundaries.filter(n=>n<offset).at(-1)??0,charRight=()=>boundaries.find(n=>n>offset)??text.length;
  const left=()=>{const m=text.slice(0,offset).match(/[\p{L}\p{N}_]+[^\p{L}\p{N}_]*$/u);return $head.start()+(m?offset-m[0].length:0);};
  const right=()=>{const m=text.slice(offset).match(/^[^\p{L}\p{N}_]*[\p{L}\p{N}_]+/u);return $head.start()+(m?offset+m[0].length:text.length);};
  if(action==='start')return move($head.start()+text.lastIndexOf('\n',offset-1)+1);
  if(action==='end'){const next=text.indexOf('\n',offset);return move($head.start()+(next<0?text.length:next));}
  if(action==='backward'||action==='forward'){
    const forward=action==='forward';
    return move(forward?(offset<text.length?$head.start()+charRight():Math.min(doc.content.size,$head.after()+1)):(offset>0?$head.start()+charLeft():Math.max(0,$head.before()-1)));
  }
  if(action==='word-left')return move(left());
  if(action==='word-right')return move(right());
  if(action==='up'||action==='down'){
    if(!view)return false;
    storage.goalX??=view.coordsAtPos(selection.head).left;
    const position=verticalPosition(view,selection.head,action==='up'?-1:1,storage.goalX);
    return position===null?false:move(position);
  }
  if(action==='kill-word')return cut(selection.head,right());
  if(action==='backspace-word')return cut(left(),selection.head);
  if(action==='kill'){
    if(from!==to)return cut(from,to);
    const next=text.indexOf('\n',offset),end=$head.start()+(next<0?text.length:next);
    if(end>selection.head)return cut(selection.head,end);
    if(offset<text.length)return cut(selection.head,selection.head+1);
    return joinForward(state,tr=>{if($head.after()<doc.content.size)killBuffer=doc.slice(selection.head,Math.min(doc.content.size,selection.head+2));dispatch?.(tr);},view)||true;
  }
  if(action==='delete'||action==='backspace'){
    if(from!==to)return cut(from,to);
    const forward=action==='delete';
    if(forward?offset===$head.parent.content.size:offset===0)return (forward?joinForward:joinBackward)(state,dispatch,view)||true;
    return send(state.tr.delete(forward?selection.head:$head.start()+charLeft(),forward?$head.start()+charRight():selection.head));
  }
  return false;
}
export const EmacsKeys=Extension.create({
  name:'emacsKeys',priority:1100,
  addStorage(){return {enabled:false,mark:null,goalX:null};},
  addProseMirrorPlugins(){const storage=this.storage;return [new Plugin({
    props:{handleKeyDown(view,event){
      if(!storage.enabled||event.isComposing||event.target.closest?.('input,textarea,select'))return false;
      const key=event.key.toLowerCase();let action;
      if(event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.shiftKey)action={a:'start',e:'end',b:'backward',f:'forward',p:'up',n:'down',d:'delete',h:'backspace',k:'kill',y:'yank',' ':'mark',g:'cancel',w:'cut'}[key];
      if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey)action={b:'word-left',f:'word-right',p:'up',n:'down',d:'kill-word',backspace:'backspace-word',w:'copy'}[key];
      if(!action)return false;return emacsAction(view.state,action,storage,tr=>view.dispatch(tr),view);
    }},
    state:{init:()=>null,apply(tr){if(storage.mark!==null&&tr.docChanged)storage.mark=tr.mapping.map(storage.mark);if((tr.selectionSet||tr.docChanged)&&!tr.getMeta(verticalMotion))storage.goalX=null;return null;}}
  })];}
});
