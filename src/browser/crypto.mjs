import {sha256} from '@noble/hashes/sha2.js';
import {Buffer} from 'buffer';
export const randomUUID = () => globalThis.crypto.randomUUID();
export const randomBytes = count => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(count)));
export function createHash(algorithm) {
  if(algorithm !== 'sha256') throw new Error('Unsupported hash.');
  const hash=sha256.create();
  return {update(data){hash.update(typeof data==='string'?new TextEncoder().encode(data):data);return this;},digest(encoding){const bytes=Buffer.from(hash.digest());return encoding?bytes.toString(encoding):bytes;}};
}
