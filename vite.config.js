import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {borgNotices} from './scripts/notices.mjs';
import {fileURLToPath} from 'node:url';
export default defineConfig(({mode})=>({
  ...(mode==='web'?{
    resolve:{alias:{'node:fs/promises':fileURLToPath(new URL('./src/browser/filesystem.mjs',import.meta.url)),'node:crypto':fileURLToPath(new URL('./src/browser/crypto.mjs',import.meta.url)),'node:path':'path-browserify'}},
    define:{'process.platform':JSON.stringify('browser')},
  }:{}),
  plugins:[react(),borgNotices(),...(mode==='web'?[{name:'borg-web-privacy',transformIndexHtml(){return [
    {tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',content:"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'"},injectTo:'head-prepend'},
    {tag:'meta',attrs:{name:'referrer',content:'no-referrer'},injectTo:'head-prepend'},
    {tag:'meta',attrs:{name:'robots',content:'noindex, nofollow, noarchive'},injectTo:'head-prepend'},
  ];}}]:[])],
  build:{rollupOptions:{output:{manualChunks:{editor:['@tiptap/react','@tiptap/starter-kit','@tiptap/extension-image','@tiptap/extension-placeholder']}}}},
}));
