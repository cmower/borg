# Local checks and releases

Use Node.js 22.12 or newer and pnpm 10.15.1. Install dependencies with
`pnpm install --frozen-lockfile`. Run `pnpm run check` to test Borg and
build both editions in memory without changing the running app.

To run this check before each branch push, use
`git config --local core.hooksPath .githooks` in your clone. If you use
custom Git hooks, call `node scripts/check.mjs` from your existing pre-push
hook instead. Ordinary pushes use no GitHub Actions runners.

## Local website preview

Run `pnpm run build:site`, then `pnpm run preview:site`. Open
[the local site](http://127.0.0.1:4178/). Stop with Ctrl+C. The preview
server only serves the static files in `dist-site/`. It has no document API.
The homepage and demo use fictional examples from `src/browser/samples.mjs`.
The demo uses a fresh in-memory directory and skips saved folder connections.
Open Borg uses a real folder with read/write permission.

The self-hosted ZIP is just the editor. The full website build also includes
the landing page, demo, guide, privacy page, downloads and a static host
`_headers` file. Check the live host honours the headers before launch.
Never serve the source tree, an installed app's server or a document folder.
The preview and builds do not deploy or change GitHub visibility.

## Publishing

1. Update the version in `package.json` and add its entry in `CHANGELOG.md`.
2. Run the local checks and push the tested commit to `main`.
3. In GitHub, open **Actions → Build installers → Run workflow** and select
   `main`. A version already listed in Releases skips the builds.

The workflow stages the static site and builds browser and desktop installers
for each platform. Native package, upgrade and clipboard checks run on their
target operating systems. The publishing job checks the uploaded files and
their checksum pairs, tags the tested commit and keeps installer downloads
for the three newest releases.

If a build fails before publication, choose **Re-run failed jobs** on that
same run to reuse the successful jobs and their draft.

If the release is already public and cleanup failed, run **Build installers**
on `main` with **Only finish installer cleanup** checked. This verifies the
latest release matches the current version and its checksums, then removes
remaining installer downloads older than the newest three releases. It skips
all builds and leaves tags and release notes in place.
