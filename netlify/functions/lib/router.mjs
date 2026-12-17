// Routes HTTP de l'API, communes au serveur Netlify et au serveur local.
import * as core from './core.mjs';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

// store : { get(id), set(id, family), getCode(code), setCode(code, familyId) }   push : async (family, notifications) => void
export function makeHandler({ store, push, vapidPublicKey, premiumCodes = [], paymentLink = '' }) {
  async function withFamily(fid, fn) {
    const f = await store.get(fid);
    if (!f) throw Object.assign(new Error('Famille introuvable'), { status: 404 });
    const notes = (await fn(f)) || [];
    await store.set(fid, f);
    if (Array.isArray(notes) && notes.length) await push(f, notes);
    return core.publicFamily(f);
  }

  return async function handle(req) {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    try {
      if (parts[0] === 'vapid' && req.method === 'GET') return json({ key: vapidPublicKey || null });
      if (parts[0] === 'config' && req.method === 'GET') return json({ paymentLink: paymentLink || null });

      if (parts[0] === 'family' && parts.length === 1 && req.method === 'POST') {
        const { family, member } = core.createFamily(body.name);
        await store.set(family.id, family);
        return json({ family: core.publicFamily(family), me: member.id });
      }

      if (parts[0] !== 'family' || !parts[1]) return json({ error: 'Introuvable' }, 404);
      const fid = parts[1];
      const action = parts[2] || '';

      if (!action && req.method === 'GET') {
        const f = await store.get(fid);
        if (!f) return json({ error: 'Famille introuvable' }, 404);
        return json({ family: core.publicFamily(f) });
      }
      if (req.method !== 'POST') return json({ error: 'Méthode non permise' }, 405);

      // Code Premium : valable pour une seule famille.
      if (action === 'premium') {
        const code = core.normalizeCode(body.code);
        const owner = code && (await store.getCode(code));
        if (owner && owner !== fid) return json({ error: 'Ce code a déjà été utilisé' }, 400);
        const family = await withFamily(fid, (f) => { core.unlock(f, code, premiumCodes); return []; });
        await store.setCode(code, fid);
        return json({ family });
      }

      let extra = {};
      const family = await withFamily(fid, (f) => {
        switch (action) {
          case 'members': {
            const m = core.addMember(f, body.name, body.role);
            extra.member = m.id;
            return [];
          }
          case 'remove':
            core.removeMember(f, body.memberId);
            return [];
          case 'settings':
            core.updateSettings(f, body);
            return [];
          case 'subscribe':
            core.addSubscription(f, body.memberId, body.subscription);
            return [];
          case 'call':
            return core.startCall(f, body);
          case 'answer':
            return core.answer(f, body);
          case 'nudge':
            return core.nudge(f, body.memberId);
          case 'end':
            core.endCall(f);
            return [];
          default:
            throw Object.assign(new Error('Action inconnue'), { status: 404 });
        }
      });
      return json({ family, ...extra });
    } catch (e) {
      if (!e.status) console.error(e);
      return json({ error: e.status ? e.message : 'Erreur serveur' }, e.status || 500);
    }
  };
}
