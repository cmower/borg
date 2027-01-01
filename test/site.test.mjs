import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {pages} from '../site/pages.mjs';
import {shouldOpenWorkspace} from '../site/arrival.mjs';
import {notices} from '../scripts/notices.mjs';
import {headers} from '../scripts/site-policy.mjs';
import {completeBrowserFiles} from '../scripts/web-files.mjs';
import {previewSite} from '../scripts/preview-site.mjs';
import {repositoryURL,releasesURL,reportIssueURL} from '../lib/project-links.mjs';

function profile() {
  const values=new Map();
  return {
    isSecureContext:true, navigator:{locks:{request(){}}},
    location:{hash:''}, showDirectoryPicker(){throw new Error('Unexpected folder picker');}, indexedDB:{},
    localStorage:{getItem:key=>values.get(key), setItem:(key,value)=>values.set(key,value)},
  };
}

test('only the first visit shows the introduction, with an explicit home link for later',async()=>{
  const env=profile();
  let checks=0;
  const noFolder=async()=>{checks++;return false;};
  assert.equal(await shouldOpenWorkspace(env,noFolder),false);
  assert.equal(await shouldOpenWorkspace(env,noFolder),true);
  assert.equal(checks,1);
  env.location.hash='#home';
  assert.equal(await shouldOpenWorkspace(env,noFolder),false);
  assert.equal(await shouldOpenWorkspace(profile(),async()=>true),true);
  for(const [name,html] of Object.entries(pages())) {
    assert.match(html,/href="\/#home"/);
    assert.equal(html.includes('src="/site.js"'),name==='index.html');
  }
});

test('a pre-existing browser library skips the homepage without creating or opening documents',async()=>{
  const env=profile();
  delete env.showDirectoryPicker;
  env.FileSystemFileHandle=class {createWritable(){}};
  const lookups=[];
  env.navigator.storage={getDirectory:async()=>({
    getDirectoryHandle:async(name,options)=>{lookups.push([name,options]);return {};},
  })};
  assert.equal(await shouldOpenWorkspace(env),true);
  assert.deepEqual(lookups,[['borg-library-v1',{create:false}]]);
});

test('blocked storage leaves the homepage usable and a saved folder still works without localStorage',async()=>{
  const env=profile();
  Object.defineProperty(env,'localStorage',{get(){throw new Error('Denied');}});
  assert.equal(await shouldOpenWorkspace(env,async()=>{throw new Error('Denied');}),false);
  assert.equal(await shouldOpenWorkspace(env,async()=>true),true);
  env.isSecureContext=false;
  assert.equal(await shouldOpenWorkspace(env,async()=>true),false);
});

test('landing pages use local assets and keep the demo separate from the folder editor', () => {
  const contents=pages();
  assert.match(contents['index.html'], /href="\/demo\/"/);
  assert.match(contents['index.html'], /href="\/open\/"/);
  assert.match(contents['index.html'], /Your files stay on your computer/);
  assert.match(contents['docs/index.html'], /Firefox/);
  assert.match(contents['privacy/index.html'], /Clearing site data/);
  assert.match(contents['index.html'], /No sign-up or installation required/);
  for (const [name,html] of Object.entries(contents)) {
    assert.match(html, /<footer>.*class="byline">\s*<p>Borg · Browser Org Mode<\/p>\s+<p>Created by <a href="https:\/\/cmower\.github\.io\/".*?>Christopher E\. Mower<\/a><\/p>/);
    assert.match(html, /href="\/notices\.txt">Licences<\/a>/);
    // Only deliberate clicks may leave the site. No remote scripts, images,
    // prefetches, dynamic query parameters or referrer data.
    const destinations=[];
    const local=html.replace(/<a\b[^>]* href="(https?:\/\/[^"]+)"[^>]*>/gi,(link,url)=>{
      assert.match(link,/target="_blank" rel="noopener noreferrer"/);
      destinations.push(url);
      return '';
    });
    const primaryLinks={'index.html':[repositoryURL],'download/index.html':[releasesURL]};
    assert.deepEqual(destinations,[...(primaryLinks[name]||[]),'https://cmower.github.io/',reportIssueURL]);
    assert.doesNotMatch(local, /(?:href|src)="(?:https?:|\/\/)|<iframe|<form/i);
    assert.match(html, /name="referrer" content="no-referrer"/);
  }
  assert.match(headers['Content-Security-Policy'],/connect-src 'none'/);
  assert.match(headers['Content-Security-Policy'],/frame-ancestors 'none'/);
});

