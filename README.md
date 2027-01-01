# Borg — Browser Org

Borg is a free workspace for notes, outlines, tasks and agendas, inspired by
Emacs Org mode.

## Use Borg in your browser

Visit [borgmode.app](https://borgmode.app/) and select **Open Borg**.
You don't need an account or an installation. Borg never uploads your files.

- **Chrome or Edge on desktop** — Choose an empty folder or a folder of
  `.org` and `.borg` files. Grant read and write access to edit the files in place.
- **Firefox** — Select **Open browser library** or **Import files**. Borg
  saves changes in local browser storage. Imported originals stay unchanged.
  Return to the same site in the same browser profile to reopen your library.
  Use **Export → Download library ZIP** for backups, especially before clearing site data.

You can also [try the demo](https://borgmode.app/demo/) without giving Borg
access to a folder.

## Work with Org and Borg files

**Upgrading from Borg 2** — Existing Borg documents open without conversion.
Update all devices that share a library before pinning or reordering Org or
linked files. Borg 2 cannot read those workspace entries or display text
above the first section.

Open a folder to edit its files directly. **Import** makes local copies and
converts imported Org files to Borg documents. Choose the format for a new
document in **File format**.

| Format | When to use it |
| --- | --- |
| Org (`.org`) | Share UTF-8 plain text with Emacs. Switch between the visual editor and **Source** to work with advanced Org syntax. |
| Borg (`.borg`) | Use the full rich text and image tools. You can export an Org copy.[^org] |

In either format, click below the title or press Enter from the title to
write before the first section. You can also write a note with no sections.

Select **Σ** to insert inline or display maths. Enter just the LaTeX expression.
Click an existing equation to switch between **Inline** and **Display**.
For a numbered display, tick **Number equation**. To reference it, use
**Add link → Borg document** and choose the equation. You can also type
`$E = mc^2$` inline or put `\[`, the expression and `\]` on separate lines.

Edit Org tables in the visual editor. Borg preserves `#+TBLFM` formulas
without recalculating them. After adding or removing rows or columns, check
the references and recalculate in Emacs.

### Link a folder or file

Under **Linked** in the sidebar, choose **Connect folder** to include its
subfolders or **Link file** to edit a single document in place. In either
installed edition, enter the full path. On the website, select the file or
folder in desktop Chrome or Edge. The demo and Firefox browser library
cannot link local files or folders.

Linking a single file gives the website no access to nearby images, Emacs
locks or auto-saves. Connect the containing folder if you need those files.
To add images to a linked Borg document, connect its containing folder.
New images go into the connected folder’s `assets` directory.
Choose separate locations so connections don’t overlap.

Use **Folder settings** to change a sidebar name, choose a default format for
new documents or include the folder's tasks in Agenda and Review. Each library
remembers its connections on this device. Choose **Reconnect** if permission
expires. **Disconnect** leaves the files where they are.

If you share the primary folder, be aware that pinning or reordering notes can
save linked filenames and relative paths in `.workspace.json`. Borg filters
those entries out of the primary library ZIP.

Drag a document onto a folder or choose **Move to folder…** from its menu.
Moving between locations moves the file on disk. For an individually linked
file, use **Copy to folder…** to keep the original in place. Check links
after moving or copying a document. Paths may need updating.

### Recover edits and back up your files

If the file changes outside Borg, choose **Review changes** to compare the
saved file and your draft. An Emacs lock or recent auto-save pauses saving.
Resolve it in Emacs before replacing the file. Borg leaves the lock and the
auto-save untouched.

**History** keeps up to 20 earlier versions per document, including the
original source text of Org files. If an external editor overwrites Borg’s
last edit, that version is also available. History for linked items lives
in local app data or browser site storage. Compare with a saved version or an
available Emacs auto-save, choose the text to keep and select **Preview result**.
Use **Save a copy** to keep both files. **Restore and save** asks for
confirmation before replacing the original.

**Export → Download library ZIP** backs up the primary folder, including native
Org source. Back up linked folders, linked files and external attachments separately.
The ZIP omits history and Trash. With an Org-only primary folder, Borg stores
its history and workspace settings in local app data or browser site storage.
Clearing site data can remove browser drafts, folder permissions and history.

[^org]: Choose **Download .org** for one document or **Export → Export library as .org (ZIP)** for the primary folder. Some rich formatting may be simplified.

## Download an installed edition

Get the installer from the [latest GitHub release](https://github.com/cmower/borg/releases/latest),
under **Assets**.

| Operating system | Opens in your browser | Dedicated desktop app |
| --- | --- | --- |
| Windows 10/11, 64-bit | `Assimilate-win32-x64.exe` | `Assimilate-desktop-win32-x64.exe` |
| macOS, Apple Silicon | `Assimilate-darwin-arm64.zip` | `Assimilate-desktop-darwin-arm64.zip` |
| macOS, Intel | `Assimilate-darwin-x64.zip` | `Assimilate-desktop-darwin-x64.zip` |
| Linux, Intel/AMD | `Assimilate-linux-x64.tar.gz` | `Assimilate-desktop-linux-x64.tar.gz` |
| Linux, ARM | `Assimilate-linux-arm64.tar.gz` | `Assimilate-desktop-linux-arm64.tar.gz` |

Choose an edition and the installer for your computer. **Borg Desktop** has its
own window and supports optional Emacs navigation. **Borg** opens in your web
browser. You can install both and select the same document folder; no conversion
is needed. The desktop download is larger because it bundles the browser engine.

macOS and Linux have two builds because Intel/AMD and ARM processors need different bundled
runtimes. These are alternatives, not extra installation steps. On macOS, **About
This Mac** shows your chip; on Linux, `uname -m` shows `x86_64` (x64) or `aarch64`
(arm64). The `.sha256` files are optional download checksums.

The browser edition needs a modern web browser. Desktop includes its own engine.
Both installers include the runtime and app;
no separate Node.js, Git, or Codex installation is needed. Choose an installer
above rather than GitHub's **Source code** archives.

The builds are currently unsigned, and macOS builds are not notarized. Your
operating system may show a warning; workplace installation policies may apply.

## Windows

1. Download and run **Assimilate-win32-x64.exe** or **Assimilate-desktop-win32-x64.exe**.
2. Choose where to keep your Borg documents. The default is
   `C:\Users\your-name\borg`.
3. Choose whether to create a desktop shortcut, then finish setup.
4. Open **Borg** (browser) or **Borg Desktop** from the Start menu or desktop.

Installation is for your account and does not require administrator access.
Closing the window leaves the local server running. Use the matching **Stop Borg**
or **Stop Borg Desktop** shortcut to stop it after closing the app.

## macOS

1. Download the ZIP for your Mac: **arm64** for Apple Silicon or **x64** for Intel.
2. Extract the ZIP and open **Assimilate.command** in the extracted folder.
3. Choose your document folder (default: `~/borg`) and whether to create a
   desktop shortcut.
4. Open `~/Applications/Borg.app` or `~/Applications/Borg Desktop.app`, depending
   on your chosen edition, or use its desktop shortcut.

To stop the local server after saving, run this in Terminal:

```sh
~/Applications/Borg.app/Contents/MacOS/borg --stop
```

For the desktop edition, close its window first and use
`"$HOME/Applications/Borg Desktop.app/Contents/MacOS/borg" --stop`.

## Linux

1. Download the archive for your computer: **x64** for Intel/AMD or **arm64** for ARM.
2. Extract it, open a terminal in the extracted folder, and run:

   ```sh
   ./assimilate
   ```

3. Choose your document folder (default: `~/borg`) and whether to create a
   desktop shortcut.
4. Open **Borg** or **Borg Desktop** from your applications menu or desktop. Some desktops require
   marking the desktop shortcut as trusted first.

The editions install to `~/.local/share/borg` and `~/.local/share/borg-desktop`.
Use the matching **Stop Borg** or **Stop Borg Desktop** entry in the applications
menu after closing the app. A graphical Linux desktop with Chromium's system
libraries and user namespaces enabled is required for Borg Desktop.

## Update Borg

1. Wait for **Saved locally**, then close Borg's browser tabs and desktop window.
2. Download the installer for your OS from the
   [latest release](https://github.com/cmower/borg/releases/latest).
3. Download the same edition you installed. Run it again, following the same
   steps as above. Assimilate detects the
   installed version, remembers your document folder, stops the installed server,
   and updates the app while preserving your notes.
4. Open Borg again. Check **Help** for the installed version.

Use the same document folder during an update. Choosing a different folder opens
a different library; it does not move the old one. Repeat the update on each
computer. Updating Borg does not synchronize documents between computers.

Versions use **major.minor.patch**. Release notes describe what changed;
installers support reinstalling the same version and reject downgrades.

## Browser edition (optional hosting)

The release also includes **Borg-browser.zip** for hosting Borg as a static
HTTPS website. You can also use the hosted version at
[borgmode.app](https://borgmode.app/).

Open a hosted copy in desktop Chrome or Edge, choose your local Borg folder,
and allow file access. The website edits the same files as the installed app
and remembers your folder connection where browser permissions allow it.
The installed editions also support running code locally. Emacs navigation is
available only in Borg Desktop because browsers reserve some of those shortcuts.

See [browser hosting setup](docs/browser-hosting.md) for deployment and updates.

## Licence

Borg is available under the [MIT licence](LICENSE). Bundled third-party
software retains its own licences.
