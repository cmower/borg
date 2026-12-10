import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

export const releaseAssets = ['Assimilate-win32-x64.exe','Assimilate-darwin-arm64.zip','Assimilate-darwin-x64.zip','Assimilate-linux-arm64.tar.gz','Assimilate-linux-x64.tar.gz','Assimilate-desktop-win32-x64.exe','Assimilate-desktop-darwin-arm64.zip','Assimilate-desktop-darwin-x64.zip','Assimilate-desktop-linux-arm64.tar.gz','Assimilate-desktop-linux-x64.tar.gz','Borg-browser.zip'];
export function compareVersions(a,b) {
  if(!/^\d+\.\d+\.\d+$/.test(a)||!/^\d+\.\d+\.\d+$/.test(b))throw new Error('Expected major.minor.patch versions.');
  const left=a.split('.').map(Number),right=b.split('.').map(Number);
  for(let i=0;i<3;i++)if(left[i]!==right[i])return left[i]-right[i];
  return 0;
}
export function releaseNotes(changelog,version,previous) {
  const entries=[...changelog.matchAll(/^## (\d+\.\d+\.\d+)\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)];
  if(!entries.some(e=>e[1]===version))throw new Error('Add a changelog entry for '+version);
  const changes=entries.filter(e=>compareVersions(e[1],version)<=0&&(!previous||compareVersions(e[1],previous)>0)).map(e=>'### '+e[1]+'\n\n'+e[2].trim()).join('\n\n');
  return `## Install or update Borg ${version}

Download the installer for your laptop from **Assets** below:

| System | Download |
| --- | --- |
| Windows 10/11 (64-bit) | **Assimilate-win32-x64.exe** |
| macOS | Apple Silicon: **Assimilate-darwin-arm64.zip** · Intel: **Assimilate-darwin-x64.zip** |
| Linux | Intel/AMD: **Assimilate-linux-x64.tar.gz** · ARM: **Assimilate-linux-arm64.tar.gz** |

For a dedicated window with optional Emacs navigation, choose **Borg Desktop**:

| System | Additional desktop installer |
| --- | --- |
| Windows 10/11 (64-bit) | **Assimilate-desktop-win32-x64.exe** |
| macOS | Apple Silicon: **Assimilate-desktop-darwin-arm64.zip** · Intel: **Assimilate-desktop-darwin-x64.zip** |
| Linux | Intel/AMD: **Assimilate-desktop-linux-x64.tar.gz** · ARM: **Assimilate-desktop-linux-arm64.tar.gz** |

The original installers open Borg in your browser. The desktop installers bundle
their own window and install alongside them as Borg Desktop. Choose the same
document folder to use your existing notes; no conversion is needed.

Choose one installer. The macOS and Linux alternatives contain runtimes for
different processors; they are not extra setup steps.

For Windows, run Assimilate-win32-x64.exe. For macOS/Linux, extract the archive and run
Assimilate.command or ./assimilate. You do not need the Source code downloads.

**Updating:** wait for “Saved locally”, close Borg's desktop window and browser tabs, and rerun
Assimilate. It detects the installed version and preserves your document folder
and notes. Open Borg again and check version ${version} in Help. Repeat on each
laptop; installing an update does not synchronize documents.

The installers include Node.js. Builds are unsigned; workplace security policies
may apply. Each download has a matching .sha256 checksum file.

**Optional browser hosting:** Borg-browser.zip contains the static website for
hosting over HTTPS. It opens local Borg files in desktop Chrome or Edge, without
an installed Borg server. Read SETUP.md inside the archive. Code execution still
requires the installed app. This release does not deploy a public website.

## Changes

${changes}
`;
}
export async function verifyAssets(directory) {
  const files=[];
  for(const name of releaseAssets){
    const filename=path.join(directory,name),checksum=filename+'.sha256';
    const expected=(await fs.readFile(checksum,'utf8')).trim().split(/\s+/);
    const actual=createHash('sha256').update(await fs.readFile(filename)).digest('hex');
    if(expected[0]!==actual||expected[1]!==name||expected.length!==2)throw new Error('Checksum mismatch: '+name);
    files.push(filename,checksum);
  }
  return files;
}

async function publish() {
  if(process.env.CI!=='true'||!process.env.GITHUB_REPOSITORY||!process.env.GH_TOKEN)throw new Error('Publish through the installer workflow.');
  const {version}=JSON.parse(await fs.readFile('package.json','utf8'));compareVersions(version,version);
  const tag='v'+version,sha=process.env.GITHUB_SHA;
  if(!/^[a-f0-9]{40}$/.test(sha||''))throw new Error('Missing build commit.');
  if(process.env.GITHUB_REF!=='refs/heads/main'&&process.env.GITHUB_REF!=='refs/tags/'+tag)throw new Error('Release must come from main or the matching version tag.');
  const gh=(...args)=>execFileSync('gh',[...args,'--repo',process.env.GITHUB_REPOSITORY],{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
  const releases=JSON.parse(gh('release','list','--limit','100','--json','tagName,isDraft'));
  const existing=releases.find(r=>r.tagName===tag);
  if(existing&&!existing.isDraft){console.log(tag+' is already published; existing downloads are unchanged.');return;}
  const refs=execFileSync('git',['ls-remote','--tags','origin','refs/tags/'+tag,'refs/tags/'+tag+'^{}'],{encoding:'utf8'}).trim().split('\n').filter(Boolean);
  const tagRef=refs.find(r=>r.endsWith('^{}'))||refs[0];
  if(tagRef&&tagRef.split(/\s+/)[0]!==sha)throw new Error('The version tag points to a different commit; bump the version.');
  if(existing){const draft=JSON.parse(gh('release','view',tag,'--json','targetCommitish'));if(draft.targetCommitish!==sha)throw new Error('Existing draft belongs to a different build.');}
  const published=releases.filter(r=>!r.isDraft&&/^v\d+\.\d+\.\d+$/.test(r.tagName)).map(r=>r.tagName.slice(1)).sort(compareVersions);
  const previous=published.filter(v=>compareVersions(v,version)<0).at(-1);
  const assets=await verifyAssets('release-assets'),notes=releaseNotes(await fs.readFile('CHANGELOG.md','utf8'),version,previous);
  await fs.writeFile('release-notes.md',notes);
  if(!existing)gh('release','create',tag,'--target',sha,'--title','Borg '+version,'--notes-file','release-notes.md','--draft');
  gh('release','upload',tag,...assets,'--clobber');
  const latest=!published.length||compareVersions(version,published.at(-1))>0;
  gh('release','edit',tag,'--notes-file','release-notes.md','--draft=false','--latest='+latest);
  console.log(gh('release','view',tag,'--json','url','--jq','.url'));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await publish();
