# Host the Borg browser edition

The browser edition uses the same `.org` and `.borg` files as the installed app. It runs
on a static website without a Borg server, account or cloud storage.

## Set up

1. Extract `Borg-browser.zip` and upload its contents to a static HTTPS host.
   Serve `index.html` at the site root or a subdirectory such as `/borg/`.
   Keep all assets alongside it; relative URLs support either location.
2. Open the site in a current version of Chrome, Edge or Firefox.
3. In desktop Chrome or Edge, choose a folder of notes or an empty one and
   allow read/write access. In Firefox choose **Open browser
   library** to start or **Import files** to load copies of existing notes.

For a local preview, serve the extracted directory on `http://localhost`.
Opening `index.html` directly with `file://` is not supported. Other browsers
can use the installed Borg app instead. The browser edition cannot execute
Python/C/C++ or other code snippets; use the installed app for that feature.

## Storage and privacy

**Folder access** edits the original files. Under **Linked**, choose
**Connect folder** to include subfolders or **Link file** for one document.
For access to nearby images, Emacs locks and auto-saves, connect the folder.
An individual link grants access only to the selected file. The browser remembers
each connection for this library in site data. Choose **Reconnect** to renew
access. Use **Folder settings** to choose the default format for new files and
whether tasks appear in Agenda and Review. Wait for **Saved locally** before closing.

Drag a document to a folder or use **Move to folder…**. Individually linked
files offer **Copy to folder…** and keep the original. Check links after a
move or copy. You can edit Org tables visually. Borg preserves formulas
and leaves recalculation to Emacs.

The primary Borg folder normally contains workspace settings, history and
Trash. For an existing Org-only folder, Borg keeps that information in private
browser storage, where it also keeps history for linked files and folders.
Clearing site data can remove it along with remembered connections and unsaved
drafts. **Download library ZIP** covers the primary folder only. Back up linked
files, linked folders and external attachments separately.

**Browser storage** saves this library on the device within the browser profile.
This mode and the demo cannot connect to local folders.
Wait for **Saved in browser** before closing. Imported files remain unchanged.
Reopen the same site to continue. Separate hostnames (including www), ports or
browser profiles have separate libraries. Clearing site data, closing a private
window or storage pressure may erase the library. Use **Export → Download library ZIP**
regularly and **Import → Choose files** to restore it. The ZIP excludes Trash and earlier revisions.

**History** keeps up to 20 earlier versions, including raw Org source. When Borg
detects an Emacs lock or recent auto-save, it pauses saving. Use **Review changes** to compare
available versions and **Save a copy** to keep edits separately. Resolve any
lock or auto-save in Emacs before replacing the file.

The app has no analytics or note uploads. Its Content Security Policy disables
network connections from application code. The host still receives requests
for the website assets and may keep its own access logs. External links open
only when followed by the user. No offline website cache is installed.

In folder mode, use **Change / disconnect folder** and **Forget this folder**
to remove the remembered references to this library and its linked items.
Your documents stay on disk. Edit a library in one edition at a time.
Close the installed copy's tabs before opening its folder
on the website. Revision checks reject stale saves, but cannot coordinate an
unrelated local editor or another website's access to the same files.

## Update

Wait for saved changes and close open Borg tabs. Replace the hosted website
with the contents of the new browser archive, keeping the same HTTPS address.
Reopen the site. Your document folder is separate and needs no conversion.
Serve `index.html` with `Cache-Control: no-cache` so visitors receive updates;
hashed files under `assets/` can use long-lived caching.

## Build from source

Use Node.js 22.12 or newer and pnpm. From the repository:

```sh
pnpm install --frozen-lockfile
pnpm run build:web
pnpm run package:web
```

The static output is `dist-web/`; the distributable is `release/Borg-browser.zip`.
Building and releasing the archive does not publish a website or change the
repository's visibility. Desktop builds continue to use `pnpm run build`.
