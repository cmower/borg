export function documentHref(id, sectionId = '', targetId = '') {
  const params = new URLSearchParams({ document: id });
  if (sectionId) params.set('section', sectionId);
  if (targetId) params.set('target', targetId);
  // Keep the original document URL encoding for compatibility with existing links.
  return '/#' + params.toString().replaceAll('+', '%20');
}
export function linkedTarget(href) {
  if (typeof href !== 'string' || !href.startsWith('/#document=')) return null;
  try {
    // decodeURIComponent also detects malformed escapes (URLSearchParams tolerates them).
    decodeURIComponent(href);
    const params = new URLSearchParams(href.slice(2)), id = params.get('document');
    return id ? { id, sectionId: params.get('section') || '', targetId: params.get('target') || '' } : null;
  } catch { return null; }
}
export const linkedDocument = href => linkedTarget(href)?.id || null;
export function websiteHref(input) {
  let value = input.trim();
  if (!/^[a-z][a-z\d+.-]*:/i.test(value)) value = 'https://' + value;
  let url; try { url = new URL(value); } catch { throw new Error('Enter a website address, such as google.com or https://example.com.'); }
  if (!['https:', 'http:', 'mailto:'].includes(url.protocol) || (['https:', 'http:'].includes(url.protocol) && !url.hostname)) throw new Error('Use a website address or a mailto: email link.');
  return url.href;
}
