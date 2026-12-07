import { isInTable, selectedRect, TableMap } from '@tiptap/pm/tables';
import { cellColour } from '../lib/cell-colour.mjs';

export function shadingCells(state, scope = 'cells') {
  if (!['cells','rows','columns','table'].includes(scope)) return [];
  let rect;
  if (state.selection.node?.type.spec.tableRole === 'table') {
    const table = state.selection.node, map = TableMap.get(table);
    rect = {table,map,tableStart:state.selection.from+1,top:0,left:0,bottom:map.height,right:map.width};
  } else {
    if (!isInTable(state)) return [];
    rect = selectedRect(state);
  }
  const {map, tableStart} = rect;
  const top = scope === 'columns' || scope === 'table' ? 0 : rect.top;
  const bottom = scope === 'columns' || scope === 'table' ? map.height : rect.bottom;
  const left = scope === 'rows' || scope === 'table' ? 0 : rect.left;
  const right = scope === 'rows' || scope === 'table' ? map.width : rect.right;
  // Include every intersecting merged cell once, including cells whose origin
  // lies above/left of a selected row/column. Never split or reshape the table.
  const positions = new Set();
  for (let row=top; row<bottom; row++) for (let col=left; col<right; col++) positions.add(tableStart + map.map[row*map.width+col]);
  return [...positions].map(pos => ({pos,node:state.doc.nodeAt(pos)}));
}

export function shadeTable(scope, value) {
  return ({state,tr,dispatch}) => {
    const colour = cellColour(value), cells = shadingCells(state,scope);
    if (!colour || !cells.length) return false;
    if (dispatch) for (const {pos,node} of cells) {
      if (node.attrs.backgroundColor !== colour) tr.setNodeMarkup(pos,undefined,{...node.attrs,backgroundColor:colour});
    }
    return true;
  };
}
