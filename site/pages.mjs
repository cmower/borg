import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {
  ArrowRight, ArrowUpRight, BookOpen, CalendarDays, ChartNoAxesColumn, ChevronDown, ChevronRight,
  CircleCheck, Download, FileText, FolderOpen, HardDrive, Maximize2,
  Square as CheckBox, Github, Monitor, Pin, SquareCheck, WifiOff,
} from 'lucide-react';
import {sampleLibrary} from '../src/browser/samples.mjs';
import {repositoryURL, reportIssueURL, releasesURL, authorURL} from '../lib/project-links.mjs';

const icon = (svg,size=18) => renderToStaticMarkup(React.createElement(svg, {size, strokeWidth:1.8, 'aria-hidden':true}));
const brand = `<a class="brand" href="/#home" aria-label="Borg home"><img src="/borg.svg" width="34" height="34" alt="">Borg</a>`;
const open = `<a class="btn primary" href="/open/">Open Borg</a>`;
const demo = `<a class="text-link" href="/demo/">Try the demo ${icon(ChevronRight,19)}</a>`;
const links = [['/docs/','Guide'],['/privacy/','Privacy'],['/download/','Download']];
const nav = links.map(([url,title])=>`<a href="${url}">${title}</a>`).join('');
const repositoryLink = `<a class="github-link" href="${repositoryURL}" target="_blank" rel="noopener noreferrer" aria-label="GitHub – Borg repository (opens in a new tab)" title="Star on GitHub">${icon(Github)}<span>GitHub</span></a>`;
const header = home => `<header><div class="wrap">${brand}<nav>${nav}${home ? repositoryLink : ''}</nav></div></header>`;
const footer = `<footer><div class="wrap"><div class="byline">
  <p>Borg · Browser Org Mode</p>
  <p>Created by <a href="${authorURL}" target="_blank" rel="noopener noreferrer">Christopher E. Mower</a></p>
</div><nav aria-label="Footer">
  <a href="/privacy/">Privacy</a><a href="/notices.txt">Licences</a>
  <a class="report-issue" href="${reportIssueURL}" target="_blank" rel="noopener noreferrer">Report an issue ${icon(ArrowUpRight,15)}</a>
</nav></div></footer>`;
const title = 'Borg — Local notes, tasks and agenda in your browser';
const description = 'Keep notes and tasks on your computer. Edit .org and .borg files in your browser or use Borg Desktop for Windows, macOS and Linux. Free, with no sign-up.';

