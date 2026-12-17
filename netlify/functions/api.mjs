import { getStore } from '@netlify/blobs';
import { makeHandler } from './lib/router.mjs';
import { sendAll, vapidPublicKey } from './lib/webpush.mjs';

const blobs = () => getStore({ name: 'familles', consistency: 'strong' });

const store = {
  get: (id) => (/^[\w-]{8,32}$/.test(id) ? blobs().get(id, { type: 'json' }) : null),
  set: (id, f) => blobs().setJSON(id, f),
  // Codes Premium déjà utilisés : code → famille (store à part, pour ne pas gêner les relances).
  getCode: (code) => getStore({ name: 'codes', consistency: 'strong' }).get(code),
  setCode: (code, fid) => getStore({ name: 'codes', consistency: 'strong' }).set(code, fid),
};

const handle = makeHandler({
  store,
  vapidPublicKey,
  premiumCodes: (process.env.PREMIUM_CODES || '').split(','),
  paymentLink: process.env.STRIPE_PAYMENT_LINK || '',
  push: async (f, notes) => {
    if (await sendAll(f, notes)) await store.set(f.id, f);
  },
});

export default (req) => handle(req);

export const config = { path: '/api/*' };
