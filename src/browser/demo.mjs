import {sampleLibrary} from './samples.mjs';

// A per-tab, in-memory directory for the real browser Store. No picker, database,
// origin-private filesystem or previously granted folder is involved.
function directory(name) {
  const entries = new Map();
  function get(key, kind, create) {
    if (!entries.has(key)) {
      if (!create) throw new DOMException('Missing entry', 'NotFoundError');
      entries.set(key, kind === 'file' ? file(key) : directory(key));
    }
    const item = entries.get(key);
    if (item.kind !== kind) throw new DOMException('Wrong entry type', 'TypeMismatchError');
    return item;
  }
  return {
    name, kind:'directory',
    entries:() => entries.entries(),
    getDirectoryHandle:(key, options) => get(key, 'directory', options?.create),
    getFileHandle:(key, options) => get(key, 'file', options?.create),
    removeEntry(key) {
      const item = entries.get(key);
      if (!item) throw new DOMException('Missing entry', 'NotFoundError');
      if (item.kind === 'directory' && !item.entries().next().done) {
        throw new DOMException('Directory not empty', 'InvalidModificationError');
      }
      entries.delete(key);
    },
  };
}

function file(name) {
  let contents = new File([], name);
  return {
    name, kind:'file', getFile:() => contents,
    createWritable() {
      let pending;
      return {
        write(data) { pending = new File([data], name); },
        close() { contents = pending; },
        abort() { pending = undefined; },
      };
    },
  };
}

export function demoLibrary(today) {
  const {documents, workspace} = sampleLibrary(today);
  const root = directory('Sample documents');
  for (const [name, value] of Object.entries({...documents, '.workspace.json':workspace})) {
    const writer = root.getFileHandle(name, {create:true}).createWritable();
    writer.write(JSON.stringify(value));
    writer.close();
  }
  // Serialise only within this tab. There is nothing to lock across origins/tabs.
  let queue = Promise.resolve();
  const locks = {request(_name, fn) {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  }};
  return {root, locks};
}