function page(name, content, metaDescription=description) {
  const home = name === '';
  const label = home ? title : name+' · Borg';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="theme-color" content="#eff8ff">
<title>${label}</title><meta name="description" content="${metaDescription}">
<meta property="og:title" content="${label}"><meta property="og:type" content="website">
<meta property="og:description" content="${metaDescription}">
<link rel="icon" href="/borg.svg"><link rel="stylesheet" href="/site.css">
${home ? '<script src="/site.js"></script>' : ''}
</head><body ${home?'id="home" ':''}class="${home?'home':'guide'}">
<a class="skip" href="#main">Skip to content</a>${header(home)}
<main id="main">${home ? content : `<article><a class="back" href="/#home">← Borg</a><h1>${name}</h1>${content}</article>`}</main>
${footer}</body></html>`;
}

// A compact, read-only tour. Only fictional example data is rendered at build time.
function tour() {
  const {documents}=sampleLibrary('2026-01-05');
  const entries=Object.entries(documents).filter(([,doc])=>!doc.archived);
  const tasks=entries.flatMap(([,doc])=>doc.sections.filter(s=>s.status).map(s=>({...s,doc:doc.title})));
  const due=tasks.filter(t=>t.status==='TODO').sort((a,b)=>a.deadline.localeCompare(b.deadline));
  const completed=tasks.filter(t=>t.completedOn);
  const labels=['Today','Tomorrow','In 2 days','In 3 days','In 4 days','In 5 days'];
  const badge=task=>`<span class="badge ${task.status}">${task.status}</span>`;
  const date=task=>`<small>${icon(CalendarDays,14)} ${labels[Number(task.deadline.slice(-2))-5]}</small>`;
  const outline = entries.map(([id,doc],i)=>`<section data-note="${i}" ${i?'hidden':''}>
    <h2>${doc.title}</h2>
    ${doc.sections.map(s=>`<details ${s.collapsed?'':'open'}><summary>${icon(ChevronDown,17)}${s.status?badge(s):''}${s.title}${s.deadline?date(s):''}</summary>
      ${s.body.content.map(block=>block.type==='paragraph'?`<p>${(block.content||[]).map(t=>t.marks?.length?`<a href="/demo/#document=poll.borg">${t.text}</a>`:t.text).join('')}</p>`:
        block.type==='taskList'?block.content.map(item=>`<p class="check">${icon(item.attrs.checked?SquareCheck:CheckBox,16)} ${item.content[0].content[0].text}</p>`).join(''):'').join('')}
    </details>`).join('')}
    <a class="text-link" href="/demo/#document=${id}">Edit in demo ${icon(ArrowRight,15)}</a>
  </section>`).join('');
  return `<div class="tour" aria-label="Borg preview">
    <div class="window-bar">
      <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
      <div class="views" role="group" aria-label="Preview a view">
        ${[[BookOpen,'Document'],[CalendarDays,'Agenda'],[ChartNoAxesColumn,'Review']].map(([svg,label],i)=>`<button data-view="${i}" aria-pressed="${!i}">${icon(svg,17)}${label}</button>`).join('')}
      </div>
      <a class="expand" href="/demo/" aria-label="Open full demo" title="Open full demo">${icon(Maximize2,17)}</a>
    </div>
    <div class="inside" data-pane="0"><aside><h3>${icon(Pin,14)} Pinned</h3>
      ${entries.map(([,doc],i)=>`${i===1?'<h3>Documents</h3>':''}<button data-pick="${i}" aria-pressed="${!i}">${icon(FileText,17)}${doc.title}</button>`).join('')}
    </aside>${outline}</div>
    <section data-pane="1" hidden><h2>Next 7 days</h2>${due.map(t=>`<div class="example">${badge(t)}<b>${t.title}</b><span>${t.doc}</span>${date(t)}</div>`).join('')}</section>
    <section data-pane="2" hidden><h2>${completed.length} tasks completed</h2>
    ${completed.map(t=>`<div class="example">${icon(CircleCheck)} <b>${t.title}</b><span>${t.doc}</span></div>`).join('')}</section>
  </div>`;
}
function home() {
  return page('',`<section class="intro">
    <h1>Notes and tasks, together.</h1>
    <p>Edit notes in your browser. Your files stay on your computer.<br> Free to use. No sign-up or installation required.</p>
    <div class="actions">${open}${demo}</div>
    <div class="options">
      <a href="/docs/#org-files">${icon(FileText,16)}Edit .org files directly</a>
      <a href="/download/#desktop">${icon(Monitor,16)}Borg Desktop for Windows, macOS and Linux</a>
    </div>
  </section>
  ${tour()}`);
}

function guide() {
  return page('Getting started',`<p class="lead">Borg keeps your notes and tasks together. Open a folder of <code>.org</code> and <code>.borg</code> files or start with a blank library.</p>
  <div class="actions">${open}${demo}</div>
  <h2>Try a sample notebook</h2>
  <p>Open the demo, click the TODO next to “Book a table for 4,096” and switch to Review. Try editing the packing list or follow the lunch poll link to another note.</p>
  <p>Reloading the demo clears your edits. To keep them, choose <strong>Export</strong> → <strong>Download library ZIP</strong> before leaving. You can import that ZIP into your own library.</p>
  <h2>Start your own library</h2>
  <p><strong>Firefox</strong> saves your library in this browser on this device. Choose <strong>Open browser library</strong> to start or <strong>Import files</strong> to bring in copies. Your originals stay unchanged. Return to the same web address in the same browser profile to reopen your library.</p>
  <p><strong>Desktop Chrome and Edge</strong> can edit files in a folder you choose. Close other copies of Borg using that folder first, then grant read and write access.</p>
  <p>After your first visit, Borg opens your workspace automatically in the same browser profile. If your browser asks for folder access again, choose <strong>Reconnect</strong>. You can always visit the <a href="/#home">homepage</a> directly.</p>
  <ol>
  <li>Click the plus beside a folder to make a note. Choose <strong>Org</strong> for plain text you can edit in Emacs, or <strong>Borg</strong> for rich text and images. You can export Borg documents as Org later.</li>
  <li>Click below the title to start writing. You can add sections later.</li>
  <li>Click a heading to rename it. Use the plus beside a heading to nest a section.</li>
  <li>Open the sliders beside a heading to set its status, priority and deadline. Look in Agenda to see your open tasks.</li></ol>
  <h2>Link a folder or file</h2>
  <p><strong>Upgrading from Borg 2?</strong> Your existing documents open without conversion. Update all devices that share a library before pinning or reordering Org or linked files. Older versions cannot read those workspace entries or show text above the first section.</p>
  <p>Under <strong>Linked</strong> in the sidebar, choose <strong>Connect folder</strong> to include its subfolders or <strong>Link file</strong> for one document. Both edit the original files. Pick a location in desktop Chrome or Edge, or enter the full path in either installed edition. The demo and Firefox browser library cannot link local files or folders.</p>
  <p>A single file link gives the website access only to that file. To insert images or access nearby files, Emacs locks and auto-saves, connect the containing folder. Choose separate locations so connections don’t overlap.</p>
  <p>Use <strong>Folder settings</strong> to change the sidebar name, choose a default format for new documents or include tasks in Agenda and Review. Choose <strong>Reconnect</strong> to renew access. <strong>Disconnect</strong> leaves the files where they are.</p>
  <p>Drag a document onto a folder or choose <strong>Move to folder…</strong> from its menu. Moving between locations moves the file on disk. For an individually linked file, choose <strong>Copy to folder…</strong> to keep the original. Check links after a move or copy. Paths may need updating.</p>
  <h2>Equations</h2>
  <p>Choose <strong>Σ</strong> and enter a LaTeX expression. Click an existing equation to switch between <strong>Inline</strong> and <strong>Display</strong>. To number a display equation, tick <strong>Number equation</strong>. Use <strong>Add link</strong> → <strong>Borg document</strong> to link to it.</p>
  <h2 id="org-files">Edit Org files with Emacs</h2>
  <p>Open an existing <code>.org</code> file directly from a folder to keep editing the same UTF-8 text in both apps. Switch to <strong>Source</strong> for Org syntax the visual editor can’t show. Save your work in one app before editing in the other.</p>
  <p>You can edit Org tables in the visual editor. Borg preserves <code>#+TBLFM</code> formulas without recalculating them. After adding or removing rows or columns, check the references and recalculate in Emacs.</p>
  <p>If the file changes outside Borg, choose <strong>Review changes</strong> to compare your draft with the file on disk. When Borg detects an Emacs lock or recent auto-save, it pauses saving. Resolve it in Emacs first, or choose <strong>Save a copy</strong> to keep your edits separately. Borg leaves Emacs locks and auto-saves untouched.</p>
  <p><strong>History</strong> keeps up to 20 earlier versions per document, including the original Org source. Compare a previous version or an available Emacs auto-save with the saved file. Select a whole version or choose what to keep in each row. Check <strong>Preview result</strong> before confirming <strong>Restore and save</strong>.</p>
  <h2>Import and export Org files</h2>
  <p>Choose <strong>Import</strong> in the sidebar to bring in <code>.org</code> files, Borg documents or a ZIP. Borg converts Org files to local <code>.borg</code> copies and leaves the originals untouched. For linked files and images, use <strong>Choose a folder</strong> or keep the folder structure in one ZIP.</p>
  <p>To export a Borg document, choose <strong>Download .org</strong> from the menu beside its title. For the primary folder, choose <strong>Export</strong> → <strong>Export library as .org (ZIP)</strong> in the sidebar. The ZIP includes archived documents and keeps existing Org files in their original text. Extract the entire ZIP to keep links and included images together.</p>
  <p>Org exports are snapshots. They don’t sync with the originals or preserve every visual style.</p>
  <h2>Save and back up</h2>
  <p>Wait for <strong>Saved in browser</strong> or <strong>Saved locally</strong> before closing the tab. Choose <strong>Export</strong> → <strong>Download library ZIP</strong> to keep a copy of the primary folder’s notes, archived documents, images used by Borg documents and workspace settings. Back up linked files, linked folders and external attachments separately. The ZIP excludes Trash and earlier revisions.</p>
  <p>Back up before clearing site data. It can contain your entire Firefox library, unsaved drafts, remembered connections and the history for linked items or an Org-only library.</p>
  <p>Prefer an installed app? <a href="/download/">Compare editions</a>.</p>`,'Try the Borg demo, open a local folder, create tasks, import Org files and back up your library.');
}

function privacy(){
  return page('Privacy',`<p class="lead">Borg has no sign-in, tracking scripts or advertising. The web editor works directly with files on your computer.</p>
  <h2>When you visit</h2><p>Your browser requests the website files. The hosting provider can see normal request information such as your IP address and may keep access logs. Borg sets no tracking cookies and loads its fonts, artwork and scripts from this site.</p>
  <p>Your browser saves a yes-or-no setting locally so Borg can skip the homepage on later visits. It contains no identifier or folder name and stays on this device.</p>
  <h2>When you try the demo</h2><p>The sample library is held in the tab’s memory. It never reconnects to your saved folder. Refresh to reset the demo. Files that you explicitly download remain on your device.</p>
  <h2>When you open a folder</h2>
  <p>Borg asks for read and write access to each folder you select. It edits the original files, including files in subfolders. The primary Borg folder usually contains settings, history and Trash. When you open an existing Org-only folder, the web editor keeps those items in private browser storage. History for connected folders and unsaved drafts can also remain in your browser profile. Borg does not upload them. The web editor disables outgoing API connections and cannot run code snippets.</p>
  <p>This browser remembers references to the folders for each library and may reopen them automatically while access is granted. Use <strong>Disconnect</strong> in a folder’s settings to remove one connection. Choose <strong>Change / disconnect folder</strong>, then <strong>Forget this folder</strong> to remove the saved references for a library. Forgetting a folder also removes access to drafts, history and Trash stored only in this browser for that library. You can also revoke access in your browser’s site settings. These actions leave your documents on disk.</p>
  <p>Pinning or reordering notes can save linked filenames and relative paths in the primary folder’s <code>.workspace.json</code>. Bear this in mind if you share that folder. Borg filters those entries out of the primary library ZIP.</p>
  <h2>When you use a browser library</h2>
  <p>Firefox stores your library locally in site data, including images, history and Trash. Imported files are copied into this library. Other devices, profiles and web addresses have separate storage. Clearing site data, running low on storage or closing a private window can remove your notes. Choose <strong>Export</strong> → <strong>Download library ZIP</strong> for backups. Borg never uploads your library.</p>
  <h2>What stays on disk</h2>
  <p>Borg files are not encrypted by the app. Backups, shared devices and synced folders follow your own system settings. Removing a note can leave earlier revisions or image files in the library. A library ZIP includes archived documents. Review it before sharing.</p>
  <h2>Other software</h2>
  <p>Opening an external link contacts that site. Browser extensions, enhanced spelling services and operating system features follow their own privacy settings. The installed desktop app may download spelling dictionaries. Only run code you trust in installed editions. It runs with your account’s permissions.</p>
  <a href="/docs/" class="text-link">Read the guide ${icon(ArrowRight)}</a>`,'Learn what the Borg demo remembers, how folder access works, and where your files, settings and backups live.');
}

function downloads(){
  return page('Download Borg',`<p class="lead">Choose how to work. The same library opens in all three editions.</p>
    <h2>${icon(FolderOpen,24)} In your browser</h2><p>Use a local browser library in Firefox or edit a folder directly in desktop Chrome or Edge. Try the demo without granting file access.</p>
    <div class="actions">${open}<a class="btn" href="/demo/">Try the demo</a></div>
    <h2 id="desktop">${icon(Monitor,24)} Borg Desktop</h2><p>A dedicated window with optional Emacs navigation. Runs locally on Windows, macOS and Linux.</p>
    <h2>${icon(WifiOff,24)} Local browser app</h2><p>Install Borg on your computer and use your preferred browser without an internet connection. Both installed editions support running trusted code with local tools.</p>
    <p>Find both installers under <strong>Assets</strong> in the <a href="${releasesURL}" target="_blank" rel="noopener noreferrer">latest GitHub release ${icon(ArrowUpRight,15)}</a>.</p>
    <h2>${icon(HardDrive,24)} Host it yourself</h2><p>Extract the browser edition on a static HTTPS host. The ZIP includes setup instructions and licences. It contains the editor only.</p>
    <a class="btn" download href="/Borg-browser.zip">${icon(Download)} Download browser ZIP</a>`,'Use Borg in your browser, download the self-hosted editor or compare the two installed editions.');
}

export function pages(){
  return {'index.html':home(),'docs/index.html':guide(),'privacy/index.html':privacy(),'download/index.html':downloads()};
}
