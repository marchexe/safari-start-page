import { importSettings } from './state.js';

const endpoint = '/api/settings';
const headers = { 'X-Start-Page': '1' };

export async function openStore() {
  let snapshot;

  async function load() {
    const response = await fetch(endpoint, { headers: {
      ...headers, ...(snapshot && { 'If-None-Match': snapshot.tag })
    } });
    if (response.status === 304 && snapshot) return snapshot;
    if (!response.ok) throw new Error('Could not read local settings.');
    snapshot = { tag: response.headers.get('etag'), state: importSettings(await response.text()) };
    return snapshot;
  }

  return {
    read: async () => (await load()).state,
    async update(change) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const { tag, state } = await load();
        const updated = change(structuredClone(state));
        const response = await fetch(endpoint, {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': tag },
          body: JSON.stringify(updated)
        });
        if (response.status === 412) continue;
        if (!response.ok) throw new Error('Could not save local settings.');
        snapshot = { tag: response.headers.get('etag'), state: updated };
        return updated;
      }
      throw new Error('Settings changed in another tab. Please try again.');
    }
  };
}
