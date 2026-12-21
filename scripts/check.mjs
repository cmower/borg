import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';

// Keep this identical for manual checks and the Git hook. The local checks
// never replace the files served by a running Borg instance.
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const tests=spawnSync(process.execPath,['--test','test/*.test.mjs','experiments/local-notes/test.mjs'],{stdio:'inherit'});
if(tests.error)throw tests.error;
if(tests.status!==0)process.exit(tests.status??1);

for(const options of [{mode:'production'},{mode:'web',base:'./'}]){
  console.log('Checking '+options.mode+' build…');
  await build({...options,build:{write:false}});
}
