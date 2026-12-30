// Prefer a user-selected folder. Firefox exposes the same directory API for
// site storage, but cannot grant write access to an arbitrary local folder.
export function storageMode(env) {
  if(!env.isSecureContext || !env.navigator.locks?.request) return 'unsupported';
  if(typeof env.showDirectoryPicker==='function' && env.indexedDB) return 'folder';
  if(env.navigator.storage?.getDirectory && env.FileSystemFileHandle?.prototype.createWritable) return 'browser';
  return 'unsupported';
}

export async function browserDirectory(storage, create=false) {
  const root=await storage.getDirectory();
  try {
    return await root.getDirectoryHandle('borg-library-v1',{create});
  } catch(error) {
    if(!create && error.name==='NotFoundError') return null;
    throw error;
  }
}

const name='borg-local-folder-v1';
// Check for folders saved before the site started skipping the introduction.
// Listing databases first avoids creating one on a first visit.
export async function hasSavedFolder() {
  if (indexedDB.databases && !(await indexedDB.databases()).some(db=>db.name===name)) return false;
  return Boolean(await connection('get'));
}

export async function connection(action, handle) {
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open(name,1);req.onupgradeneeded=()=>req.result.createObjectStore('connection');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try { return await new Promise((resolve,reject)=>{
    const tx=db.transaction('connection',action==='get'?'readonly':'readwrite'),store=tx.objectStore('connection');
    const req=action==='get'?store.get('folder'):action==='set'?store.put(handle,'folder'):store.delete('folder');
    tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Could not remember this folder.'));
  }); } finally {db.close();}
}
