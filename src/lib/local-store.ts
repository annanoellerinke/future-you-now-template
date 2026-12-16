import type { PlannerState } from "./types";
export type LocalEnvelope = {
  state: PlannerState;
  revision: number;
  dirty: boolean;
};
const dbName = "future-you-now-v1";
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("plans");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new Error(
          "This browser cannot open local storage. Try a regular browser window.",
        ),
      );
  });
}
export async function readLocal(
  key: string,
): Promise<LocalEnvelope | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("plans", "readonly");
    const req = tx.objectStore("plans").get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
export async function writeLocal(
  key: string,
  value: LocalEnvelope,
): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("plans", "readwrite");
    tx.objectStore("plans").put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(
        new Error(
          "Could not save on this device. Export a backup before closing.",
        ),
      );
    };
  });
}
