import {guardLocalVariables, literal} from './org-body.mjs';
import {unsupported} from './native-org-inline.mjs';

const affiliate = /^[ \t]*#\+(?:CAPTION(?:\[[^\]]*\])?|ATTR_[\w-]+|NAME|LABEL|PLOT|RESULTS):/i;
const captionLine = /^([ \t]*#\+CAPTION:[ \t]*)(.*?)([ \t]*)$/i;
const nameLine = /^[ \t]*#\+NAME:[ \t]*(\S+)[ \t]*$/i;
export const borgName = /^borg-ref-([\w-]{1,100})$/;

// Keep affiliated directives attached to their block through adjacent edits.
export function affiliates(lines, first) {
  let at = first;
  while (at && lines[at-1].kind === 'directive' && affiliate.test(lines[at-1].text)) at--;
  const before = lines.slice(at, first);
  const caption = before.find(line => captionLine.test(line.text));
  const attrs = {caption:caption?.text.match(captionLine)[2].slice(0,2000) || ''};
  const name = before.find(line => nameLine.test(line.text))?.text.match(nameLine)[1];
  if (name) {
    const id = borgName.exec(name)?.[1] || 'org-name-' + name.replace(/[^a-zA-Z0-9-]/gu, c => '_' + c.codePointAt(0).toString(16) + '_');
    if (id.length <= 100) attrs.referenceId = id;
  }
  return {at, before, caption, attrs, name};
}

export function captions(block, value, eol, kind) {
  const {before = [], caption} = block || {};
  if ((block?.node.attrs.caption || '') === value) return before;
  if (/[\r\n\u2028\u2029]/.test(value) || guardLocalVariables(literal(value)) !== value ||
      before.filter(line => /#\+CAPTION/i.test(line.text)).length > (caption ? 1 : 0) ||
      caption?.text.match(captionLine)[2].length > 2000) unsupported('This ' + kind + ' caption needs Org syntax.');
  if (!caption) return [...before, {text:'#+CAPTION: ' + value, eol}];
  if (!value) return before.filter(line => line !== caption);
  const text = caption.text.replace(captionLine, (_, prefix, old, tail) => prefix + value + tail);
  return before.map(line => line === caption ? {...line, text} : line);
}
