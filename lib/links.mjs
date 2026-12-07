export const documentHref = id => '/#document=' + encodeURIComponent(id);
export function linkedDocument(href) {
  if(typeof href!=='string'||!href.startsWith('/#document='))return null;
  try { return decodeURIComponent(href.slice('/#document='.length)); } catch { return null; }
}
export function websiteHref(input) {
  let value=input.trim();
  if(!/^[a-z][a-z\d+.-]*:/i.test(value))value='https://'+value;
  let url;try{url=new URL(value);}catch{throw new Error('Enter a website address, such as google.com or https://example.com.');}
  if(!['https:','http:','mailto:'].includes(url.protocol)||(['https:','http:'].includes(url.protocol)&&!url.hostname))throw new Error('Use a website address or a mailto: email link.');
  return url.href;
}
