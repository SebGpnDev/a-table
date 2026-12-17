// Logique de l'app « À table » : familles, appels, réponses, relances.
// Le stockage et l'envoi des notifications sont fournis de l'extérieur
// (Netlify Blobs + web-push en ligne, mémoire locale pour les tests).

import { randomBytes } from 'node:crypto';

export const RELANCE_EVERY_MS = 2 * 60 * 1000; // relance toutes les 2 min
export const MAX_RELANCES = 3;
export const CALL_TTL_MS = 45 * 60 * 1000; // un appel s'éteint seul après 45 min
export const STEP_MIN = 5;
export const MAX_STEPS = 6; // 5 à 30 min

// Deux messages fixes, puis 2 à 4 messages que le parent écrit lui-même.
export const FIXED = ["C'est prêt !", 'Dans {m} min'];
export const DEFAULT_CUSTOM = ['Venez mettre la table', 'On mange dehors'];
export const MIN_CUSTOM = 2;
export const MAX_CUSTOM = 4;

// Version gratuite : 2 parents, 1 ado, « Dans 5 ou 10 min » côté parent,
// pas de relance automatique, pas de délai pour l'ado, messages par défaut.
// Premium débloque tout.
export const FREE = { parents: 2, ados: 1, parentMins: 10 };

export const TRIAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours d'essai, tout inclus
export const trialEndsAt = (f) => (f.createdAt || 0) + TRIAL_MS;
export const isPremium = (f, now = Date.now()) => !!f.premium || now < trialEndsAt(f);

export function customMessages(f) {
  if (!isPremium(f)) return DEFAULT_CUSTOM;
  return Array.isArray(f.settings.messages) ? f.settings.messages : DEFAULT_CUSTOM;
}

// Membres utilisables : en gratuit, les 2 premiers parents et le premier ado.
export function activeIds(f) {
  if (isPremium(f)) return new Set(f.members.map((m) => m.id));
  const ids = new Set();
  let p = 0, a = 0;
  for (const m of f.members) {
    if (m.role === 'parent' ? p++ < FREE.parents : a++ < FREE.ados) ids.add(m.id);
  }
  return ids;
}

function needPremium(what) {
  return httpError(402, `${what} : option Premium`);
}

// Codes Premium rangés dans la variable d'environnement PREMIUM_CODES (séparés par des virgules).
// Chaque code ne sert qu'à une famille : le serveur retient qui l'a utilisé.
export const normalizeCode = (code) => String(code ?? '').trim().toUpperCase();

export function unlock(f, code, validCodes) {
  const c = normalizeCode(code);
  if (!c || !validCodes.map(normalizeCode).filter(Boolean).includes(c)) {
    throw httpError(400, 'Code invalide');
  }
  f.premium = true;
}

