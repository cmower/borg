import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {buildSite} from './build-site.mjs';

// Keep this identical for manual checks and the Git hook. The local checks
// never replace the files served by a running Borg instance.
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const tests=spawnSync(process.execPath,['--test','test/*.test.mjs','experiments/local-notes/test.mjs'],{stdio:'inherit'});
if(tests.error)throw tests.error;
if(tests.status!==0)process.exit(tests.status??1);

console.log('Checking production build…');
await build({mode:'production',build:{write:false}});
console.log('Checking web build, self-hosted ZIP and demo site…');
await buildSite({write:false});
