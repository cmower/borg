import test from 'node:test';
import assert from 'node:assert/strict';
import {editingContextMenu} from '../packaging/desktop-context-menu.mjs';

test('spelling suggestions replace the clicked word and can add it to the local dictionary',()=>{
  const replaced=[],added=[],contents={replaceMisspelling:word=>replaced.push(word),session:{addWordToSpellCheckerDictionary:word=>added.push(word)}};
  const menu=editingContextMenu({isEditable:true,misspelledWord:'procurment',dictionarySuggestions:['procurement','procurer'],editFlags:{canUndo:false,canRedo:false,canCopy:true,canPaste:true}},contents);
  menu[0].click();menu.find(item=>item.label==='Add to dictionary').click();
  assert.deepEqual(replaced,['procurement']);assert.deepEqual(added,['procurment']);
  assert.equal(menu.find(item=>item.role==='undo').enabled,false);assert.equal(menu.find(item=>item.role==='copy').enabled,true);
  assert.deepEqual(menu.filter(item=>item.role).map(item=>item.role),['undo','redo','cut','copy','paste','selectAll']);
});
test('ordinary editing menus work without suggestions; non-editable controls keep their custom menus',()=>{
  assert.deepEqual(editingContextMenu({isEditable:false},{}),[]);
  assert.equal(editingContextMenu({isEditable:true},{}).filter(item=>item.role).length,6);
  const menu=editingContextMenu({isEditable:true,misspelledWord:'borgword',dictionarySuggestions:[]},{});
  assert.equal(menu[0].label,'No spelling suggestions');assert.equal(menu[0].enabled,false);
});
