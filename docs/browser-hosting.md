# Host the Borg browser edition

The browser edition opens the same `.borg` library as the installed app, using
desktop Chrome or Edge's folder picker. No Borg server, account, database, or
cloud storage is required. This archive contains a static website, not an installer.

## Set up

1. Extract `Borg-browser.zip` and upload its contents to a static HTTPS host.
   Serve `index.html` at the site root or a subdirectory such as `/borg/`.
   Keep all assets alongside it; relative URLs support either location.
2. Open the site in desktop Chrome or Edge and choose your existing Borg folder
   (usually `~/borg`), or an empty folder for a new library.
3. Allow the requested read/write access. The browser remembers the folder handle
   on this device. If access remains granted, future visits reopen the library;
   browser policy, cleared site data, or moving the folder may require reconnecting.

For a local preview, serve the extracted directory on `http://localhost`.
Opening `index.html` directly with `file://` is not supported. Other browsers
can use the installed Borg app instead. The browser edition cannot execute
Python/C/C++ or other code snippets; use the installed app for that feature.

## Storage and privacy

Documents, images, workspace settings, history and Trash stay in the chosen
folder. Only its directory handle is persisted in browser storage; unsaved
document drafts remain in memory. Wait for **Saved locally** before closing.
On a save error, keep the tab open and download edits before reconnecting.

The app has no analytics or note uploads. Its Content Security Policy disables
network connections from application code. The host still receives requests
for the website assets and may keep its own access logs. External links open
only when followed by the user. No offline website cache is installed.

Use **Change / disconnect folder** and then **Forget this folder** to remove
the remembered handle. This does not delete your documents. Edit a library in
one edition at a time; close the installed copy's tabs before opening its folder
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
