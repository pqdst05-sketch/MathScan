const open = new Promise((ok, no) => {
  const r = indexedDB.open('mathscan', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('projects', { keyPath: 'id' });
    r.result.createObjectStore('pages', { keyPath: 'id' });
  };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function run(store, mode, fn) {
  const db = await open;
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const put = (s, v) => run(s, 'readwrite', o => o.put(v));
export const get = (s, k) => run(s, 'readonly', o => o.get(k));
export const all = s => run(s, 'readonly', o => o.getAll());
export const del = (s, k) => run(s, 'readwrite', o => o.delete(k));
