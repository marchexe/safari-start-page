import { decodeSettings, defaultState } from './state.js';

const settingsKey = 'current';

export async function openStore(indexedDB = globalThis.indexedDB,
  storage = globalThis.browser?.storage?.local, locks = globalThis.navigator?.locks) {
  if (!storage) {
    if (globalThis.location?.protocol === 'safari-web-extension:') {
      throw new Error('Safari extension storage is unavailable.');
    }
    return openDatabase(indexedDB);
  }
  if (!locks) throw new Error('Safari cannot coordinate settings updates.');

  const load = async () => (await storage.get(settingsKey))[settingsKey];
  const save = state => storage.set({ [settingsKey]: state });
  const locked = operation => locks.request('custom-start-page-settings', operation);

  await locked(async () => {
    if (await load() !== undefined) return;
    const previous = await openDatabase(indexedDB);
    try {
      await save(decodeSettings(await previous.read()));
    } finally {
      previous.close();
    }
  });

  return {
    read: async () => (await load()) ?? defaultState(),
    update: change => locked(async () => {
      const state = decodeSettings(change((await load()) ?? defaultState()));
      await save(state);
      return state;
    })
  };
}

function openDatabase(indexedDB) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('custom-start-page', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('settings');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve({
        read: () => transact(database),
        update: change => transact(database, change),
        close: () => database.close()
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
