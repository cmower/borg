import {splitDocumentId} from './locations.mjs';
import {linkedTarget, websiteHref} from './links.mjs';
import {guardLocalVariables, literal, orgBody, orgTimestamp} from './org-body.mjs';
import {closedDate} from './task-status.mjs';

export function orgFilename(id) {
  const path=splitDocumentId(id)?.relative;
  return path?path.replace(/\.(?:borg|org)$/i,'.org'):'';
}

// Links in the ZIP are relative to the exported file, including in physical subfolders.
function relative(from, to) {
  const dir = from.split('/').slice(0, -1), path = to.split('/');
  let i = 0;
  while (i < dir.length && dir[i] === path[i]) i++;
  return '../'.repeat(dir.length - i) + path.slice(i).join('/');
}

function sectionAnchor(id) {
  // Legacy section IDs need not be UUIDs. Keep them on one line and collision-free.
  return 'borg-s-' + id.replace(/[^A-Za-z0-9-]/gu, c => '_' + c.codePointAt(0).toString(16) + '_');
}
const referenceAnchor = id => 'borg-ref-' + id;
const line = value => literal(value).replace(/\n/g, ' ').trim();

function heading(section, depth) {
  const {status, priority, tags} = section;
  const names = new Set(tags.map(tag => tag.trim().replace(/[^\p{L}\p{N}_@#%]+/gu, '_')).filter(Boolean));
  let title = line(section.title) || 'Untitled section';
  // Preserve ordinary titles which happen to look like Org metadata.
  if ((!status && /^(TODO|NEXT|WAITING|STARTED|IN-PROGRESS|DONE|CANCELLED|CANCELED)(?:\s|$)/.test(title)) ||
      /^(?:COMMENT(?:\s|$)|\[#.\])/.test(title)) title = '\u200b' + title;
  if (!names.size && /\s+:[^\s]+:$/.test(title)) title += '\u200b';
  return ['*'.repeat(depth), status, priority && '[#' + priority + ']', title,
    names.size ? ':' + [...names].join(':') + ':' : ''].filter(Boolean).join(' ');
}

function repeater(repeat) {
  return ({step:'+', schedule:'++', completion:'.+'})[repeat.from] + repeat.every + repeat.unit[0];
}

function planning(section) {
  const {scheduled, deadline, repeat} = section, closed = closedDate(section);
  const interval = repeat ? ' ' + repeater(repeat) : '';
  const active = day => '<' + orgTimestamp(day).slice(1, -1) + interval + '>';
  return [closed && 'CLOSED: ' + orgTimestamp(closed), scheduled && 'SCHEDULED: ' + active(scheduled),
    deadline && 'DEADLINE: ' + active(deadline)].filter(Boolean).join(' ');
}

// Export a snapshot of a validated Borg document. No access to the original Org file is needed.
export function exportOrg(doc, {id = '', library = false, filenames} = {}) {
  const file = filenames?.get(id) || orgFilename(id);
  const pathTo = target => library ? relative(file, target) : target.split('/').at(-1);
  function destination(href) {
    if (typeof href !== 'string') return '';
    const internal = linkedTarget(href);
    if (!internal) {
      if (!/^(?:https?:\/\/|mailto:)/i.test(href)) return '';
      try { return websiteHref(href).replaceAll('[', '%5B').replaceAll(']', '%5D'); }
      catch { return ''; }
    }
    const other = filenames ? filenames.get(internal.id) : orgFilename(internal.id);
    if (!other) return '';
    const fragment = /^[\w-]{1,100}$/.test(internal.targetId) ? referenceAnchor(internal.targetId)
      : internal.sectionId ? '#' + sectionAnchor(internal.sectionId) : '';
    if (other === file && fragment) return fragment;
    return 'file:' + pathTo(other) + (fragment ? '::' + fragment : '');
  }

  // Keep the same stable targets even when files are downloaded separately.
  const options = {
    link: destination,
    image: src => /^\/assets-local\/[a-f0-9]{64}\.(?:png|jpg|gif|webp)$/.test(src)
      ? relative(library ? file : '', src.replace('/assets-local/', 'assets/')) : '',
    anchor(node) {
      const key = node.attrs?.referenceId;
      return key && /^[\w-]{1,100}$/.test(key) ? referenceAnchor(key) : '';
    }
  };
  const parts = ['#+TITLE: ' + line(doc.title) + '\n#+TODO: TODO | DONE CANCELLED'];
  const introduction = doc.body && orgBody(doc.body, options);
  if (introduction) parts.push(introduction);
  function write(sections, depth) {
    for (const section of sections) {
      const anchor = sectionAnchor(section.id);
      const lines = [heading(section, depth), planning(section)];
      lines.push(':PROPERTIES:', ':CUSTOM_ID: ' + anchor);
      // Org requires a date for an active repeater. Keep undated intervals as metadata.
      if (section.repeat && !section.scheduled && !section.deadline) lines.push(':BORG_REPEAT: ' + repeater(section.repeat));
      lines.push(':END:');
      if (section.completions?.length) {
        lines.push(':LOGBOOK:');
        for (const event of [...section.completions].reverse()) {
          lines.push('- State "DONE"       from "TODO"       ' + orgTimestamp(event.completedOn));
        }
        lines.push(':END:');
      }
      lines.push(orgBody(section.body, options));
      parts.push(lines.filter(Boolean).join('\n'));
      write(section.children, depth + 1);
    }
  }
  write(doc.sections, 1);
  return guardLocalVariables(parts.join('\n\n') + '\n');
}
