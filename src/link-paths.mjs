import Link from '@tiptap/extension-link';
import {linkedTarget} from '../lib/links.mjs';

export function hostedHref(href,base='/') {
  return linkedTarget(href) ? base+href.slice(1) : href;
}
// Store portable Borg links, but resolve them relative to this installation.
// The data attribute also preserves their identity when copying rich text.
export const BorgLink=Link.extend({
  addOptions(){return {...this.parent?.(),base:'/'};},
  addAttributes(){const attrs=this.parent();return {...attrs,href:{...attrs.href,
    parseHTML:element=>{const local=element.getAttribute('data-borg-href');return linkedTarget(local)?local:element.getAttribute('href');}
  }};},
  renderHTML(props){
    const attrs={...props.HTMLAttributes};
    if(linkedTarget(attrs.href)){attrs['data-borg-href']=attrs.href;attrs.href=hostedHref(attrs.href,this.options.base);}
    return this.parent({...props,HTMLAttributes:attrs});
  }
});
