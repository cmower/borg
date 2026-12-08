import fs from 'node:fs/promises';
import path from 'node:path';

// File System Access test double backed by a disposable real directory.
// Writes become visible only on close, matching createWritable's commit boundary.
export function directoryHandle(root, faults={}) {
  function check(){if(faults.denied)throw new DOMException('Denied','NotAllowedError');}
  async function kind(file){try{return (await fs.stat(file)).isDirectory()?'directory':'file';}catch(e){if(e.code==='ENOENT')return null;throw e;}}
  function directory(dir){return {kind:'directory',name:path.basename(dir),
    async getDirectoryHandle(name,{create=false}={}){check();const file=path.join(dir,name),type=await kind(file);if(type==='file')throw new DOMException('File','TypeMismatchError');if(!type){if(!create)throw new DOMException('Missing','NotFoundError');await fs.mkdir(file);}return directory(file);},
    async getFileHandle(name,{create=false}={}){check();const file=path.join(dir,name),type=await kind(file);if(type==='directory')throw new DOMException('Directory','TypeMismatchError');if(!type){if(!create)throw new DOMException('Missing','NotFoundError');await fs.writeFile(file,'',{flag:'wx'});}return {
      kind:'file',name,
      async getFile(){check();return new File([await fs.readFile(file)],name,{lastModified:(await fs.stat(file)).mtimeMs});},
      async createWritable(){check();let staged;return {
        async write(value){check();if(faults.write?.(file))throw new Error('Disk full');staged=typeof value==='string'?Buffer.from(value):Buffer.from(value);},
        async close(){check();if(faults.close?.(file))throw new Error('Commit failed');await fs.writeFile(file,staged);},
        async abort(){faults.aborts=(faults.aborts||0)+1;}
      };}
    };},
    async *entries(){check();for(const entry of await fs.readdir(dir,{withFileTypes:true}))yield [entry.name,entry.isDirectory()?directory(path.join(dir,entry.name)):{kind:'file',name:entry.name}];},
    async removeEntry(name){check();const file=path.join(dir,name);if(await kind(file)==='directory')await fs.rmdir(file);else await fs.unlink(file);}
  };}
  return directory(root);
}
