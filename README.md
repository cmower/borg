# Borg — Browser Org

Borg is a local, browser-based workspace for notes, outlines, tasks, and agendas,
inspired by Emacs Org mode. Your documents and images stay on your computer.

## Download

Get the installer from the [latest GitHub release](https://github.com/cmower/borg/releases/latest),
under **Assets**. Sign in to GitHub with access to this repository.

| Operating system | Download |
| --- | --- |
| Windows 10/11, 64-bit | `Assimilate.exe` |
| macOS | Apple Silicon: `Assimilate-darwin-arm64.zip` · Intel: `Assimilate-darwin-x64.zip` |
| Linux | Intel/AMD: `Assimilate-linux-x64.tar.gz` · ARM: `Assimilate-linux-arm64.tar.gz` |

Choose **one installer** for your computer. Windows has one download. macOS and
Linux have two builds because Intel/AMD and ARM processors need different bundled
runtimes. These are alternatives, not extra installation steps. On macOS, **About
This Mac** shows your chip; on Linux, `uname -m` shows `x86_64` (x64) or `aarch64`
(arm64). The `.sha256` files are optional download checksums.

You need a modern web browser. The installers include the runtime and app;
no separate Node.js, Git, or Codex installation is needed. Choose an installer
above rather than GitHub's **Source code** archives.

The builds are currently unsigned, and macOS builds are not notarized. Your
operating system may show a warning; workplace installation policies may apply.

## Windows

1. Download and run **Assimilate.exe**.
2. Choose where to keep your Borg documents. The default is
   `C:\Users\your-name\borg`.
3. Choose whether to create a desktop shortcut, then finish setup.
4. Open **Borg** from the Start menu or desktop. It starts the local server and
   opens Borg in your default browser.

Installation is for your account and does not require administrator access.
Closing the browser leaves Borg running. Use **Stop Borg** in the Start menu to
stop it after your edits have saved.

## macOS

1. Download the ZIP for your Mac: **arm64** for Apple Silicon or **x64** for Intel.
2. Extract the ZIP and open **Assimilate.command** in the extracted folder.
3. Choose your document folder (default: `~/borg`) and whether to create a
   desktop shortcut.
4. Open **Borg** from `~/Applications/Borg.app` or its desktop shortcut.

To stop the local server after saving, run this in Terminal:

```sh
~/Applications/Borg.app/Contents/MacOS/borg --stop
```

## Linux

1. Download the archive for your computer: **x64** for Intel/AMD or **arm64** for ARM.
2. Extract it, open a terminal in the extracted folder, and run:

   ```sh
   ./assimilate
   ```

3. Choose your document folder (default: `~/borg`) and whether to create a
   desktop shortcut.
4. Open **Borg** from your applications menu or desktop. Some desktops require
   marking the desktop shortcut as trusted first.

The app installs to `~/.local/share/borg`. Use **Stop Borg** in the applications
menu to stop its local server after saving.

## Update Borg

1. Wait for **Saved locally** in Borg, then close its browser tabs.
2. Download the installer for your OS from the
   [latest release](https://github.com/cmower/borg/releases/latest).
3. Run it again, following the same steps as above. Assimilate detects the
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
The installed app remains available for other browsers and for running code.

See [browser hosting setup](docs/browser-hosting.md) for deployment and updates.
