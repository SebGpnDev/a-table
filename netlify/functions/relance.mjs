// Tourne chaque minute : envoie les relances automatiques.
import { getStore } from '@netlify/blobs';
import { tick } from './lib/core.mjs';
import { sendAll } from './lib/webpush.mjs';

export default async () => {
  const store = getStore({ name: 'familles', consistency: 'strong' });
  const { blobs } = await store.list();
  for (const { key } of blobs) {
    const f = await store.get(key, { type: 'json' });
    if (!f?.call?.active) continue;
    const notes = tick(f);
    if (!notes.length && f.call.active) continue;
    await sendAll(f, notes);
    await store.setJSON(key, f);
  }
};

export const config = { schedule: '* * * * *' };