export function newId(bytes = 9) {
  return randomBytes(bytes).toString('base64url');
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function cleanName(name) {
  const n = String(name ?? '').trim().slice(0, 24);
  if (!n) throw httpError(400, 'Prénom manquant');
  return n;
}

// Ce que l'on renvoie au téléphone : jamais les abonnements aux notifications.
export function publicFamily(f) {
  const active = activeIds(f);
  return {
    id: f.id,
    members: f.members.map(({ id, name, role }) => ({ id, name, role, notif: !!f.subs?.[id]?.length, locked: !active.has(id) })),
    premium: isPremium(f),
    paid: !!f.premium,
    trialEndsAt: trialEndsAt(f),
    free: FREE,
    settings: isPremium(f)
      ? f.settings
      : { ...f.settings, maxSteps: 0, relance: false, messages: DEFAULT_CUSTOM },
    call: f.call,
  };
}

export function createFamily(parentName) {
  const parent = { id: newId(6), name: cleanName(parentName), role: 'parent' };
  return {
    family: {
      id: newId(12),
      createdAt: Date.now(),
      members: [parent],
      settings: { maxSteps: 3, relance: true, messages: [...DEFAULT_CUSTOM] },
      subs: {},
      call: null,
    },
    member: parent,
  };
}

export function addMember(f, name, role) {
  if (f.members.length >= 12) throw httpError(400, 'Famille complète');
  const m = { id: newId(6), name: cleanName(name), role: role === 'parent' ? 'parent' : 'ado' };
  if (!isPremium(f)) {
    const n = f.members.filter((x) => x.role === m.role).length;
    if (m.role === 'parent' && n >= FREE.parents) throw needPremium('Plus de 2 parents');
    if (m.role === 'ado' && n >= FREE.ados) throw needPremium('Plus d’un ado');
  }
  f.members.push(m);
  return m;
}

export function removeMember(f, memberId) {
  const m = f.members.find((x) => x.id === memberId);
  if (!m) throw httpError(404, 'Membre inconnu');
  if (m.role === 'parent' && f.members.filter((x) => x.role === 'parent').length === 1) {
    throw httpError(400, 'Il faut garder au moins un parent');
  }
  f.members = f.members.filter((x) => x.id !== memberId);
  delete f.subs[memberId];
}

export function updateSettings(f, { maxSteps, relance, messages }) {
  if (!isPremium(f)) {
    if (maxSteps !== undefined && Number(maxSteps) !== 0) throw needPremium('Délai de l’ado');
    if (relance) throw needPremium('Relance automatique');
    if (messages !== undefined) throw needPremium('Messages personnalisés');
  }
  if (maxSteps !== undefined) {
    const n = Number(maxSteps);
    if (!Number.isInteger(n) || n < 0 || n > MAX_STEPS) throw httpError(400, 'Réglage invalide');
    f.settings.maxSteps = n;
  }
  if (relance !== undefined) f.settings.relance = !!relance;
  if (messages !== undefined) {
    if (!Array.isArray(messages) || messages.length < MIN_CUSTOM || messages.length > MAX_CUSTOM) {
      throw httpError(400, 'Il faut de 2 à 4 messages');
    }
    const clean = messages.map((m) => String(m ?? '').trim().slice(0, 40));
    if (clean.some((m) => !m)) throw httpError(400, 'Un message est vide');
    f.settings.messages = clean;
  }
}

export function messageText(index, mins, custom = DEFAULT_CUSTOM) {
  const tpl = [...FIXED, ...custom][index];
  if (tpl === undefined) return null;
  return index === 1 ? tpl.replace('{m}', String(mins)) : tpl;
}

function member(f, id) {
  const m = f.members.find((x) => x.id === id);
  if (!m) throw httpError(404, 'Membre inconnu');
  return m;
}

// Le parent appelle. Renvoie la liste des notifications à envoyer.
export function startCall(f, { from, to, message, msgMins }, now = Date.now()) {
  const caller = member(f, from);
  if (caller.role !== 'parent') throw httpError(403, 'Seul un parent peut appeler');
  const active = activeIds(f);
  if (!active.has(caller.id)) throw needPremium('Ce parent');
  const targets = [...new Set(to)].map((id) => member(f, id)).filter((m) => m.id !== caller.id && active.has(m.id));
  if (!targets.length) throw httpError(400, 'Choisis au moins une personne');
  let text = null;
  if (message !== null && message !== undefined && message !== -1) {
    const top = isPremium(f) ? 30 : FREE.parentMins;
    const mins = Math.min(top, Math.max(5, Math.round(Number(msgMins || 5) / 5) * 5));
    text = messageText(Number(message), mins, customMessages(f));
  }
  f.call = {
    id: newId(6),
    active: true,
    from: caller.id,
    fromName: caller.name,
    at: now,
    message: text,
    relance: isPremium(f) && !!f.settings.relance,
    targets: Object.fromEntries(
      targets.map((m) => [m.id, { answer: null, answeredAt: null, dueAt: null, notifiedAt: now, relances: 0 }]),
    ),
  };
  return targets.map((m) => ({
    to: m.id,
    title: `${caller.name} : À table !`,
    body: text ? `« ${text} »` : 'Le repas est prêt.',
    tag: 'appel',
  }));
}

export function answer(f, { memberId, kind, mins }, now = Date.now()) {
  const c = f.call;
  if (!c || !c.active) throw httpError(409, "Pas d'appel en cours");
  const t = c.targets[memberId];
  if (!t) throw httpError(403, "Tu n'es pas appelé");
  const who = member(f, memberId);
  if (kind === 'arrive') {
    t.answer = "J'arrive";
    t.dueAt = null;
  } else if (kind === 'there') {
    t.answer = 'Déjà là';
    t.dueAt = null;
  } else if (kind === 'later') {
    const max = isPremium(f) ? f.settings.maxSteps * STEP_MIN : 0;
    const m = Number(mins);
    if (max === 0) throw httpError(400, "Pas de délai autorisé");
    if (!Number.isInteger(m) || m < STEP_MIN || m > max || m % STEP_MIN) throw httpError(400, 'Délai non autorisé');
    t.answer = `Dans ${m} min`;
    t.dueAt = now + m * 60 * 1000;
  } else {
    throw httpError(400, 'Réponse inconnue');
  }
  t.answeredAt = now;
  t.relances = 0;
  maybeClose(f);
  return [{ to: c.from, title: `${who.name} : ${t.answer}`, body: answerBody(f), tag: 'reponse' }];
}

function answerBody(f) {
  const ts = Object.values(f.call.targets);
  const ok = ts.filter((t) => t.answer).length;
  return `${ok} réponse${ok > 1 ? 's' : ''} sur ${ts.length}`;
}

function maybeClose(f) {
  const ts = Object.values(f.call.targets);
  if (ts.every((t) => t.answer === 'Déjà là')) f.call.active = false;
}

export function endCall(f) {
  if (f.call) f.call.active = false;
}

const NUDGE_TITLES = ['On t\'attend', 'On t\'attend', 'Dernier appel'];

function nudgeFor(f, id, t, now, manual) {
  const m = f.members.find((x) => x.id === id);
  t.relances += 1;
  t.notifiedAt = now;
  const n = t.relances;
  const late = t.dueAt && now >= t.dueAt;
  return {
    to: id,
    title: `${NUDGE_TITLES[Math.min(n, 3) - 1]}, ${m?.name ?? ''} !`,
    body: late
      ? `Relance n°${n + 1} · Ton délai est passé, c'est l'heure.`
      : `Relance n°${n + 1} · ${manual ? `${f.call.fromName} te relance.` : 'Ça refroidit.'}`,
    tag: 'appel',
  };
}

// Relance à la main (bouton « Relancer X maintenant »).
export function nudge(f, memberId, now = Date.now()) {
  const c = f.call;
  if (!c || !c.active) throw httpError(409, "Pas d'appel en cours");
  const t = c.targets[memberId];
  if (!t) throw httpError(404, 'Membre non appelé');
  if (t.answer === 'Déjà là') return [];
  return [nudgeFor(f, memberId, t, now, true)];
}

// Appelé chaque minute : relances automatiques et fin des vieux appels.
export function tick(f, now = Date.now()) {
  const c = f.call;
  if (!c || !c.active) return [];
  if (now - c.at > CALL_TTL_MS) {
    c.active = false;
    return [];
  }
  const out = [];
  for (const [id, t] of Object.entries(c.targets)) {
    if (t.answer === 'Déjà là' || t.answer === "J'arrive") continue;
    if (t.dueAt) {
      // « Dans X min » : un rappel quand le délai est écoulé.
      if (now >= t.dueAt && t.notifiedAt < t.dueAt) out.push(nudgeFor(f, id, t, now, false));
      continue;
    }
    if (!c.relance || t.relances >= MAX_RELANCES) continue;
    if (now - t.notifiedAt >= RELANCE_EVERY_MS) out.push(nudgeFor(f, id, t, now, false));
  }
  return out;
}

export function addSubscription(f, memberId, sub) {
  member(f, memberId);
  if (!sub || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('https://')) {
    throw httpError(400, 'Abonnement invalide');
  }
  const list = (f.subs[memberId] ||= []).filter((s) => s.endpoint !== sub.endpoint);
  list.push({ endpoint: sub.endpoint, keys: sub.keys });
  f.subs[memberId] = list.slice(-3); // 3 appareils max par personne
}
