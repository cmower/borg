// Store unsaved work separately from both the library and on-disk version history.
// A library ID identifies a directory, including identically named browser folders.
export function createDraftStore(env) {
  let connection;
  function database() {
    if (!connection) connection = new Promise((resolve, reject) => {
      const request = env.indexedDB.open('borg-recovery', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('drafts', {keyPath:['library','id']});
        store.createIndex('library', 'library');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = null; };
        db.onclose = () => { connection = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { connection = null; throw error; });
    return connection;
  }

  async function transact(mode, operation) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', mode);
      const request = operation(tx.objectStore('drafts'));
      // A successful put can still be rolled back on commit (e.g. quota).
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error('Could not access recovery storage.'));
    });
  }

  // Older webviews or restricted profiles may have only localStorage. Read
  // both stores so a draft is still found if IndexedDB later becomes available.
  const prefix = library => 'borg:recovery:' + JSON.stringify(library) + ':';
  const key = (library, id) => prefix(library) + id;
  function fallback() {
    try { return env.localStorage; } catch { return null; }
  }

  async function saveDraft(library, snapshot) {
    const draft = {...snapshot, time:Date.now()};
    const local = fallback();
    try {
      await transact('readwrite', store => store.put({library, id:draft.id, draft}));
    } catch (error) {
      if (!local) throw error;
      local.setItem(key(library, draft.id), JSON.stringify(draft));
      return draft;
    }
    local?.removeItem(key(library, draft.id));
    return draft;
  }

  async function getDraft(library, id) {
    const local = fallback();
    let saved;
    try {
      saved = (await transact('readonly', store => store.get([library, id])))?.draft;
    } catch (error) {
      if (!local) throw error;
    }
    const backup = JSON.parse(local?.getItem(key(library, id)) || 'null');
    return backup && (!saved || backup.time >= saved.time) ? backup : saved || null;
  }

  async function listDrafts(library) {
    const result = new Map(), local = fallback();
    function add({id, document, time}) {
      if (!result.has(id) || result.get(id).time <= time) {
        result.set(id, {id, time, title:document?.title || id});
      }
    }
    let rows;
    try {
      rows = await transact('readonly', store => store.index('library').getAll(library));
    } catch (error) {
      if (!local) throw error;
    }
    for (const row of rows || []) add(row.draft);
    for (let i = 0; i < (local?.length || 0); i++) {
      const name = local.key(i);
      if (name?.startsWith(prefix(library))) add(JSON.parse(local.getItem(name)));
    }
    return [...result.values()].sort((a, b) => b.time - a.time);
  }

  async function clearDraft(library, id) {
    const local = fallback();
    try {
      await transact('readwrite', store => store.delete([library, id]));
    } catch (error) {
      if (!local) throw error;
    }
    local?.removeItem(key(library, id));
  }
  return {saveDraft, getDraft, listDrafts, clearDraft};
}

export const {saveDraft, getDraft, listDrafts, clearDraft} = createDraftStore(globalThis);
