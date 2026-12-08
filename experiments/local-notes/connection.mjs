// Only a FileSystemDirectoryHandle is retained. No file names, note text, or IDs.
export async function connection(action,handle) {
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('local-notes-test-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('connection');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('connection',action==='get'?'readonly':'readwrite'),store=tx.objectStore('connection');
    const req=action==='get'?store.get('folder'):action==='set'?store.put(handle,'folder'):store.delete('folder');
    tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Browser storage is unavailable.'));
  });}finally{db.close();}
}
