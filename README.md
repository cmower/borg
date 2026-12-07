# Borg — browser org

A local home for notes, outlines, and tasks. Light blue and white, rich text, folding sections, and an agenda, without needing Emacs or a cloud account.

## Moving sections

Drag the dotted handle beside a heading. Drop near the **top** of another heading
to place it before, near the **bottom** to place it after, or in the **middle**
to nest it inside. The blue guide and label show the destination. All subsections
move together. Drop onto a document in the sidebar to append at its top level.
Press Escape to cancel a drag. The page scrolls near its top/bottom edges.

For precise placement, use **Move section** beside the heading (or press Enter on
its drag handle). Choose a document, search/fold its heading outline, then choose
inside, before, after, beginning or end. Up/down arrows reorder siblings; task
properties also offer Nest, Unnest and Move to. Cycles and excessive nesting are
blocked. Moving a completed task does not create a new completion.

**Undo move** restores all affected files while their revisions still match.
The last ten moves can be undone during the server session; later edits may make
an undo unsafe, in which case move the section back manually. In-document arrow
and Nest/Unnest changes retain their immediate **Undo section change** button.

Internal links in readable active documents follow moved sections, figures,
tables and equations. Links saved outside Borg, in Trash, in old histories or
in unreadable documents are not rewritten. External website links stay unchanged.
Multi-document moves keep backups in .history and a temporary .pending-move.json
journal. Interrupted moves finish on restart; conflicting external file edits
stop recovery rather than being overwritten. Do not delete a pending journal.

## Quick todo

Click **Quick todo** in the top bar from any view, or press
**Ctrl+Shift+Enter** (**Cmd+Shift+Enter** on macOS) while Borg is open. Enter a
task and choose a document, or leave the destination as **Quick · inbox**.
The Quick document is created on first capture; it can be edited, pinned, moved
into a folder, or renamed like other documents. Deleting it sends it to Trash;
the next unassigned capture creates a new Quick inbox.

Expand **Task details** for notes, dates, priority, tags or repetition. Press
Enter from the task name, or Ctrl/Cmd+Enter from notes, to add it. The current
view stays open and **Open task** jumps to its heading. Closing the window keeps
the unfinished draft until the page is reloaded. Quick tasks use the same Agenda
and Review as every other task. This shortcut works in Borg, not system-wide.

## Install Borg

**Windows:** run **Assimilate.exe**. Setup asks where to keep your Borg files
(default: `C:\Users\your-name\borg`) and whether to create a desktop shortcut.
The app installs for your account, without administrator access. Open **Borg**
from the Start menu or desktop; it starts a hidden local server and opens your
default browser. **Stop Borg** in the Start menu stops the server after you save.

**macOS:** extract the matching `Assimilate-darwin-arm64.zip` (Apple Silicon) or
`Assimilate-darwin-x64.zip` (Intel), then run `Assimilate.command`. It asks for
your document folder and desktop shortcut, and installs `~/Applications/Borg.app`.

**Linux:** extract `Assimilate-linux-x64.tar.gz` or `Assimilate-linux-arm64.tar.gz`
and run `./assimilate` in a terminal. It asks the same questions and adds Borg
and Stop Borg to your applications menu. Some desktops require you to mark a
desktop shortcut as trusted. The app lives in `~/.local/share/borg`.

