import {documentHref, linkedTarget} from './links.mjs';
import {fileId, splitDocumentId} from './locations.mjs';
import {affiliates, borgName} from './native-org-affiliates.mjs';
import {orgInlineMathMatches, readDisplayMath} from './org-math.mjs';
import {visitDocumentBodies, visitBody} from './references.mjs';

// Stable even when a sibling is added or a heading moves. The same value can be
// computed for a file:other.org::#anchor link without opening the other file.
export function anchorId(key, custom = true) {
  const encoded = encodeURIComponent(key);
  if (encoded.length <= 90) return (custom ? 'org-key-' : 'org-id-') + encoded;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return 'org-long-' + (hash >>> 0).toString(36);
}

// Resolve only local document links. A mounted library's prefix is outside
// the path, so even a relative link cannot walk up into another library.
function resolveFile(id, path) {
  const location = splitDocumentId(id);
  if (!location) return '';
  const parts = location.relative.split('/');
  parts.pop();
  if (!/\.(org|borg)$/i.test(path) || /[\\:\0-\x1f]/.test(path) || /^[~/]/.test(path)) return '';
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.pop()) return '';
    } else if (part !== '.') {
      if (!part || part.startsWith('.') || /^@[a-f0-9]{16}$/i.test(part)) return '';
      parts.push(part);
    }
  }
  const target = fileId(location.rootId, parts.join('/'));
  return splitDocumentId(target)?.rootId === location.rootId ? target : '';
}

function relativeFile(id, other) {
  const current = splitDocumentId(id), target = splitDocumentId(other);
  if (!current || !target || target.rootId !== current.rootId) return '';
  const parts = current.relative.split('/'), destinations = target.relative.split('/');
  parts.pop();
  let i = 0;
  while (i < parts.length && parts[i] === destinations[i]) i++;
  const path = '../'.repeat(parts.length - i) + destinations.slice(i).join('/');
  return resolveFile(id, path) === other ? path.replaceAll('%','%25') : '';
}

export function nativeLinks(id, anchors, headings) {
  const targets = new Map(), names = new Map(), required = new Set(), inlineIds = new Set();
  function register(name, sectionId, referenceId) {
    targets.set(name, targets.has(name) ? '' : documentHref(id,sectionId,referenceId));
    names.set(referenceId,name);
  }
  // References can precede their targets, including in the introduction.
  function index(lines, sectionId) {
    for (let i=0; i<lines.length; i++) {
      if (lines[i].kind) continue;
      const first = i, text = lines[i].text;
      const display = readDisplayMath(lines,i);
      if (display) i = display.end - 1;
      else if (text.includes('<<borg-ref-')) {
        for (const {data:{referenceId}} of orgInlineMathMatches(text)) {
          if (referenceId) register('borg-ref-' + referenceId,sectionId,referenceId);
        }
      }
      if (lines[first-1]?.kind !== 'directive' || !display && !/^\s*\|/.test(text)) continue;
      const {name,attrs:{referenceId}} = affiliates(lines,first);
      // Keep arbitrary Org names in the source, but never emit an active
      // link scheme (elisp:, shell:, file:, etc.) as a local block reference.
      if (!referenceId || !/^(?:(?:eq|fig|tab|tbl):)?[\p{L}\p{N}_.-]+$/u.test(name)) continue;
      register(name,sectionId,referenceId);
    }
  }
  // Add a name to an existing unnamed equation only on its first reference.
  function prepare(doc) {
    const equations = new Set(), referenced = new Set();
    visitDocumentBodies(doc, body => visitBody(body, node => {
      if (node.type === 'equation' || node.type === 'inlineEquation') equations.add(node.attrs.referenceId);
      if (node.type === 'inlineEquation') inlineIds.add(node.attrs.referenceId);
      for (const mark of node.marks || []) {
        const target = mark.type === 'link' && linkedTarget(mark.attrs?.href);
        if (target?.id === id && target.targetId) referenced.add(target.targetId);
      }
    }));
    for (const key of referenced) if (equations.has(key) && !names.has(key)) required.add(key);
  }
  const hasBorgName = key => required.has(key) || names.get(key) === 'borg-ref-' + key;
  function needsName(node) {
    return required.size && node && (required.has(node.attrs?.referenceId) || node.content?.some(needsName));
  }
  function resolve(href) {
    if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
    try { href = decodeURIComponent(href); } catch { return ''; }
    if (targets.has(href)) return targets.get(href);
    if (href.startsWith('id:') || href.startsWith('#')) {
      const key = href.replace(/^(id:|#)/,'');
      return anchors.has(key) ? documentHref(id, anchors.get(key)) : '';
    }
    if (href.startsWith('*')) {
      const section = headings.get(href.replace(/^\*+\s*/, ''));
      return section ? documentHref(id, section) : '';
    }
    const [path, fragment, extra] = href.replace(/^file:/i, '').split('::');
    const other = resolveFile(id, path);
    if (!other || extra !== undefined) return '';
    if (!fragment) return documentHref(other);
    if (other === id && targets.has(fragment)) return targets.get(fragment);
    const ref = borgName.exec(fragment);
    if (ref && /\.org$/i.test(path)) return documentHref(other,'',ref[1]);
    if (other === id) return resolve(fragment.startsWith('#') ? fragment : '*' + fragment);
    if (fragment.startsWith('#') && /\.org$/i.test(path)) return documentHref(other, anchorId(fragment.slice(1)));
    return '';
  }

  function read(href, label, raw) {
    const url = resolve(href);
    return url ? {type:'text', text:label, marks:[{type:'link', attrs:{href:url}}]} : {type:'text', text:raw};
  }

  function write(href) {
    if (!href || /[\[\]\r\n]/.test(href)) return '';
    if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
    const other = linkedTarget(href);
    if (!other) return '';
    const path = relativeFile(id, other.id);
    if (!path || /[\[\]]/.test(path)) return '';
    if (other.targetId) {
      if (!/^[\w-]{1,100}$/.test(other.targetId) || !/\.org$/i.test(other.id)) return '';
      const name = 'borg-ref-' + other.targetId;
      if (other.id !== id) return 'file:' + path + '::' + name;
      if (required.has(other.targetId)) return name;
      const original = names.get(other.targetId);
      return original && targets.get(original) ? original : '';
    }
    if (!other.sectionId) return 'file:' + path;
    if (other.sectionId.startsWith('org-id-') && id === other.id) {
      const key = other.sectionId.slice(7);
      return resolve('id:' + key) === href ? 'id:' + key : '';
    }
    if (!other.sectionId.startsWith('org-key-')) return '';
    const key = other.sectionId.slice(8);
    if (!key || !/\.org$/i.test(other.id)) return '';
    if (id === other.id && resolve('#' + key) !== href) return '';
    return (id === other.id ? '' : 'file:' + path + '::') + '#' + key;
  }
  return {read, write, index, prepare, required, hasBorgName, needsName, inlineIds};
}
