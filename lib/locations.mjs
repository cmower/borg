// Workspace references are relative to one root. Only the opaque root ID is
// stored in pins, links and drafts. Never interpret an absolute user path here.
export const isOrg = id => /\.org$/i.test(id);
export function validRelative(value) {
  return typeof value==='string' && value.length<=4096 && value.split('/').every(part =>
    part && !/^[.]|[\\:*?"<>|\x00-\x1f]|[. ]$/.test(part) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}
export function splitDocumentId(id) {
  if(typeof id!=='string'||!/\.(?:borg|org)$/i.test(id))return null;
  const mount=/^@([0-9a-f]{16})\//.exec(id);
  const relative=mount?id.slice(mount[0].length):id;
  if(!validRelative(relative)||/^@[0-9a-f]{16}\//.test(relative))return null;
  return {rootId:mount?.[1]||'',relative};
}
export const fileId=(rootId,relative)=>rootId?'@'+rootId+'/'+relative:relative;
export const parentFolder=relative=>relative.split('/').slice(0,-1).join('/');
