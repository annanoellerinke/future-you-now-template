import { isOnboardingDraft, type OnboardingDraft } from './onboarding';
const dbName = 'future-you-now-onboarding-v1';
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('drafts');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error('This browser could not open your draft. Try a regular browser window.'));
    req.onblocked = () => reject(new Error('Another tab is updating draft storage. Close that tab and reload this page.'));
  });
}
export async function readDraft(key: string): Promise<OnboardingDraft | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', 'readonly');
    const req = tx.objectStore('drafts').get(key);
    req.onsuccess = () => {
      try {
        if (req.result === undefined) resolve(undefined);
        else if (isOnboardingDraft(req.result)) resolve(req.result);
        else reject(new Error('This saved draft could not be read. Your existing calendar has not changed.'));
      } catch { reject(new Error('This saved draft could not be read. Your existing calendar has not changed.')); }
    };
    req.onerror = () => reject(new Error('Your draft could not be read. Please try again.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
    tx.onabort = () => { db.close(); reject(new Error('Your draft could not be read. Please try again.')); };
  });
}
export async function writeDraft(key: string, draft: OnboardingDraft): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    tx.objectStore('drafts').put(draft, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(new Error('Your draft could not be saved on this device. Keep this page open and try again.')); };
    tx.onabort = () => { db.close(); reject(new Error('Your draft was not saved. Please try again.')); };
  });
}
export async function removeDraft(key: string): Promise<void> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite');
    tx.objectStore('drafts').delete(key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(new Error('Could not close the saved draft.')); };
    tx.onabort = () => { db.close(); reject(new Error('Could not close the saved draft. Your calendar is still saved.')); };
  });
}
