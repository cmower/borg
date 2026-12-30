// Builds self-contained browser-app distributions. No runtime dependency install on the destination.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {electronRuntime,electronVersion} from './electron-runtime.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const target=process.argv[2]||`${process.platform}-${process.arch}`;
const desktop=process.argv.includes('--desktop'),appName=desktop?'Borg Desktop':'Borg';
const runtimes={
  'win32-x64':['win-x64.zip','7f8cb5585b380e593928948c25f94dedea987f5f5a8d51fbbf3b2a1511cc8772'],
  'darwin-arm64':['darwin-arm64.tar.gz','fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6'],
  'darwin-x64':['darwin-x64.tar.gz','fea7684ed898b204119a840a8283e7062eb61c5a185c1965996d2ebfc36ef666'],
  'linux-x64':['linux-x64.tar.xz','2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369'],
  'linux-arm64':['linux-arm64.tar.xz','2887a787e600588c0bac69748f8544b5627aff1e6957634225e6f59940297d7b'],
};
if(!runtimes[target]) throw new Error(`Unsupported target: ${target}`);
const win=target.startsWith('win32'),mac=target.startsWith('darwin');
if(win && process.platform!=='win32') throw new Error('Build Windows installers on Windows.');
if(!win && process.platform==='win32') throw new Error('Build macOS/Linux archives on a Unix host to preserve executable permissions.');
const version=JSON.parse(await fs.readFile(path.join(repo,'package.json'),'utf8')).version;
if(!/^\d+\.\d+\.\d+$/.test(version))throw new Error('Installer versions must use major.minor.patch, for example 0.2.0.');
const nodeVersion='24.23.0';
const cache=path.join(repo,'.cache','packaging'), output=path.join(repo,'release');
await fs.mkdir(cache,{recursive:true});await fs.mkdir(output,{recursive:true});
const staging=await fs.mkdtemp(path.join(process.env.BORG_PACKAGE_TMP || cache,'borg-build-'));
const bundle=path.join(staging,'distribution');
const payload=mac?path.join(bundle,appName+'.app','Contents','Resources'):path.join(bundle,'Borg');
await fs.mkdir(payload,{recursive:true});
const run=(command,args)=>execFileSync(command,args,{stdio:'inherit',cwd:repo});
async function download(url,filename,hash) {
  const dest=path.join(cache,filename);
  let bytes=await fs.readFile(dest).catch(()=>null);
  if(!bytes || createHash('sha256').update(bytes).digest('hex')!==hash) {
    console.log(`Downloading ${filename}…`);
    const response=await fetch(url,{signal:AbortSignal.timeout(180000)});
    if(!response.ok)throw new Error(`Download failed (${response.status}): ${url}`);
    bytes=Buffer.from(await response.arrayBuffer());
    if(createHash('sha256').update(bytes).digest('hex')!==hash)throw new Error(`Checksum mismatch: ${filename}`);
    await fs.writeFile(dest,bytes);
  }
  return dest;
}
const [suffix,hash]=runtimes[target], filename=`node-v${nodeVersion}-${suffix}`;
const archive=await download(`https://nodejs.org/dist/v${nodeVersion}/${filename}`,filename,hash);
const extracted=path.join(staging,'node');await fs.mkdir(extracted);
run('tar',['-xf',archive,'-C',extracted]);
const nodeDir=path.join(extracted,`node-v${nodeVersion}-${suffix.replace(/\.(zip|tar\.gz|tar\.xz)$/,'')}`);
await fs.mkdir(path.join(payload,'runtime'));
await fs.copyFile(path.join(nodeDir,win?'node.exe':'bin/node'),path.join(payload,'runtime',win?'node.exe':'node'));
if(!win)await fs.chmod(path.join(payload,'runtime','node'),0o755);
await fs.copyFile(path.join(nodeDir,'LICENSE'),path.join(payload,'runtime','LICENSE'));
for(const name of ['dist','lib','docs']) await fs.cp(path.join(repo,name),path.join(payload,name),{recursive:true});
await fs.copyFile(path.join(repo,'server.mjs'),path.join(payload,'server.mjs'));
await fs.copyFile(path.join(repo,'packaging','launcher.mjs'),path.join(payload,'launcher.mjs'));
await fs.copyFile(path.join(repo,'packaging','validate-folder.mjs'),path.join(payload,'validate-folder.mjs'));
for(const name of ['desktop-policy.mjs','installation-paths.mjs',...(desktop?['desktop-main.mjs','desktop-preload.cjs','desktop-context-menu.mjs']:[])])await fs.copyFile(path.join(repo,'packaging',name),path.join(payload,name));
await fs.copyFile(path.join(repo,'public','borg.ico'),path.join(payload,'borg.ico'));
await fs.copyFile(path.join(repo,'README.md'),path.join(payload,'README.md'));
await fs.copyFile(path.join(repo,'LICENSE'),path.join(payload,'LICENSE'));
await fs.writeFile(path.join(payload,'borg-package.json'),JSON.stringify({app:'borg',version,target,node:nodeVersion,edition:desktop?'desktop':'browser',...(desktop?{electron:electronVersion}:{})}));
await fs.writeFile(path.join(payload,'package.json'),JSON.stringify({name:'borg',version,type:'module',private:true}));
const require=createRequire(import.meta.url);
let fflate=path.dirname(require.resolve('fflate'));
while(!await fs.stat(path.join(fflate,'package.json')).catch(()=>null)) fflate=path.dirname(fflate);
await fs.cp(fflate,path.join(payload,'node_modules','fflate'),{recursive:true});
// Preserve attribution for bundled client code and the server's fflate dependency.
const licenses=path.join(payload,'licenses');await fs.mkdir(licenses);
const seen=new Set();
async function collect(dir) {
  for(const entry of await fs.readdir(dir,{withFileTypes:true})) {
    if(entry.name.startsWith('.') && entry.name!=='.pnpm')continue;
    const file=path.join(dir,entry.name);
    if(!entry.isDirectory()&&!entry.isSymbolicLink())continue;
    const real=await fs.realpath(file).catch(e=>{if(e.code==='ENOENT')return null;throw e;});if(!real||seen.has(real))continue;seen.add(real);
    const manifest=await fs.readFile(path.join(real,'package.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(manifest?.name) {
      for(const license of await fs.readdir(real)) if(/^(licen[cs]e|copying|notice)(\.|$)/i.test(license) && (await fs.stat(path.join(real,license))).isFile())
        await fs.copyFile(path.join(real,license),path.join(licenses,`${manifest.name.replace(/[^\w.-]/g,'_')}-${manifest.version}-${license}`));
      if(await fs.stat(path.join(real,'node_modules')).catch(()=>null))await collect(path.join(real,'node_modules'));
    } else await collect(real);
  }
}
await collect(path.join(repo,'node_modules'));
// Reuse the 256px PNG embedded in the Windows icon; macOS needs larger sizes.
const ico=await fs.readFile(path.join(repo,'public','borg.ico'));
const lastEntry=6+16*(ico.readUInt16LE(4)-1);
const iconPng=ico.subarray(ico.readUInt32LE(lastEntry+12),ico.readUInt32LE(lastEntry+12)+ico.readUInt32LE(lastEntry+8));
const svg=mac?await fs.readFile(path.join(repo,'public','borg.svg'),'utf8'):null;
const Resvg=mac?(await import('@resvg/resvg-js')).Resvg:null;
const png=size=>mac?Buffer.from(new Resvg(svg,{fitTo:{mode:'width',value:size}}).render().asPng()):iconPng;
await fs.writeFile(path.join(payload,'borg.png'),png(256));
if(!win) {
  async function permissions(dir) {
    await fs.chmod(dir,0o755);
    for(const entry of await fs.readdir(dir,{withFileTypes:true})) {
      const file=path.join(dir,entry.name);
      if(entry.isDirectory())await permissions(file);else await fs.chmod(file,file===path.join(payload,'runtime','node')?0o755:0o644);
    }
  }
  await permissions(payload);
}
// Extract after normalising app permissions: Electron contains executable
// helpers and macOS framework symlinks whose original modes must be preserved.
if(desktop)await electronRuntime(target,path.join(payload,'desktop'));
let artifact;
if(win) {
  const csc=process.env.CSC || path.join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  const versionInfo=path.join(staging,'VersionInfo.cs');await fs.writeFile(versionInfo,`using System.Reflection;\n[assembly: AssemblyTitle("Borg")]\n[assembly: AssemblyVersion("${version}.0")]\n[assembly: AssemblyFileVersion("${version}.0")]\n`);
  run(csc,['/nologo','/target:winexe','/optimize+','/platform:anycpu',`/win32icon:${path.join(payload,'borg.ico')}`,`/out:${path.join(payload,'Borg.exe')}`,'/reference:System.Windows.Forms.dll',path.join(repo,'packaging','Borg.cs'),versionInfo]);
  // Uninstaller deletes exactly the packaged files, preserving any unknown user files.
  const files=[],dirs=[];
  async function list(dir,relative='') {for(const e of await fs.readdir(dir,{withFileTypes:true})) {const name=path.join(relative,e.name);if(e.isDirectory()){await list(path.join(dir,e.name),name);dirs.push(name);}else files.push(name);}}
  await list(payload);
  const remove=path.join(staging,'remove.nsh');
  await fs.writeFile(remove,[...files.map(f=>`Delete "$INSTDIR\\${f}"`),...dirs.map(d=>`RMDir "$INSTDIR\\${d}"`)].join('\n'));
  let nsis=process.env.MAKENSIS;
  if(!nsis) {
    const nsisArchive=await download('https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z','nsis-3.0.4.1.7z','9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa');
    const tools=path.join(staging,'nsis');await fs.mkdir(tools);run('tar',['-xf',nsisArchive,'-C',tools]);nsis=path.join(tools,'Bin','makensis.exe');
  }
  artifact=path.join(output,`Assimilate-${desktop?'desktop-':''}${target}.exe`);
  const defines=[`/DPAYLOAD=${payload}`,`/DOUTPUT=${artifact}`,`/DVERSION=${version}`,`/DREMOVE_FILES=${remove}`,`/DVALIDATOR=${path.join(repo,'packaging','validate-folder.mjs')}`];
  if(desktop)defines.push('/DDESKTOP_APP=1','/DREGKEY=Software\\BorgDesktop','/DSHORTCUT_NAME=Borg Desktop');
  if(process.env.BORG_INSTALLER_TEST==='1')defines.push('/DREGKEY=Software\\BorgInstallerTest','/DSHORTCUT_NAME=Borg Installer Test');
  run(nsis,['/V2',...defines,path.join(repo,'packaging','assimilate.nsi')]);
} else {
  const shell='#!/bin/sh\nAPP="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\n';
  if(mac) {
    const contents=path.dirname(payload);await fs.mkdir(path.join(contents,'MacOS'));
    await fs.writeFile(path.join(contents,'MacOS','borg'),shell+'exec "$APP/../Resources/runtime/node" "$APP/../Resources/launcher.mjs" "$@"\n',{mode:0o755});
    const chunks=[['ic07',128],['ic08',256],['ic09',512],['ic10',1024]].map(([type,size])=>{const data=png(size),header=Buffer.alloc(8);header.write(type);header.writeUInt32BE(data.length+8,4);return Buffer.concat([header,data]);});
    const header=Buffer.alloc(8);header.write('icns');header.writeUInt32BE(8+chunks.reduce((n,c)=>n+c.length,0),4);
    await fs.writeFile(path.join(payload,'borg.icns'),Buffer.concat([header,...chunks]));
    await fs.writeFile(path.join(contents,'Info.plist'),`<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>com.cmower.${desktop?'borg-desktop':'borg'}</string><key>CFBundleName</key><string>${appName}</string><key>CFBundleExecutable</key><string>borg</string><key>CFBundleIconFile</key><string>borg.icns</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${version}</string><key>CFBundleVersion</key><string>${version}</string><key>LSUIElement</key><true/></dict></plist>`);
  } else await fs.writeFile(path.join(payload,'borg'),shell+'exec "$APP/runtime/node" "$APP/launcher.mjs" "$@"\n',{mode:0o755});
  await fs.copyFile(path.join(repo,'packaging','install-unix.mjs'),path.join(bundle,'install.mjs'));
  await fs.copyFile(path.join(repo,'packaging','validate-folder.mjs'),path.join(bundle,'validate-folder.mjs'));
  await fs.copyFile(path.join(repo,'packaging','INSTALL.txt'),path.join(bundle,'READ ME.txt'));
  await fs.writeFile(path.join(bundle,mac?'Assimilate.command':'assimilate'),shell+`exec "$APP/${mac?appName+'.app/Contents/Resources':'Borg'}/runtime/node" "$APP/install.mjs" "$@"\n`,{mode:0o755});
  artifact=path.join(output,`Assimilate-${desktop?'desktop-':''}${target}.${mac?'zip':'tar.gz'}`);
  if(mac)run('ditto',['-c','-k','--sequesterRsrc','--keepParent',bundle,artifact]);
  else run('tar',['-czf',artifact,'-C',bundle,'.']);
}
const checksum=createHash('sha256').update(await fs.readFile(artifact)).digest('hex');
await fs.writeFile(artifact+'.sha256',`${checksum}  ${path.basename(artifact)}\n`);
console.log(`Created ${artifact}\nPayload: ${payload}\nSHA256: ${checksum}`);
if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,`artifact=${artifact}\npayload=${payload}\n`);
