import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {unzipSync} from 'fflate';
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
const site=await buildSite({write:false});
for (const name of ['index.html','docs/index.html','privacy/index.html','download/index.html']) {
  assert.match(site[name],/href="\/site\.css\?v=[a-f0-9]{12}"/);
}
assert.match(site['index.html'],/src="\/site\.js\?v=[a-f0-9]{12}"/);
const web=unzipSync(site['Borg-browser.zip']);
assert.match(Buffer.from(web['index.html']).toString(),/href="\.\/borg\.svg"/);
assert.ok(web['borg.svg']?.length);
const notices=Buffer.from(site['notices.txt']);
assert.deepEqual(Buffer.from(web['notices.txt']),notices);
const text=notices.toString();
assert.match(text,/^Borg — Browser Org[\s\S]+Christopher E\. Mower[\s\S]+Third-party software licences/);
for(const name of ['react','katex','lucide-react','@tiptap/core','fflate'])assert.ok(text.includes(name+'@'),name);
assert.doesNotMatch(text,/@babel\/code-frame|@vitejs\/plugin-react|@resvg\/resvg-js/);