test('the homepage links directly to Org file instructions and desktop downloads',()=>{
  const site=pages();
  const intro=site['index.html'].match(/<section class="intro">([\s\S]*?)<\/section>/)[1];
  assert.match(intro,/href="\/docs\/#org-files".*Edit \.org files directly/);
  assert.match(intro,/href="\/download\/#desktop".*Borg Desktop for Windows, macOS and Linux/);
  const guide=site['docs/index.html'];
  assert.match(guide,/<h2 id="org-files">Edit Org files with Emacs/);
  assert.match(guide,/switch between <strong>Inline<\/strong> and <strong>Display<\/strong>/);
  assert.match(guide,/Choose <strong>Import<\/strong> in the sidebar/);
  assert.match(guide,/<strong>Export<\/strong> → <strong>Export library as \.org \(ZIP\)<\/strong>/);
  for (const page of [guide,site['privacy/index.html']]) {
    assert.match(page,/<strong>Export<\/strong> → <strong>Download library ZIP<\/strong>/);
  }
  assert.match(site['download/index.html'],/<h2 id="desktop">.*Borg Desktop/);
});

test('notices credit Borg first and preserve only the licences for shipped code and assets', () => {
  const root=fileURLToPath(new URL('../',import.meta.url));
  const source=notices(root,[
    {type:'chunk',modules:{
      'node_modules/react/index.js':{renderedLength:100},
      'node_modules/react-dom/client.js':{renderedLength:50},
      'node_modules/@vitejs/plugin-react/index.js':{renderedLength:0},
      'src/main.jsx':{renderedLength:80},
    }},
    {type:'asset',fileName:'assets/KaTeX_Main-Regular-abc.woff2',
      originalFileNames:['node_modules/katex/dist/fonts/KaTeX_Main-Regular.woff2']},
  ]);
  const licence=readFileSync(new URL('../LICENSE',import.meta.url),'utf8').trim().replaceAll('\r\n','\n');
  assert.ok(source.startsWith('Borg — Browser Org\n\n'+licence));
  assert.match(source,/Christopher E\. Mower[\s\S]+Third-party software licences/);
  assert.match(source,/react@\d/);
  assert.match(source,/react-dom@\d/);
  assert.equal(source.match(/Copyright \(c\) Meta Platforms/g)?.length,1);
  assert.match(source,/SIL OPEN FONT LICENSE Version 1.1/);
  assert.doesNotMatch(source,/@vitejs|@babel|resvg|lucide-react/);
});

test('the home page links to GitHub and keeps the star invitation in the tooltip',()=>{
  assert.equal(repositoryURL,'https://github.com/cmower/borg');
  const html=pages()['index.html'];
  const links=html.match(/<a class="github-link"[^>]*>.*?<\/a>/g);
  assert.equal(links?.length,1);
  assert.ok(links[0].includes(`href="${repositoryURL}"`));
  assert.match(links[0],/aria-label="GitHub[^"]+" title="Star on GitHub"/);
  assert.equal(links[0].replace(/<[^>]+>/g,''),'GitHub');
});

test('issue reporting links to the public GitHub chooser without a query or document hash',()=>{
  assert.equal(reportIssueURL,'https://github.com/cmower/borg/issues/new/choose');
  assert.equal(releasesURL,'https://github.com/cmower/borg/releases/latest');
});

test('browser packaging rejects unexpected files before copying any extras', async () => {
  for (const name of ['note.borg','assets/.env','private.org','app.js.map','assets/backup.zip','assets/history/private.js']) {
    await assert.rejects(completeBrowserFiles({[name]:new Uint8Array()}),/Unexpected browser asset/);
  }
});

test('the preview never serves project paths or local Borg API routes', async t=>{
  const server=previewSite();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  for (const route of ['/api/config','/api/documents','/.git/config','/package.json','/src/main.jsx','/notes.borg','/_headers']) {
    const response=await fetch(base+route);
    assert.equal(response.status,404);
  }
  assert.equal((await fetch(base+'/open/',{method:'POST'})).status,405);
  const redirect=await fetch(base+'/demo',{redirect:'manual'});
  assert.equal(redirect.headers.get('location'),'/demo/');
});
