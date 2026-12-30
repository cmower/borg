import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';

const read = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n').trim();

// Use the last node_modules segment, including for pnpm's nested package paths.
function packageRoot(id, root) {
  const file = path.resolve(root, id.split('?')[0]).replaceAll('\\', '/');
  const parent = file.lastIndexOf('/node_modules/');
  if (parent < 0) return;
  const parts = file.slice(parent + '/node_modules/'.length).split('/');
  return file.slice(0, parent) + '/node_modules/' + parts.slice(0, parts[0].startsWith('@') ? 2 : 1).join('/');
}

// Vite emits small runtime helpers as virtual modules. Its full licence file
// also covers the build tools themselves, which are never sent to the browser.
function helperNotices(root, vite, commonJS, add) {
  if (!vite && !commonJS) return;
  const text = read(path.join(root, 'node_modules/vite/LICENSE.md'));
  if (vite) {
    const end = text.indexOf('\n# Licenses of bundled dependencies');
    if (end < 0) throw new Error('Review the Vite runtime licence');
    add('Vite browser helpers', text.slice(0, end).trim());
  }
  if (commonJS) {
    const section = text.split(/^## /m).find(s => s.split('\n')[0].includes('@rollup/plugin-commonjs'));
    const licence = section?.split('\n').filter(line => line.startsWith('>')).map(line => line.replace(/^> ?/, '')).join('\n');
    if (!licence?.includes('Copyright')) throw new Error('Review the Rollup CommonJS helper licence');
    add('Rollup CommonJS helpers', licence);
  }
}

export function notices(root, outputs) {
  const dirs = new Set(), groups = new Map();
  let vite = false, commonJS = false, mathFonts = false;
  function add(label, text) {
    if (!groups.has(text)) groups.set(text, new Set());
    groups.get(text).add(label);
  }
  function track(id) {
    const dir = packageRoot(id, root);
    if (dir) dirs.add(dir);
  }
  for (const file of outputs) {
    if (file.type === 'asset') {
      for (const source of file.originalFileNames) track(source);
      if (/\/KaTeX_.*\.(woff2?|ttf)$/.test(file.fileName)) mathFonts = true;
      continue;
    }
    for (const [id, module] of Object.entries(file.modules)) {
      if (!module.renderedLength) continue;
      if (id.startsWith('\0vite/')) vite = true;
      else if (id === '\0commonjsHelpers.js') commonJS = true;
      else if (!id.startsWith('\0')) track(id);
    }
  }
  for (const dir of [...dirs].sort()) {
    const {name, version} = JSON.parse(read(path.join(dir, 'package.json')));
    const files = readdirSync(dir, {withFileTypes:true}).filter(f => f.isFile() && /^(licen[cs]e|copying|notice)([.-]|$)/i.test(f.name));
    if (!files.some(f => !/^notice/i.test(f.name))) throw new Error('Missing bundled licence for ' + name);
    for (const file of files) add(name + '@' + version, read(path.join(dir, file.name)));
  }
  helperNotices(root, vite, commonJS, add);
  if (mathFonts) add('KaTeX fonts', read(path.join(root, 'scripts/KaTeX-fonts-OFL.txt')));
  const sections = [...groups].map(([text, labels]) => [...labels].sort().join('\n') + '\n\n' + text).sort();
  if (!sections.length) throw new Error('No third-party notices found in the Borg build');
  return 'Borg — Browser Org\n\n' + read(path.join(root, 'LICENSE')) +
    '\n\n\nThird-party software licences\n\n' + sections.join('\n\n--------------------\n\n') + '\n';
}

export function borgNotices() {
  return {
    name: 'borg-notices',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const source = notices(this.environment.config.root, Object.values(bundle));
        this.emitFile({type:'asset', fileName:'notices.txt', source});
      },
    },
  };
}
