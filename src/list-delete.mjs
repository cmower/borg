import {Extension} from '@tiptap/react';
import {joinTextblockForward} from '@tiptap/pm/commands';
import {closeHistory} from '@tiptap/pm/history';

// The default forward join can wrap a paragraph after a list in a new item.
// At that boundary, join its text directly into the current item instead.
export function deleteListBoundary(state,dispatch) {
  const cursor=state.selection.$cursor;
  if(!cursor||cursor.parent.type.name!=='paragraph'||cursor.parentOffset!==cursor.parent.content.size)return false;
  let insideItem=false;
  for(let depth=cursor.depth-1;depth>0;depth--)if(['listItem','taskItem'].includes(cursor.node(depth).type.name))insideItem=true;
  if(!insideItem)return false;
  for(let depth=cursor.depth;depth>0;depth--){
    const parent=cursor.node(depth-1),nextIndex=cursor.indexAfter(depth-1);
    if(nextIndex<parent.childCount)return parent.child(nextIndex).type.name==='paragraph'&&joinTextblockForward(state,dispatch?tr=>dispatch(closeHistory(tr)):undefined);
    if(parent.type.spec.isolating)return false;
  }
  return false;
}
export const ListDeleteBoundary=Extension.create({
  name:'listDeleteBoundary',priority:110,
  addKeyboardShortcuts(){const remove=()=>this.editor.commands.command(({state,dispatch})=>deleteListBoundary(state,dispatch));return {Delete:remove,'Mod-Delete':remove};},
});
