import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultState } from '../extension/state.js';
import { openStore } from '../extension/store.js';

test('extension storage serializes edits from multiple tabs and reopens the saved state', async () => {
  let saved = defaultState();
  const storage = {
    get: async key => ({ [key]: structuredClone(saved) }),
    set: async value => { saved = structuredClone(value.current); }
  };
  let queued = Promise.resolve();
  const locks = {
    request(name, operation) {
      assert.equal(name, 'custom-start-page-settings');
      const result = queued.then(operation);
      queued = result.catch(() => {});
      return result;
    }
  };
  const first = await openStore(undefined, storage, locks);
  const second = await openStore(undefined, storage, locks);
  await Promise.all([
    first.update(state => ({ ...state, appearance: { ...state.appearance, size: 80 } })),
    second.update(state => ({ ...state, appearance: { ...state.appearance, showLabels: false } }))
  ]);
  assert.deepEqual((await (await openStore(undefined, storage, locks)).read()).appearance,
    { ...defaultState().appearance, size: 80, showLabels: false });
});
