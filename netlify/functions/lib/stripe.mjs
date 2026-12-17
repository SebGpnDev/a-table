// Paiement Premium avec Stripe : vérification des messages envoyés par Stripe
// (webhook) et déblocage de la famille qui a payé.
import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_S = 5 * 60;

// Vérifie l'en-tête Stripe-Signature (t=…,v1=…) sur le corps brut de la requête.
export function verifySignature(rawBody, header, secret, nowS = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  let t = null;
  const sigs = [];
  for (const part of String(header).split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') sigs.push(v);
  }
  if (!t || !sigs.length || Math.abs(nowS - Number(t)) > TOLERANCE_S) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex'));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), expected));
}

export function signForTest(rawBody, secret, t) {
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex')}`;
}

// Applique un événement Stripe. store : get/set des familles, getSub/setSub (abonnement → famille).
// Renvoie un petit texte pour les journaux.
export async function applyEvent(event, store) {
  const o = event?.data?.object || {};
  switch (event?.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if (!['paid', 'no_payment_required'].includes(o.payment_status)) return 'paiement en attente';
      const fid = o.client_reference_id;
      const f = fid && (await store.get(fid));
      if (!f) return `famille inconnue : ${fid}`;
      f.premium = true;
      f.stripe = { customer: o.customer || null, subscription: o.subscription || null, session: o.id, at: Date.now() };
      await store.set(fid, f);
      if (o.subscription) await store.setSub(o.subscription, fid);
      return `premium activé : ${fid}`;
    }
    case 'customer.subscription.deleted': {
      const fid = await store.getSub(o.id);
      const f = fid && (await store.get(fid));
      if (!f) return `abonnement inconnu : ${o.id}`;
      f.premium = false;
      await store.set(fid, f);
      return `premium arrêté : ${fid}`;
    }
    default:
      return `ignoré : ${event?.type}`;
  }
}
