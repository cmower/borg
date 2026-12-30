# Borg — Browser Org

Borg is a free workspace for notes, outlines, tasks and agendas, inspired by
Emacs Org mode.

## Use Borg in your browser

Visit [borgmode.app](https://borgmode.app/) and select **Open Borg**.
You don't need an account or an installation. Borg never uploads your files.

- **Chrome or Edge on desktop** — Choose an empty folder or your existing
  Borg folder. Grant access so Borg can read and save documents and images
  directly in that folder.
- **Firefox** — Select **Open browser library** or **Import files**. Borg
  saves changes in local browser storage. Imported originals stay unchanged.
  Return to the same site in the same browser profile to reopen your library.
  Use **Download library ZIP** for backups, especially before clearing site data.

You can also [try the demo](https://borgmode.app/demo/) without giving Borg
access to a folder.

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
HTTPS website. It is an alternative to installing Borg, not an additional
installer. No public Borg website is currently provided.

Open a hosted copy in desktop Chrome or Edge, choose your local Borg folder,
and allow file access. The website edits the same files as the installed app
and remembers your folder connection where browser permissions allow it.
The installed editions also support running code locally. Emacs navigation is
available only in Borg Desktop because browsers reserve some of those shortcuts.

See [browser hosting setup](docs/browser-hosting.md) for deployment and updates.

## Licence

Borg is available under the [MIT licence](LICENSE). Bundled third-party
software retains its own licences.
