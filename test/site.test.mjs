import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {pages} from '../site/pages.mjs';
import {notices} from '../scripts/notices.mjs';
import {headers} from '../scripts/site-policy.mjs';
import {completeBrowserFiles} from '../scripts/web-files.mjs';
import {previewSite} from '../scripts/preview-site.mjs';
import {repositoryURL,releasesURL,reportIssueURL} from '../lib/project-links.mjs';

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
