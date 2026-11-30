// IndexedDB Key-Value-Speicher mit localStorage-Fallback (z. B. privater Modus)
const DB_NAME = 'smart-shopping';
const STORE = 'kv';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    if (!('indexedDB' in window)) return resolve(null);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  return dbp;
}

export async function get(key, fallback = null) {
  const db = await open();
  if (!db) {
    try { const v = localStorage.getItem('ss:' + key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  }
  return new Promise((resolve) => {
    const r = db.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result ?? fallback);
    r.onerror = () => resolve(fallback);
  });
}

export async function set(key, value) {
  const db = await open();
  if (!db) { try { localStorage.setItem('ss:' + key, JSON.stringify(value)); } catch {} return; }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function del(key) {
  const db = await open();
  if (!db) { try { localStorage.removeItem('ss:' + key); } catch {} return; }
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
  });
}
