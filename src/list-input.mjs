import {InputRule,wrappingInputRule} from '@tiptap/react';
import {BulletList} from '@tiptap/extension-list';

// Wait for the item's text so "- " does not consume the start of "- [ ] ".
export function typedListPrefix(text,kind) {
  if(kind==='task') {
    const match=/^(\s*(?:[-+*]\s)?\[([ xX-])\]\s+)(\S.*)$/.exec(text);
    return match?{length:match[1].length,checked:/x/i.test(match[2]),partial:match[2]==='-'}:null;
  }
  const match=/^(\s*[-+*]\s)(\S.*)$/.exec(text);
  if(!match||/^\[(?:[ xX-](?:\](?:\s.*)?)?)?$/.test(match[2]))return null;
  return {length:match[1].length};
}
export function typedListRule(type,kind) {
  const wrapping=wrappingInputRule({find:/^$/,type,getAttributes:match=>kind==='task'?{checked:match.data.checked,partial:match.data.partial}:{}});
  return new InputRule({
    find:text=>{const data=typedListPrefix(text,kind);return data?{index:0,text,data}:null;},
    handler:props=>wrapping.handler({...props,range:{from:props.range.from,to:props.range.from+props.match.data.length}}),
  });
}
export const BorgBulletList=BulletList.extend({addInputRules(){return [typedListRule(this.type,'bullet')];}});
