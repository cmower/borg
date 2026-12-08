# Local Notes test

A separate, unbranded browser experiment for reading and writing user-selected
local text files and remembering a folder handle across visits. It contains no
application code or document data from the main app.

From the repository root, run `node experiments/local-notes/build.mjs`. Publish
only `experiments/local-notes/dist/` to the test repository's Pages branch.
Run its checks with `node --test experiments/local-notes/test.mjs`.

Use desktop Chrome or Edge over HTTPS (or localhost). Select an empty test
folder, create a note, save, then close and reopen the page. Browser policy
controls whether another permission prompt is required. Forget connection
removes the IndexedDB directory handle; it does not delete files or revoke the
browser's permission setting.

The demo lists only top-level UTF-8 `.txt` files, capped at 2 MB each. Writes are
automatic after an 800 ms pause or every 5 seconds of continuous typing. Save
locally and Ctrl/Cmd+S flush immediately. Switching notes or disconnecting saves
pending edits first; a failure leaves the editor and recovery download available.
Typing remains enabled while a save is in progress. Web Locks serialize this site's tabs;
revision checks detect edits made by another tab or application before saving.
The File System Access writable stream commits on close. No service worker,
cookies, document cache, telemetry, or network data API is used. A restrictive
CSP blocks network connections; the host still serves ordinary static assets.
