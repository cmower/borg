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

**Browser edition** — [Open Borg](https://borgmode.app/) without an installation
or account. Desktop Chrome and Edge can edit files in a folder you choose.
Firefox saves a local library in your browser. To host the editor yourself over
HTTPS, download Borg-browser.zip and read SETUP.md. Running code blocks requires
an installed edition.

## Changes

${changes}
`;
}
export async function verifyAssets(directory,names=releaseAssets) {
  const files=[];
  for(const name of names){
    const filename=path.join(directory,name),checksum=filename+'.sha256';
    const expected=(await fs.readFile(checksum,'utf8')).trim().split(/\s+/);
    const actual=createHash('sha256').update(await fs.readFile(filename)).digest('hex');
    if(expected[0]!==actual||expected[1]!==name||expected.length!==2)throw new Error('Checksum mismatch: '+name);
    files.push(filename,checksum);
  }
  return files;
}

// Each runner verifies its own bytes before upload. GitHub also hashes the
// uploaded files. Check the exact checksum file for each server-side digest
// without downloading every installer a second time on the publishing runner.
export function verifyUploadedAssets(assets) {
  const byName=new Map(assets.map(asset=>[asset.name,asset]));
  if(assets.length!==releaseAssets.length*2||byName.size!==assets.length)throw new Error('Unexpected release file count or duplicate names.');
  function digest(name){
    const file=byName.get(name);
    if(file?.state!=='uploaded'||!file.size||!/^sha256:[a-f0-9]{64}$/.test(file.digest))throw new Error('Missing or incomplete upload: '+name);
    return file.digest.slice(7);
  }
  for(const name of releaseAssets){
    const checksum=digest(name)+'  '+name+'\n';
    if(createHash('sha256').update(checksum).digest('hex')!==digest(name+'.sha256'))throw new Error('Uploaded checksum mismatch: '+name);
  }
}

export function stagingTag(runId){
  if(!/^\d+$/.test(runId||''))throw new Error('Missing workflow run ID.');
  return 'borg-build-'+runId;
}
export function verifyStaging(draft,sha,runId){
  if(!draft.isDraft||draft.tagName!==stagingTag(runId)||draft.targetCommitish!==sha)throw new Error('The staged release belongs to a different build or is already published.');
}
export function targetAssets(target){
  if(target==='browser')return ['Borg-browser.zip'];
  const extension={'win32-x64':'exe','darwin-arm64':'zip','darwin-x64':'zip','linux-arm64':'tar.gz','linux-x64':'tar.gz'}[target];
  if(!extension)throw new Error('Unknown installer target.');
  return ['Assimilate-'+target+'.'+extension,'Assimilate-desktop-'+target+'.'+extension];
}
export function oldInstallerAssets(releases,keep=3){
  const published=releases.filter(r=>!r.draft&&!r.prerelease&&/^v\d+\.\d+\.\d+$/.test(r.tag_name)).sort((a,b)=>compareVersions(b.tag_name.slice(1),a.tag_name.slice(1)));
  const known=new Set([...releaseAssets,'Assimilate.exe','Assimilate-desktop.exe'].flatMap(name=>[name,name+'.sha256']));
  return published.slice(keep).flatMap(release=>(release.assets||[]).filter(asset=>known.has(asset.name)).map(asset=>({id:asset.id,name:asset.name,tag:release.tag_name})));
}

export function cleanupInstallers(api){
  const list=()=>JSON.parse(api('releases?per_page=100','--paginate','--slurp')).flat();
  for(const asset of oldInstallerAssets(list())){
    if(!Number.isSafeInteger(asset.id)||asset.id<=0)throw new Error('Invalid release asset ID');
    try{
      // A successful DELETE has no response body.
      api('releases/assets/'+asset.id,'--method','DELETE','--silent');
    }catch(error){
      // The server may already have removed the asset before the CLI failed.
      if(list().some(r=>r.assets?.some(a=>a.id===asset.id)))throw error;
    }
    console.log('Removed older installer '+asset.tag+'/'+asset.name);
  }
}

async function releaseCommand(mode){
  const env=process.env;
  if(env.CI!=='true'||!env.GITHUB_REPOSITORY||!env.GH_TOKEN)throw new Error('Use the installer workflow.');
  const {version}=JSON.parse(await fs.readFile('package.json','utf8'));compareVersions(version,version);
  const tag='v'+version,sha=env.GITHUB_SHA,stage=stagingTag(env.GITHUB_RUN_ID),repo=env.GITHUB_REPOSITORY;
  if(!/^[a-f0-9]{40}$/.test(sha||''))throw new Error('Missing build commit.');
  const gh=(...args)=>execFileSync('gh',[...args,'--repo',repo],{encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
  const api=(route,...args)=>execFileSync('gh',['api','repos/'+repo+'/'+route,...args],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','inherit']}).trim();
  const list=()=>JSON.parse(gh('release','list','--limit','100','--json','tagName,isDraft'));
  const draft=()=>{const value=JSON.parse(gh('release','view',stage,'--json','tagName,isDraft,targetCommitish,databaseId'));verifyStaging(value,sha,env.GITHUB_RUN_ID);return value;};
  if(env.GITHUB_REF!=='refs/heads/main'||env.GITHUB_EVENT_NAME!=='workflow_dispatch')throw new Error('Run Build installers manually on main.');
  if(mode==='cleanup'){
    const latest=JSON.parse(api('releases/latest'));
    if(latest.tag_name!==tag||latest.draft||latest.prerelease)throw new Error('The current version must already be published as latest.');
    verifyUploadedAssets(latest.assets);
    cleanupInstallers(api);
    await fs.appendFile(env.GITHUB_OUTPUT,'publish=false\n');
    return;
  }
  if(mode==='prepare'){
    const releases=list(),publish=!releases.some(r=>r.tagName===tag);
    if(publish){
      // Fail before starting any native runners if release notes are missing.
      releaseNotes(await fs.readFile('CHANGELOG.md','utf8'),version);
      if(!releases.some(r=>r.tagName===stage))gh('release','create',stage,'--target',sha,'--title','Borg '+version+' · build '+env.GITHUB_RUN_ID,'--notes','Installers are being tested. This draft is not ready for installation.','--draft');
      draft();
    }
    await fs.appendFile(env.GITHUB_OUTPUT,'publish='+publish+'\n');
    console.log(publish?'Draft prepared for '+sha:tag+' already exists. Skipping all builds.');
    return;
  }
  const staged=draft();
  if(mode==='upload'){
    const assets=await verifyAssets('release',targetAssets(env.BORG_RELEASE_TARGET));
    gh('release','upload',stage,...assets,'--clobber');console.log('Staged '+assets.length+' verified files.');return;
  }
  if(mode!=='publish')throw new Error('Unknown release command.');
  const releases=list();
  if(releases.some(r=>r.tagName===tag))throw new Error('A release already uses '+tag+'; it will not be overwritten.');
  const refs=execFileSync('git',['ls-remote','--tags','origin','refs/tags/'+tag,'refs/tags/'+tag+'^{}'],{encoding:'utf8'}).trim().split('\n').filter(Boolean);
  const tagRef=refs.find(r=>r.endsWith('^{}'))||refs[0];
  if(tagRef&&tagRef.split(/\s+/)[0]!==sha)throw new Error('The version tag points to a different commit; bump the version.');
  verifyUploadedAssets(JSON.parse(api('releases/'+staged.databaseId+'/assets?per_page=100')));
  const published=releases.filter(r=>!r.isDraft&&/^v\d+\.\d+\.\d+$/.test(r.tagName)).map(r=>r.tagName.slice(1)).sort(compareVersions);
  const previous=published.filter(v=>compareVersions(v,version)<0).at(-1);
  const body=releaseNotes(await fs.readFile('CHANGELOG.md','utf8'),version,previous);
  // Promote the exact tested draft; do not copy large installers a second time.
  await fs.writeFile('release-update.json',JSON.stringify({tag_name:tag,target_commitish:sha,name:'Borg '+version,body,draft:false,make_latest:(!published.length||compareVersions(version,published.at(-1))>0)?'true':'false'}));
  api('releases/'+staged.databaseId,'--method','PATCH','--input','release-update.json');
  console.log(gh('release','view',tag,'--json','url','--jq','.url'));
  // Keep the latest three downloadable versions. Older release notes and Git tags stay.
  cleanupInstallers(api);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await releaseCommand(process.argv[2]||'publish');
