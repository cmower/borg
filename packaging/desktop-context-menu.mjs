export function editingContextMenu(params,contents) {
  // Non-editable controls retain Borg's document, folder and template menus.
  if(!params.isEditable)return [];
  const items=[];
  if(params.misspelledWord){
    for(const suggestion of params.dictionarySuggestions||[])items.push({label:suggestion,click:()=>contents.replaceMisspelling(suggestion)});
    if(!params.dictionarySuggestions?.length)items.push({label:'No spelling suggestions',enabled:false});
    items.push({label:'Add to dictionary',click:()=>contents.session.addWordToSpellCheckerDictionary(params.misspelledWord)},{type:'separator'});
  }
  const flags=params.editFlags||{};
  for(const [role,flag] of [['undo','canUndo'],['redo','canRedo'],['cut','canCut'],['copy','canCopy'],['paste','canPaste'],['selectAll','canSelectAll']]){
    if(role==='cut'||role==='selectAll')items.push({type:'separator'});
    items.push({role,enabled:flags[flag]!==false});
  }
  return items;
}
