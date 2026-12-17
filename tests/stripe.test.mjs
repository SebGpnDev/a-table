import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifySignature, signForTest, applyEvent } from '../netlify/functions/lib/stripe.mjs';

const SECRET = 'whsec_test';

test('signature Stripe : valide, falsifiée, trop vieille', () => {
  const body = '{"id":"evt_1"}';
  const now = 1_800_000_000;
  const h = signForTest(body, SECRET, now);
  assert.equal(verifySignature(body, h, SECRET, now + 10), true);
  assert.equal(verifySignature(body + ' ', h, SECRET, now), false);
  assert.equal(verifySignature(body, h, 'whsec_autre', now), false);
  assert.equal(verifySignature(body, h, SECRET, now + 3600), false);
  assert.equal(verifySignature(body, `t=${now},v0=abc`, SECRET, now), false);
  assert.equal(verifySignature(body, null, SECRET, now), false);
});

function memStore() {
  const f = new Map(), s = new Map();
  return {
    f,
    get: async (id) => structuredClone(f.get(id) ?? null),
    set: async (id, v) => f.set(id, structuredClone(v)),
    getSub: async (id) => s.get(id) ?? null,
    setSub: async (id, fid) => s.set(id, fid),
  };
}

test('paiement réussi : la famille passe Premium ; fin d’abonnement : elle repasse en gratuit', async () => {
  const st = memStore();
  st.f.set('fam123456', { id: 'fam123456', premium: false });
  await applyEvent({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', client_reference_id: 'fam123456', payment_status: 'unpaid' } } }, st);
  assert.equal(st.f.get('fam123456').premium, false);
  await applyEvent({ type: 'checkout.session.completed', data: { object: { id: 'cs_1', client_reference_id: 'fam123456', payment_status: 'paid', subscription: 'sub_9' } } }, st);
  assert.equal(st.f.get('fam123456').premium, true);
  await applyEvent({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_9' } } }, st);
  assert.equal(st.f.get('fam123456').premium, false);
  assert.match(await applyEvent({ type: 'checkout.session.completed', data: { object: { client_reference_id: 'inconnue1', payment_status: 'paid' } } }, st), /inconnue/);
});
