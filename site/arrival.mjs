import {browserDirectory,hasSavedFolder,storageMode} from '../src/browser/connection.mjs';

const seenHome='borg:seen-home';

export async function shouldOpenWorkspace(env, savedFolder=hasSavedFolder) {
  try {
    const mode=storageMode(env);
    if (mode==='unsupported') return false;
    let returning=false;
    try {
      returning=env.localStorage.getItem(seenHome)==='1';
      if (!returning) env.localStorage.setItem(seenHome,'1');
    } catch {
      // Some profiles allow a library but block localStorage.
    }
    if (env.location.hash) return false;
    if (returning) return true;

    // Existing users may have a library but no visit flag yet. Only check for
    // its presence here. The editor handles permissions and opens documents.
    if (mode==='folder') return await savedFolder();
    return Boolean(await browserDirectory(env.navigator.storage));
  } catch {
    // A blocked or unavailable storage API must not hide the homepage.
    return false;
  }
}
