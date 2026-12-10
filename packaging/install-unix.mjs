import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';

const source=path.dirname(fileURLToPath(import.meta.url));
const mac=process.platform==='darwin';
if(!mac && process.platform!=='linux') throw new Error('Use Assimilate-win32-x64.exe on Windows.');
const options=process.argv.slice(2), yes=options.includes('--yes');
const input=createInterface({input:process.stdin,output:process.stdout});
const ask=async(label,fallback)=>yes?fallback:(await input.question(`${label} [${fallback}]: `)).trim()||fallback;
const value=flag=>options.includes(flag)?options[options.indexOf(flag)+1]:undefined;
const executable=app=>mac?path.join(app,'Contents','Resources'):app;
const payload=mac?path.join(source,await fs.stat(path.join(source,'Borg Desktop.app')).catch(()=>null)?'Borg Desktop.app':'Borg.app'):path.join(source,'Borg');
const incoming=JSON.parse(await fs.readFile(path.join(executable(payload),'borg-package.json'),'utf8'));
const appName=incoming.edition==='desktop'?'Borg Desktop':'Borg',slug=incoming.edition==='desktop'?'borg-desktop':'borg';
const installRoot=mac?path.join(os.homedir(),'Applications',appName+'.app'):path.join(os.homedir(),'.local','share',slug);
const runtime=path.join(executable(payload),'runtime','node');
const launcher=path.join(executable(payload),'launcher.mjs');
try {
  console.log(`\nWelcome aborg!\n${appName} keeps your notes separate from the app.\n`);
  const installedPackage=await fs.readFile(path.join(executable(installRoot),'borg-package.json'),'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  if(installedPackage) {
    const compare=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
    if(!/^\d+\.\d+\.\d+$/.test(installedPackage.version)||!/^\d+\.\d+\.\d+$/.test(incoming.version))throw new Error('Could not read the installed app version.');
    if(compare(installedPackage.version,incoming.version)>0)throw new Error(`Borg ${installedPackage.version} is newer than this installer (${incoming.version}). Download the latest version.`);
    console.log(`${installedPackage.version===incoming.version?'Reinstall':'Update'} Borg ${installedPackage.version} → ${incoming.version}\nYour document folder will be preserved.\n`);
  } else console.log(`Install Borg ${incoming.version}\n`);
  const existing=JSON.parse(execFileSync(runtime,[launcher,'--settings'],{encoding:'utf8'}));
  let root=value('--data-dir')||await ask('Where should Borg keep your documents?',existing.root);
  if(root==='~'||root.startsWith('~/')) root=path.join(os.homedir(),root.slice(2));
  const desktop=options.includes('--desktop')||(!options.includes('--no-desktop') && /^y(es)?$/i.test(await ask('Create a desktop shortcut? (yes/no)','yes')));
  console.log(`\nApplication: ${installRoot}\nDocuments: ${root}\nDesktop shortcut: ${desktop?'yes':'no'}\n`);
  if(!yes && !/^y(es)?$/i.test(await ask('Save any open Borg edits, then install? (yes/no)','yes'))) {console.log('Installation cancelled.');process.exitCode=0;}
  else {
    execFileSync(runtime,[path.join(source,'validate-folder.mjs'),root,installRoot],{stdio:'inherit'});
    const installed=executable(installRoot);
    // Refuse to overwrite an unrelated directory; upgrade only a known Borg installation.
    try {
      await fs.access(installRoot);
      const marker=JSON.parse(await fs.readFile(path.join(installed,'borg-package.json'),'utf8'));
      if(marker.app!=='borg') throw new Error('Not a Borg installation.');
      execFileSync(path.join(installed,'runtime','node'),[path.join(installed,'launcher.mjs'),'--stop'],{stdio:'inherit'});
    } catch(e) {if(e.code!=='ENOENT') throw e; if(await fs.stat(installRoot).catch(()=>null)) throw new Error(`The folder ${installRoot} already exists but is not a Borg installation. Move it before installing.`);}
    await fs.mkdir(path.dirname(installRoot),{recursive:true});
    await fs.cp(payload,installRoot,{recursive:true,verbatimSymlinks:true});
    const installedRuntime=path.join(installed,'runtime','node');
    execFileSync(installedRuntime,[path.join(installed,'launcher.mjs'),'--configure',root],{stdio:'inherit'});
    if(mac) {
      const shortcut=path.join(os.homedir(),'Desktop',appName+'.app');
      const old=await fs.lstat(shortcut).catch(()=>null);
      if(desktop) {
        if(old && (!old.isSymbolicLink()||await fs.readlink(shortcut)!==installRoot)) throw new Error(`Borg is installed, but ${shortcut} already exists. It was left unchanged.`);
        if(!old) {await fs.mkdir(path.dirname(shortcut),{recursive:true});await fs.symlink(installRoot,shortcut);}
      } else if(old?.isSymbolicLink() && await fs.readlink(shortcut)===installRoot) await fs.unlink(shortcut);
    } else {
      // Desktop Exec fields have their own quoting rules (not shell quoting).
      const quote=s=>'"'+s.replace(/[\\"`$]/g,'\\$&').replace(/%/g,'%%')+'"';
      const text=`[Desktop Entry]\nType=Application\nName=${appName}\nComment=Your notes, assimilated locally\nExec=${quote(path.join(installed,'borg'))}\nIcon=${path.join(installed,'borg.png')}\nTerminal=false\nCategories=Office;\n`;
      const apps=path.join(process.env.XDG_DATA_HOME||path.join(os.homedir(),'.local','share'),'applications');
      await fs.mkdir(apps,{recursive:true});
      await fs.writeFile(path.join(apps,slug+'.desktop'),text,{mode:0o755});
      await fs.writeFile(path.join(apps,slug+'-stop.desktop'),text.replace('Name='+appName,'Name=Stop '+appName).replace(/\nExec=([^\n]+)/,'\nExec=$1 --stop'),{mode:0o755});
      let dir;try{dir=execFileSync('xdg-user-dir',['DESKTOP'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{dir=path.join(os.homedir(),'Desktop');}
      const shortcut=path.join(dir,slug+'.desktop'),old=await fs.readFile(shortcut,'utf8').catch(e=>{if(e.code==='ENOENT')return null;throw e;});
      if(old && !old.includes(`Exec=${quote(path.join(installed,'borg'))}\n`)) throw new Error(`Borg is installed, but ${shortcut} belongs to another app. It was left unchanged.`);
      if(desktop) {await fs.mkdir(dir,{recursive:true});await fs.writeFile(shortcut,text,{mode:0o755});}
      else if(old) await fs.unlink(shortcut);
    }
    console.log('\nBorg is installed. Open Borg from your applications or desktop.\nYour documents will be kept when you upgrade the app.');
  }
} catch(e) {console.error('\nInstallation could not finish: '+e.message);process.exitCode=1;}
finally {input.close();}