Packages include Node.js and the built app: **no Node.js, Git, or Codex setup
is required**. You need a modern web browser. Python and C/C++ compilers are
optional, only for running those languages in code blocks. Windows packages
target 64-bit Windows 10/11; other packages require a system supported by
[Node.js 24](https://github.com/nodejs/node/blob/v24.23.0/BUILDING.md#platform-list).

Builds are currently unsigned (and macOS builds are not notarized). Your OS or
workplace policy may block them; follow your organization's installation policy.

Download installers from the [latest GitHub release](https://github.com/cmower/borg/releases/latest).
Choose your platform under **Assets**; Windows users need **Assimilate.exe**.
Releases include version notes and SHA-256 checksums. You must be signed in with
access to this private repository. The **Source code** archives are for developers,
not installation.

**Upgrade:** save open edits and rerun Assimilate. It remembers your document
folder, stops the installed server, and updates the app. Windows also remembers
your shortcut choice. Selecting another document folder changes which library
opens; it does not move the old library. Use Borg's ZIP export/import to move it.

Close old Borg browser tabs before running the installer, then open Borg again
after setup. Assimilate shows the installed and incoming versions, supports
reinstalling the same version, and rejects downgrades. Check the version in
**Help** to confirm the update. Repeat installation on each laptop; updating an
app does not synchronize notes. The executable stays named `Assimilate.exe`;
its installer metadata and the app identify the version. See
[CHANGELOG.md](CHANGELOG.md) for **major.minor.patch** release notes.
The original 0.1.0 installer predates the downgrade check; always use the latest
installer rather than rerunning that old download.

**Uninstall:** Windows Settings → Apps → Borg → Uninstall removes the app and
shortcuts while preserving your documents and preferences. On macOS/Linux,
stop Borg, then remove its application folder and shortcuts. On macOS, stop it
with `~/Applications/Borg.app/Contents/MacOS/borg --stop`.

Preferences and launcher logs live in `%LOCALAPPDATA%\Borg` (Windows),
`~/Library/Application Support/Borg` (macOS), or `${XDG_CONFIG_HOME:-~/.config}/borg`
(Linux). Documents default to `~/borg` everywhere. A busy port is handled
automatically; reopening Borg reuses its existing server.

## Run from source

Requires Node.js **22.12 or newer**, and a modern Chrome, Edge, Firefox, or Safari. Internet access is needed to install development dependencies; the built application runs offline. The server uses Node's standard library and `fflate` for ZIP import/export.

```sh
npm install
npm run build
npm start
```

Alternatively, use `pnpm install --frozen-lockfile`, then `pnpm build` and `pnpm start`. Dependencies are pinned; the pnpm lockfile is committed.

Open **http://127.0.0.1:4318**. The server binds only to loopback. It must not be exposed through a public reverse proxy.

### Windows desktop

From the app folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\create-desktop-shortcut.ps1
```

Double-click **Borg** on the desktop. `start-borg.ps1` starts a hidden local server and opens Chrome (or your default browser). Reopening the shortcut reuses the running server. On first use it installs dependencies and builds if `dist/` is missing. Logs are under `.cache/`. Closing the browser leaves the local server running; to stop it after your edits are saved:

```powershell
.\stop-borg.ps1
```

After updating app code, stop Borg, run `npm install` and `npm run build`, then reopen the shortcut.

The source launcher can use Node bundled with Codex, but **Codex is not required**. For a normal installation on another laptop, use Assimilate instead.

### Build installers

After installing dependencies and building the app, run `node scripts/package.mjs`.
It creates the host platform package in `release/`, downloading a pinned official
Node.js runtime and checking its SHA-256 hash. Build Windows packages on Windows,
macOS packages on macOS, and Linux packages on Linux so executable permissions
are preserved. An explicit target such as `linux-arm64` selects that CPU runtime.
Windows uses the .NET Framework C# compiler and a pinned portable NSIS compiler;
`CSC` and `MAKENSIS` can override their paths. No global NSIS installation is needed.

The GitHub workflow builds Windows x64, macOS arm64/x64, and Linux arm64/x64,
runs the test suite, and smoke-tests each bundled runtime against a temporary
library. It runs on pushes to main, version tags, and manual dispatch. To test a
local payload, set `BORG_TEST_PAYLOAD` to the payload directory printed by the
build and run `node scripts/smoke-package.mjs`. Test settings and documents are
isolated from your real library.

## App code and your notes are separate

For this installation:

- App repository: `C:\Users\mower\Documents\borg`
- Documents and images: `C:\Users\mower\borg`

The cross-platform default is `~/borg`. This folder is not part of the application repository and is never pushed by Borg.

Choose another document folder before starting:

```powershell
.\start-borg.ps1 -DataDir 'D:\My notes' -Port 4318
```

Or use `BORG_HOME` and `PORT` environment variables with `npm start`. An already running server must be stopped before switching its folder. You can run a second folder on a different port.

## Editing

- Right-click a document, or use its three-dot button, to open, rename, duplicate, export, or move it to Trash. Rename changes the display title while keeping the stable filename. Duplicates get new section IDs and share the same local images. Trash has Restore, and a move-to-trash notification offers Undo. Restoring never overwrites another document.
- Drag a document by its dotted handle to reorder it. The menu also has Move up/down and Pin/Unpin. Pinned documents stay in a separate group at the top; dragging across groups adopts the destination group's pin state. Order and pins are saved in `.workspace.json` inside the document folder, with conflict protection across tabs.
- Trash offers **Delete permanently** with a confirmation dialog. It deletes that trash entry and its saved history up to the time it was trashed. Images are retained because other documents or histories may share them. Permanent deletion cannot be undone in Borg.
- Create and rename documents; edits save automatically. **Saved locally** confirms persistence.
- Rename headings, add sections and subsections, and fold an individual section or the entire outline.
- Open the sliders beside a heading for task status (`TODO`, `NEXT`, `WAITING`, `DONE`), priority (`A`, `B`, `C`), scheduled date, deadline, and tags.
- Priority appears beside task status. Tags appear as coloured pills below section headings, including folded sections, and in the agenda. The agenda's tag picker matches any selected tag and combines with priority, date, and text filters. Clear tags restores all tags.
- Use **Save & close** to finish editing task properties. The panel closes after saving succeeds and stays open if saving fails.
- In that panel, move a section up/down, nest/unnest it, or delete it. The immediate undo button restores a section operation until the next edit. Text editing has its own undo/redo history.
- Format text with the toolbar: bold, italic, underline, strike, headings, numbered/bullet lists, quotes, code, links, and dividers. Markdown typing shortcuts work too.
- Paste screenshots or images copied with a website's **Copy image** command. Or use the image button and file drag-and-drop. Select an image to expose its four corner handles, numeric width, and an optional caption. Captions render as **Figure N: caption** and are numbered in document order, including folded sections; images without captions are not numbered. The left/centre/right icons align the selected image, or selected text. Existing image alternative text remains available for accessibility; captions are used as the accessible description when present. PNG, JPEG, GIF, and WebP up to 12 MB are supported. The original image is retained; resizing changes its displayed width only.
- Links appear blue and underlined. Click a website link to open a new tab. The link dialog accepts addresses such as `google.com`, or a Borg document and a target inside it: section, figure, table, or equation. Clicking a reference expands its section and ancestors, scrolls to it, and briefly highlights the destination. Targets have stable IDs; renaming documents and reordering sections or blocks preserves links. Captioned figures, tables, and display equations are numbered in document order, including folded content. Link text remains editable. Borg URLs support `document`, `section`, and `target` parameters.
- `Ctrl/Cmd+B`, `I`, `U`: formatting. `Ctrl/Cmd+K`: link. `Ctrl/Cmd+S`: save now. `Ctrl/Cmd+Z`: undo text.
- **Find anything…** opens a floating search window with document names, section paths, and highlighted snippets from text, tags, code, captions, equations, and table cells. Choose a result to expand and open its section; arrow keys and Enter also work. The sidebar stays in its chosen order. Agenda, Review, and Trash have a separate text filter. The agenda aggregates tasks from every readable `.borg` file, including files in subfolders. Filter today, the next seven days, all tasks, undated tasks, completed tasks, and priority. Open a task in its source document, select several tasks (or Select all) and Mark done, or reopen selected completed tasks. Select all applies to the visible filtered tasks; changing a filter clears the selection. Click the dates/details button to edit a task directly in the agenda. Batch changes save once per document; conflicts are reported and unsuccessful selections are retained.

Agenda dates use the computer's local calendar date. Missed deadlines always have their own section; missed scheduled dates appear separately as Scheduled earlier. Tasks due or scheduled today appear under Today; otherwise the earliest scheduled/deadline date determines the group. Today and week views also retain earlier unfinished tasks. “Overdue” in the summary counts expired deadlines; the agenda distinguishes these from missed scheduled dates. Soft red identifies missed deadlines, blue identifies today, and amber identifies dates coming up within the seven-day view. Text labels accompany the colours.

## Folders and link outlines

Use **New folder** beside DOCUMENTS to create a folder, and the folder-plus button on a folder to add a subfolder. Right-click a folder or use its pencil button to rename, move, or delete it. **Delete folder…** is available even when it contains documents or subfolders: after confirmation, they move to the parent folder (or All documents). Matching subfolder names receive a numeric suffix; no documents are deleted. The notification offers **Undo** until the next layout/order/pin change. Drag a document onto a folder or choose **Move to folder…** from its menu. Drop onto **All documents** to return it to the top level. Folders can nest up to 16 levels, and remember their collapsed state on this browser. Pinned documents remain accessible above the folder tree.

Folders are stored in the library's compact `.workspace.json` alongside order and pins; they organise the app without changing document filenames, links, or history. Library ZIP export/import includes folder structure and assignments, including empty folders. Import merges matching folder paths and preserves existing documents.

Hover over a link (or focus it with the keyboard) to preview its destination. Borg links show local document/section text, figure thumbnails, table samples, or rendered equations. Website links show their address and an Open button; previewing them makes no external request. Move into the card to read it, press Escape to dismiss, or use Open destination to navigate.

The Borg link picker shows folders, documents, sections, and reference targets as a collapsible outline. Use its chevrons to expand only the branches you need, or search across document names and targets. Selecting a document links to the whole document; selecting a section, figure, table, or equation links to that location.

## Colours, tables, equations, and document PDFs

- Select text, then use **Text colour** or **Highlight colour**. Choose a swatch or a custom colour; Default text colour and Remove highlight clear the formatting. Both are saved with the document and included in PDFs.
- **Insert table** chooses rows, columns, a header row, and an optional caption. Click in a cell and reopen **Table options** to add/remove rows or columns, toggle the header, merge/split selected cells, change the caption, or delete the table. Tab advances through cells and adds a row at the end.
- **Insert equation** adds a LaTeX block directly in the document. Write its source above a live preview, use **Copy** to copy the LaTeX source, then click outside (or press Escape / Ctrl+Enter) to finish. Click the rendered equation to edit again. Equations blend into the document without a box; only the editing view has a source panel. Changes save as you type, including unfinished source. Invalid LaTeX shows a readable error and remains editable. Use KaTeX-supported math without surrounding dollar signs; arbitrary TeX packages, document preambles, and commands requiring trusted HTML are not supported. KaTeX and its fonts are bundled for offline use.
- Type or paste `$E = mc^2$` within a paragraph to render an **inline equation** when the closing dollar sign is entered. Click it to edit its source with a live preview and Copy button. Inline equations stay unnumbered; display equations keep their numbers. Both can be selected in the link picker and appear in PDF exports. Use `\$` for a literal dollar sign; dollar pairs with spaces just inside the delimiters, `$$` display delimiters, and code formatting stay literal.
- **PDF** in the document header, or **Export PDF…** in its menu, opens a print preview containing all sections, including folded ones. Choose **Print / Save as PDF**, then **Save as PDF** in the browser. Colours, images, captions, tables, equations, tasks, and code are included. Printing never changes the document's fold state. Browser headers/footers can be disabled in the print dialog.

## Review and PDF reports

The **Viewer** navigation has Document, Agenda, and **Review**. Review shows completed tasks for a calendar day, Monday-to-Sunday week, month, year, or a custom inclusive range of up to ten years. Use the arrows to review earlier periods. Filter by document, priority, tags (any selected tag), or the sidebar search. Daily bars include zero days; expand the bars for a closer look at long ranges. Counts and the daily average use the full selected range.

Tag and priority summaries show counts and percentages for the selected tasks. Tasks with multiple tags appear under each tag; priority counts include No priority and count each task once. Untagged tasks appear as No tags. These summaries are included in the PDF by default and can be turned off.

**Customize report** changes the title, adds reflections, and chooses whether to include the chart and task list. **Export PDF** opens the browser print dialog: choose **Save as PDF**. The print layout excludes application controls, repeats task-table headings, and splits longer charts into monthly panels with the same vertical scale. Printing uses local [browser print styles](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Printing); no report data is uploaded.

Borg records a local calendar completion date whenever a task changes to DONE, including batch completion. **Completed on** can be edited in task properties or from Review. Reopening clears the date; completing again records the latest completion. Existing/imported DONE tasks without a date remain **Date unknown**, rather than being counted as completed today. Review offers a list where you can assign their dates. Org imports preserve valid CLOSED dates and retain the original CLOSED line.

One-off tasks count while marked DONE, using their latest completion date.
Repeating tasks count once per logged occurrence, including after reopening or
turning repetition off. Review labels these rows **Repeating**, offers a task-type
filter, and includes the label in exported PDFs. Their tags, priorities and titles
come from the completion snapshot. Correct an occurrence's date with its edit
button without changing the next due date. Trashed/deleted documents and sections
are excluded. Export a PDF for a durable report snapshot.

### Repeating tasks

Open task properties in a document or Agenda and set **Repeat → Repeating task**.
Choose every 1–999 days, weeks, months or years, with one of these behaviors:

- **Keep schedule; skip missed dates:** advance to the first occurrence after the
  completion date, keeping the original calendar pattern. Completing early still
  advances past the current occurrence.
- **Count from completion date:** start the next interval from the day you finish.
- **Advance one occurrence:** move forward one interval, even if it remains overdue.

Marking done (including Agenda batch completion) records the date, recording time,
current title/tags/priority and occurrence dates, then reopens the task as TODO.
Both deadline and scheduled dates advance if present; an undated task receives a
scheduled date. Fixed monthly/yearly patterns preserve their original day: January
31 moves to February's last day, then March 31; leap-day tasks return to February
29 in leap years. Changing a date or rule resets that calendar anchor.

Expand **History** below a task heading or in its Agenda dialog to see completions.
Multiple occurrences may be completed on the same day and count separately.
Turning Repeat off preserves the log. Each task supports up to 10,000 logged
occurrences; no old entries are silently discarded. Histories remain in `.borg`
files and library ZIPs. Older DONE tasks do not receive invented history.

## Code blocks

Use the code-block toolbar button or a fenced-code typing shortcut. Each block has a language selector and Copy button. Highlighting covers Python, C++, C, JavaScript, TypeScript, JSON, shell, CSS, HTML/XML, SQL, YAML, Java, Rust, Go, and Markdown. The language is saved with the code and preserved when importing Org source blocks. Press Tab to indent; use the usual code-block exit shortcut (three Enters at the end) to continue writing.

- **Python** and **JavaScript (Node.js)** have Run.
- **C++17** and **C11** have Build, Run, and Build & run. Run requires a successful build of the current code; editing the code requires rebuilding. Build artifacts last for this server session, subject to a 30-minute / 20-job cache limit.
- Other listed languages support highlighting only.

Execution happens only after pressing a code action. Output and errors appear below the block, with Stop while running. Leaving a document or folding away its running block stops that job. Output is temporary and is not saved into `.borg` files. Each snippet runs independently, in its own temporary working directory, without interactive input or state shared with other blocks. Code can use absolute paths when necessary.

**Local execution uses your account's permissions; it is not a security sandbox. Only run code you trust.** Run time is limited to 10 seconds, compilation to 30 seconds, and combined stdout/stderr to 128 KB. Only one code job runs at a time. These are usability limits, not protection against malicious code. Runtime commands use argument arrays without a shell; the existing loopback, origin, and session-token protections also apply to execution endpoints.

Each Python block has an **Interpreter** picker. Borg discovers Python on PATH, active environments, common Python installations, Conda environments (including `.conda/environments.txt`), virtualenvs, a library `.venv`/`venv`, and the Python bundled alongside Codex's Node runtime. The default favours configured/active/system Python, then your own Conda environments, with bundled Python as a fallback. **Choose another interpreter…** accepts an absolute executable path, validates Python 3, and can set it as the default for new blocks. Use Refresh interpreters after installing an environment.

Explicit interpreter choices are saved per block. Custom interpreter registrations and the library default live in `.runtimes.json`. A missing interpreter on another computer is shown as unavailable; select a replacement rather than silently running in another environment. The output identifies the interpreter that actually ran. Python runs with the environment's executable and executable/library directories on PATH; Borg does not install packages or invoke custom activation scripts.

Node.js is already required by Borg. C/C++ uses GCC or Clang, detecting PATH and common MinGW/MSYS2 locations. On Windows, Borg can also discover existing compilers in user WSL distributions. It builds and runs those snippets **inside that Linux distribution** and labels the toolchain beneath the code. WSL requires Python 3 to supervise the process group; Stop and time limits also terminate that Linux group. Native Windows and WSL binaries are separate targets. The C++ compiler on this laptop is GCC 11.4 in Ubuntu-22.04 (WSL); no new compiler installation was needed.

Missing tools are reported beside the code block; Borg does not download compilers. To choose a native executable, set `BORG_PYTHON`, `BORG_CXX`, or `BORG_CC` before starting Borg. These variables take executable paths, not commands with flags. WSL discovery uses [Microsoft's distribution and execution commands](https://learn.microsoft.com/windows/wsl/basic-commands).

Highlighting uses [Tiptap CodeBlockLowlight](https://tiptap.dev/docs/editor/extensions/nodes/code-block-lowlight) and lowlight, bundled locally for offline use.

## Importing old Org files

Click **Import files** in the sidebar. Select `.org`, `.borg`, or `.zip` files. ZIPs can contain nested folders of documents and images. If they link images, either select those image files too or use the folder picker to select the old Org folder with its images. The import runs locally; no files are sent to an online service. Imported documents receive new filenames, so repeat imports create copies.

The importer converts:

- `#+TITLE`, nested `*` headings, heading tags, TODO/DONE and common/custom task states;
- `[#A]`/`[#B]`/`[#C]` priorities, `SCHEDULED` and `DEADLINE` calendar dates;
- common inline emphasis, code, web/mail links, paragraphs, nested bullet/numbered lists;
- checkbox list markers (preserved as checkbox characters), source/example/quote blocks;
- local images supplied during import (deduplicated into Borg's assets folder);
- editable pipe tables, header separators, table captions, and display equations delimited on separate lines by `\[` / `\]` or `$`.

The completion report calls out limitations:

- Property drawers, clock/log entries, and unsupported directives remain visible as text.
- Org `+`, `++` and `.+` repeaters in days, weeks, months and years become repeating
  tasks with matching advancement behavior. Hourly, range/habit, and conflicting
  repeat schedules remain as text with a warning. Borg applies a task's repeat
  rule to both its deadline and scheduled date.
- Time-of-day is preserved as text and **does not create timed reminders**. Org
  logbook text is retained but is not converted into Borg completion-history entries.
- Custom task states map to TODO or DONE; NEXT and WAITING are retained. Unsupported priorities map to B.
- File/ID links remain text. Remote images are not fetched. Missing or ambiguous image references are shown as placeholders and reported. Choose the associated files to import images.
- This is a practical Org subset, not a complete Org parser. Nested emphasis, inline LaTeX and arbitrary LaTeX environments, Babel execution, dynamic blocks, attachments resolved through Org ID databases, and advanced agenda semantics are not implemented.

Original `.org` files are never modified. Keep them until you have reviewed the imported documents. `.borg` imports are supported too; document-only exports/imports expect referenced assets to already be present in the document folder. **Download library ZIP** in the sidebar packages active `.borg` documents, images, and document order/pins. Import the ZIP on the other computer. Borg preserves rich content and reference targets, remaps links between imported Borg documents if filenames collide, and never overwrites existing notes. The import report identifies failures per file. Standard unencrypted ZIPs are limited to 64 MB compressed, 256 MB expanded, 12 MB per entry, and 2,000 entries. Unsafe paths and duplicate filenames are rejected.

The portable ZIP excludes Trash, saved version history, and machine-specific runtime settings. To preserve those too, or to move a larger library, copy **the whole `~/borg` folder**, including hidden files and `assets/`. Original Org files are converted to Borg; this is not an Org exporter.

## Storage and recovery

`.borg` files contain compact UTF-8 JSON with a versioned schema. Rich content uses Tiptap's editor JSON. You do not need to edit these files by hand. Images are stored once by content hash in `assets/`, not embedded as large base64 strings. There is no database, third-party runtime connection, telemetry, or CDN dependency.

Saves use a flushed temporary file followed by rename, with optimistic revision checks to avoid overwriting changes from another Borg tab. The last **20 changed saved versions** of each document are retained in `.history/`. Existing invalid/unsupported documents are reported and left untouched. There is no automatic image cleanup, so deleting an image from a note does not destroy its file or break historical copies.

Unsaved edits are also cached in browser storage when possible. On reopening the document, Borg offers recovery. If another writer changed a file, saving stops and offers **Download edits**, retry, or an explicitly confirmed reload of the disk version. Back up the entire library periodically; browser recovery and the short local history are not a substitute for a backup.

For manual history recovery, stop Borg and copy the desired `.history/*.borg` snapshot into the main library as a new `.borg` file, then start Borg. Snapshots use a filename hash and timestamp; their document titles are inside the JSON. Symlinked files and folders are intentionally rejected.

## Development and checks

```sh
npm test
npm run build
npm run build:icon
```

The tests cover document Trash/restore, batch task completion, caption numbering, agenda date grouping, Org migration, metadata, images, preservation of unsupported content, file validation, traversal/link rejection, backups, concurrent saves, image deduplication, and local HTTP access controls.

The local server serves `dist/`. For frontend iteration, rebuild and reload; this keeps the app and its protected file API on the same origin.

Implementation: React + Tiptap, Vite build, Node standard-library server. Image resizing is a custom Tiptap node view. References: [Tiptap StarterKit](https://tiptap.dev/docs/editor/extensions/functionality/starterkit), [image node](https://tiptap.dev/docs/editor/extensions/nodes/image).

The Borg-inspired cartoon head is an original SVG with a multi-resolution Windows icon generated by `scripts/make-icon.mjs`. This personal project is not affiliated with Star Trek or its owners.

## Publishing an update

Bump `package.json` using **major.minor.patch**, add its entry in `CHANGELOG.md`,
and push to `main`. The installer workflow tests and packages all five platforms,
checks installation, upgrade and downgrade handling, then publishes a GitHub
Release with all installers and checksums. A release stays a draft until all
uploads finish. Existing published versions are never overwritten: use a new
version for the next update. Rerunning a failed workflow can resume its draft.
The repository must allow its workflow token to write repository contents.
