// Adresse à donner à Stripe : https://<site>/stripe-webhook
import { getStore } from '@netlify/blobs';
import { verifySignature, applyEvent } from './lib/stripe.mjs';

const fams = () => getStore({ name: 'familles', consistency: 'strong' });
const subs = () => getStore({ name: 'abonnements', consistency: 'strong' });

const store = {
  get: (id) => (/^[\w-]{8,32}$/.test(id) ? fams().get(id, { type: 'json' }) : null),
  set: (id, f) => fams().setJSON(id, f),
  getSub: (id) => subs().get(id),
  setSub: (id, fid) => subs().set(id, fid),
};

export default async (req) => {
  if (req.method !== 'POST') return new Response('Méthode non permise', { status: 405 });
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)) {
    return new Response('Signature invalide', { status: 400 });
  }
  const note = await applyEvent(JSON.parse(raw), store);
  console.log('stripe', note);
  return new Response('ok');
};

export const config = { path: '/stripe-webhook' };
