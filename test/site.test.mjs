import test from 'node:test';
import assert from 'node:assert/strict';
import {pages} from '../site/pages.mjs';
import {headers} from '../scripts/site-policy.mjs';
import {completeBrowserFiles} from '../scripts/web-files.mjs';
import {previewSite} from '../scripts/preview-site.mjs';

test('landing pages use local assets and keep the demo separate from the folder editor', () => {
  const contents=pages();
  assert.match(contents['index.html'], /href="\/demo\/"/);
  assert.match(contents['index.html'], /href="\/open\/"/);
  for (const html of Object.values(contents)) {
    assert.doesNotMatch(html, /(?:href|src)="(?:https?:|\/\/)|<iframe|<form/i);
    assert.match(html, /name="referrer" content="no-referrer"/);
  }
  assert.match(headers['Content-Security-Policy'],/connect-src 'none'/);
  assert.match(headers['Content-Security-Policy'],/frame-ancestors 'none'/);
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
