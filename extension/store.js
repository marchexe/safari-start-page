import { defaultState } from './state.js';

export function openStore(indexedDB = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('custom-start-page', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('settings');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve({
        read: () => transact(database),
        update: change => transact(database, change)
      });
    };
  });
}

function transact(database, change) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('settings', change ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('settings');
    const request = store.get('current');
    let state, failure;
    request.onsuccess = () => {
      try {
        state = request.result ?? defaultState();
        if (change) {
          state = change(state);
          store.put(state, 'current');
        }
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Saving settings was interrupted.'));
    transaction.oncomplete = () => resolve(state);
  });
}
