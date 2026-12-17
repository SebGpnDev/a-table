// « À table » : un parent appelle, chaque ado répond.
const $app = document.getElementById('app');
const STEPS = [5, 10, 15, 20, 25, 30];
const FIXED = ["C'est prêt !", 'Dans {m} min'];
const DEFAULT_CUSTOM = ['Venez mettre la table', 'On mange dehors'];
const MAX_CUSTOM = 4;
const RELANCE_MS = 2 * 60 * 1000;

const qs = new URLSearchParams(location.search);
const saved = JSON.parse(localStorage.getItem('a-table') || '{}');
const S = {
  fid: qs.get('f') || saved.fid || null,
  me: qs.get('m') || (qs.get('f') && qs.get('f') !== saved.fid ? null : saved.me) || null,
  family: null,
  error: null,
  off: new Set(), // ados décochés (tout le monde est coché par défaut)
  msg: 0,
  msgMins: 5,
  adoMins: 5,
  editing: false, // l'ado change sa réponse
  addRole: 'ado',
  hold: null,
  busy: false,
  payLink: null, // page de paiement Stripe, si elle est configurée
};

// ---------- Outils ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hhmm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const initial = (n) => esc([...String(n || '?')][0].toUpperCase());
const route = () => location.hash.replace('#', '') || 'main';
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const meMember = () => S.family?.members.find((m) => m.id === S.me);
// Tous les membres sauf moi : ados et adultes peuvent être appelés.
const kids = () => S.family.members.filter((m) => m.id !== S.me);
const isCalled = () => { const t = S.family?.call?.active && S.family.call.targets[S.me]; return !!t && (!t.answer || S.editing); };
const maxMins = () => (S.family?.settings.maxSteps ?? 3) * 5;
const prem = () => !!S.family?.premium;
const PTAG = '<span class="ptag">Premium</span>';
const parentMax = () => (prem() ? 30 : 10);
const customs = () => (Array.isArray(S.family?.settings.messages) ? S.family.settings.messages : DEFAULT_CUSTOM);
const msgText = (i, mins) => ([...FIXED, ...customs()][i] ?? '').replace('{m}', mins);

function persist() {
  localStorage.setItem('a-table', JSON.stringify({ fid: S.fid, me: S.me }));
  const want = S.fid ? `/?f=${S.fid}${S.me ? `&m=${S.me}` : ''}` : '/';
  if (location.pathname + location.search !== want) history.replaceState(null, '', want + location.hash);
}

let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

async function api(path, body) {
  const res = await fetch(`/api/${path}`, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : { cache: 'no-store' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Connexion impossible'), { status: res.status });
  return data;
}

async function act(path, body) {
  if (S.busy) return null;
  S.busy = true;
  try {
    const data = await api(`family/${S.fid}/${path}`, body);
    S.family = data.family;
    return data;
  } catch (e) {
    toast(e.message);
    return null;
  } finally {
    S.busy = false;
    render();
  }
}

async function refresh() {
  if (!S.fid) return;
  try {
    S.family = (await api(`family/${S.fid}`)).family;
    S.error = null;
  } catch (e) {
    if (e.status === 404) {
      S.fid = null; S.me = null; S.family = null; persist();
    } else S.error = e.message;
  }
  render();
}

// ---------- Icônes ----------
const ico = {
  gear: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  bell: (s = 40, c = '#fff') => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  check: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
  table: '<svg aria-hidden="true" width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11h18"/><path d="M5 11a7 7 0 0 1 14 0"/><path d="M12 4V3"/><path d="M4 15h16"/><path d="M6 15v4"/><path d="M18 15v4"/></svg>',
  minus: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  plus: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
  up: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  x: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// ---------- Aide : installation et notifications ----------
function setupTips() {
  const m = meMember();
  if (!m) return '';
  if (isIOS && !standalone()) {
    return `<div class="tip"><div class="t">Installe l'app sur ton iPhone</div>
      <p>Touche le bouton Partager de Safari, puis « Sur l'écran d'accueil ». Ouvre ensuite « À table » depuis l'écran d'accueil pour recevoir les appels.</p></div>`;
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return `<div class="tip"><div class="t">Notifications indisponibles</div><p>Ce navigateur ne peut pas recevoir les appels. Utilise Safari sur iPhone (iOS 16.4 ou plus récent).</p></div>`;
  }
  if (Notification.permission === 'denied') {
    return `<div class="tip"><div class="t">Notifications bloquées</div><p>Va dans Réglages de l'iPhone, puis Notifications, puis « À table », et autorise-les.</p></div>`;
  }
  if (Notification.permission !== 'granted' || !m.notif) {
    const why = m.role === 'parent' ? 'pour savoir qui arrive' : 'pour recevoir les appels à table';
    return `<div class="tip"><div class="t">Active les notifications</div><p>Indispensable ${why}.</p>
      <button class="btn primary" data-act="notif">Activer les notifications</button></div>`;
  }
  return '';
}

async function enableNotifications() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return toast('Notifications refusées');
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('vapid');
    if (!key) return toast("Le serveur n'a pas encore ses clés de notification");
    const sub = (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
    await act('subscribe', { memberId: S.me, subscription: sub.toJSON() });
    toast('Notifications activées');
  } catch (e) {
    toast("Impossible d'activer les notifications");
  }
}

function b64ToBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

// ---------- Écrans ----------
function welcome() {
  return `<section class="screen">
    <div class="top"><div class="brand">À table</div></div>
    <div class="calm" style="justify-content:flex-start;padding-top:40px">
      <div class="plate">${ico.bell(56, 'var(--accent)')}</div>
      <h1>Bienvenue</h1>
      <p class="hint" style="font-size:15px;max-width:300px">Un parent crée la famille, puis envoie un lien à chacun pour le rejoindre.</p>
    </div>
    <form class="stack" data-form="create">
      <label class="label" for="pname">Ton prénom</label>
      <input class="field" id="pname" name="name" placeholder="Par exemple : Papa" autocomplete="given-name" maxlength="24" required>
      <button class="btn primary" type="submit">Créer ma famille</button>
    </form>
    <p class="hint center">Tu es un ado ? Ouvre plutôt le lien envoyé par tes parents.</p>
  </section>`;
}

function join() {
  const f = S.family;
  const list = f.members.map((m) => `<button class="who" style="border:none;text-align:left" data-act="iam" data-id="${m.id}">
      <div class="avatar">${initial(m.name)}</div>
      <div class="info"><div class="n">${esc(m.name)}</div><div class="hint">${m.role === 'parent' ? 'Parent' : 'Ado'}</div></div>
    </button>`).join('');
  return `<section class="screen">
    <div class="top"><div class="brand">À table</div></div>
    <h1>Qui es-tu ?</h1>
    <p class="hint" style="font-size:15px;margin:0">Choisis ton prénom pour rejoindre la famille.</p>
    <div class="stack">${list}</div>
    <p class="hint center">Pas dans la liste ? Demande à un parent de t'ajouter dans les réglages.</p>
  </section>`;
}

function pickerHTML(limit, parent = false) {
  return `<div class="picker" data-picker hidden>
    <div class="steps">${STEPS.map((v) => `<div class="step${v > limit ? ' off' : ''}" data-step="${v}">${v}</div>`).join('')}</div>
    <div class="note">${limit >= 30 ? "Lâche quand c'est bon" : parent ? 'Au-delà de 10 min : option Premium' : `Maximum fixé à ${limit} min`}</div>
  </div>`;
}

function parentMain() {
  const f = S.family;
  const ks = kids();
  if (S.msg >= customs().length + 2) S.msg = 0;
  const n = ks.filter((k) => !S.off.has(k.id) && !k.locked).length;
  const live = f.call?.active;
  const kidsHTML = ks.length
    ? `<div class="kids">${ks.map((k) => {
        if (k.locked) return `<button class="kid locked" data-act="locked" aria-pressed="false">
          <div class="avatar">${initial(k.name)}</div><div class="name">${esc(k.name)}</div>${PTAG}</button>`;
        const on = !S.off.has(k.id);
        return `<button class="kid" data-act="toggle" data-id="${k.id}" aria-pressed="${on}">
          <div class="avatar">${initial(k.name)}</div><div class="name">${esc(k.name)}</div>
          <div class="sub">${k.role === 'parent' ? 'Adulte' : 'Ado'}</div></button>`;
      }).join('')}</div>`
    : `<div class="tip"><div class="t">Personne d'autre pour l'instant</div><p>Ajoute la famille dans les réglages, puis envoie le lien à chacun.</p>
       <button class="btn" data-go="reglages">Ouvrir les réglages</button></div>`;
  return `<section class="screen">
    <div class="top"><div class="brand">À table</div>
      <button class="round" data-go="reglages" aria-label="Réglages">${ico.gear}</button></div>
    ${setupTips()}
    ${live ? `<button class="row" style="border:2px solid var(--accent);text-align:left" data-go="attente">
        <div><div class="t">Appel en cours</div><div class="hint">Envoyé à ${hhmm(f.call.at)} · voir qui arrive</div></div>${ico.bell(24, 'var(--accent)')}</button>` : ''}
    <h1>Le repas est prêt ?</h1>
    <div class="stack">
      <div class="label">Qui appeler ?</div>
      ${ks.length ? `<div class="hint" style="margin-top:-4px">Touche quelqu'un pour le retirer de l'appel</div>` : ''}
      ${kidsHTML}
    </div>
    <div class="call-zone">
      <button class="big" data-act="call" ${n ? '' : 'disabled'}>${ico.bell()}<span>À table !</span></button>
      <div class="hint" style="margin-top:8px">${n === 0 ? 'Choisis au moins une personne' : n === 1 ? '1 personne sera prévenue' : `${n} personnes seront prévenues`}</div>
    </div>
    <div class="stack rel">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
        <div class="label">Petit mot</div><div class="hint" style="font-size:12px">Appui long sur « Dans … min » : ${prem() ? '5 à 30' : '5 ou 10'} min</div></div>
      <div class="msgs">
        <div class="msg-row2">
          <button class="chip" data-act="msg" data-i="0" aria-pressed="${S.msg === 0}">${esc(msgText(0))}</button>
          <button class="chip noselect" data-act="msg" data-i="1" data-hold="parent" aria-pressed="${S.msg === 1}">${esc(msgText(1, S.msgMins))}</button>
        </div>
        ${customs().map((m, j) => `<button class="chip" data-act="msg" data-i="${j + 2}" aria-pressed="${S.msg === j + 2}">${esc(m)}</button>`).join('')}
      </div>
      ${pickerHTML(parentMax(), true)}
    </div>
    <div class="row">
      <div><div class="t">Relance automatique ${prem() ? '' : PTAG}</div><div class="hint">Toutes les 2 min tant qu'ils ne répondent pas</div></div>
      <button class="switch" role="switch" aria-checked="${f.settings.relance}" aria-label="Relance automatique" data-act="${prem() ? 'relance' : 'locked'}" ${prem() ? '' : 'aria-disabled="true"'}><span></span></button>
    </div>
  </section>`;
}

function statusOf(t) {
  if (!t.answer) return 'no';
  if (t.answer.startsWith('Dans')) return 'wait';
  return 'ok';
}

function waiting() {
  const f = S.family;
  const c = f.call;
  if (!c) { location.hash = ''; return parentMain(); }
  const now = Date.now();
  const entries = Object.entries(c.targets).map(([id, t]) => ({ id, t, m: f.members.find((x) => x.id === id) || { name: '?' } }));
  const answered = entries.filter((e) => e.t.answer).length;
  const silent = entries.filter((e) => !e.t.answer || (e.t.dueAt && now > e.t.dueAt));
  const names = entries.map((e) => esc(e.m.name));
  const namesTxt = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0];
  const rows = entries.map(({ id, t, m }) => {
    const st = statusOf(t);
    if (st === 'ok') return `<div class="who"><div class="avatar av-ok">${initial(m.name)}</div>
      <div class="info"><div class="n">${esc(m.name)}</div><div class="hint">a répondu à ${hhmm(t.answeredAt)}</div></div>
      <div class="badge ok">${ico.check} ${esc(t.answer)}</div></div>`;
    if (st === 'wait') return `<div class="who"><div class="avatar av-wait">${initial(m.name)}</div>
      <div class="info"><div class="n">${esc(m.name)}</div><div class="hint">${now < t.dueAt ? `arrive vers ${hhmm(t.dueAt)}` : 'délai dépassé'}</div></div>
      <div class="badge wait">${esc(t.answer)}</div></div>`;
    let timer = '';
    if (c.active && c.relance && t.relances < 3) {
      const left = Math.max(0, t.notifiedAt + RELANCE_MS - now);
      const pct = Math.round(100 * (1 - left / RELANCE_MS));
      const mm = Math.floor(left / 60000), ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
      timer = `<div class="stack" style="gap:6px"><div class="timer"><span>Relance n°${t.relances + 2} dans</span><b>${mm}:${ss}</b></div>
        <div class="bar"><i style="width:${pct}%"></i></div></div>`;
    } else if (c.active && t.relances >= 3) timer = '<div class="hint">3 relances envoyées</div>';
    return `<div class="who alert"><div class="line"><div class="avatar av-no">${initial(m.name)}</div>
      <div class="info"><div class="n">${esc(m.name)}</div><div class="hint">appelé à ${hhmm(c.at)} · pas de réponse</div></div>
      <div class="badge no">Silence…</div></div>${timer}</div>`;
  }).join('');
  const notCalled = f.members.filter((k) => k.id !== c.from && !c.targets[k.id]).map((k) => `<div class="who" style="background:var(--soft)">
      <div class="avatar">${initial(k.name)}</div><div class="info"><div class="n" style="color:var(--muted)">${esc(k.name)}</div><div class="hint">Pas appelé</div></div></div>`).join('');
  const nudgeLabel = silent.length === 1 ? `Relancer ${esc(silent[0].m.name)} maintenant` : 'Relancer ceux qui ne sont pas là';
  return `<section class="screen" style="gap:20px">
    <div class="top"><button class="round" data-go="main" aria-label="Retour">${ico.back}</button>
      <div class="hint" style="font-weight:600">${c.active ? `Appel envoyé à ${hhmm(c.at)}` : 'Appel terminé'}</div></div>
    <div class="stack" style="gap:8px">
      <h1>${answered} sur ${entries.length} ${answered > 1 ? 'arrivent' : 'arrive'}</h1>
      <div class="hint" style="font-size:15px;line-height:1.4">${c.message ? `« ${esc(c.message)} » a été envoyé à ${namesTxt}.` : `Appel envoyé à ${namesTxt}.`}</div>
    </div>
    <div class="stack">${rows}${notCalled}</div>
    <div class="grow"></div>
    <div class="stack">
      ${c.active && silent.length ? `<button class="btn primary" data-act="nudge">${ico.bell(20)} ${nudgeLabel}</button>` : ''}
      ${c.active ? `<button class="btn" data-act="end">Tout le monde est là</button>` : `<button class="btn primary" data-go="main">Nouvel appel</button>`}
    </div>
  </section>`;
}

function settings() {
  const f = S.family;
  const n = f.settings.maxSteps;
  const max = n * 5;
  const explain = n === 0 ? "Le bouton « Dans … min » disparaît : l'ado peut seulement répondre « J'arrive » ou « Déjà là »."
    : n === 1 ? "L'ado peut répondre « Dans 5 min », pas plus." : `L'ado peut choisir de 5 à ${max} min. Au-delà, c'est bloqué.`;
  const members = f.members.map((m) => `<div class="member">
      <div class="avatar">${initial(m.name)}</div>
      <div class="info"><div class="n">${esc(m.name)}${m.id === S.me ? ' (toi)' : ''}</div>
      <div class="hint">${m.role === 'parent' ? 'Parent' : 'Ado'} · ${m.locked ? 'verrouillé, option Premium' : m.notif ? 'notifications actives' : 'notifications pas activées'}</div></div>
      ${m.id === S.me ? '' : `<button class="icon-btn" data-act="remove" data-id="${m.id}" aria-label="Retirer ${esc(m.name)}">${ico.x}</button>`}
    </div>`).join('');
  return `<section class="screen" style="gap:20px">
    <div class="top"><button class="round" data-go="main" aria-label="Retour">${ico.back}</button></div>
    <h1>Réglages</h1>
    ${premiumCard()}
    <div class="stack">
      <div class="label">Réponse « Dans … min » de l'ado ${prem() ? '' : PTAG}</div>
      <div class="card stack" style="gap:18px;padding:18px 16px">
        <div class="stack" style="gap:4px"><div style="font-size:16px;font-weight:600">Délai maximum autorisé</div>
          <div class="hint" style="font-size:14px;line-height:1.4">En appui long, l'ado avance de 5 min en 5 min, sans dépasser ce que tu fixes ici.</div></div>
        ${prem() ? '' : '<div class="explain">Option Premium. En version gratuite, l’ado répond seulement « J’arrive » ou « Déjà là ».</div>'}
        <div class="stepper${prem() ? '' : ' off'}">
          <button data-act="steps" data-d="-1" aria-label="Un pas de moins" ${n === 0 ? 'disabled' : ''}>${ico.minus}</button>
          <div class="val" role="status"><div class="big-num">${n === 0 ? 'Aucun' : `${max} min`}</div>
            <div class="hint">${n === 0 ? 'pas de délai possible' : n === 1 ? '1 pas de 5 min' : `${n} pas de 5 min`}</div></div>
          <button class="plus" data-act="steps" data-d="1" aria-label="Un pas de plus" ${n === 6 ? 'disabled' : ''}>${ico.plus}</button>
        </div>
        <div class="steps segs">${STEPS.map((v, i) => `<div class="step${i < n ? '' : ' off'}">${v}</div>`).join('')}</div>
        ${prem() ? `<div class="explain">${explain}</div>` : ''}
      </div>
    </div>
    <div class="stack">
      <div class="label">Petits mots</div>
      <div class="card stack">
        <div class="hint" style="font-size:14px;line-height:1.45">${prem() ? `Les deux premiers sont fixes. Tu peux modifier les autres, changer leur ordre et en avoir jusqu'à ${MAX_CUSTOM}.` : `Modifier, réordonner et ajouter des messages : option Premium ${PTAG}`}</div>
        <div class="msg-edit fixed"><span>${esc(FIXED[0])}</span><em>fixe</em></div>
        <div class="msg-edit fixed"><span>Dans … min</span><em>fixe · appui long</em></div>
        ${prem() ? msgEditor() : customs().map((m) => `<div class="msg-edit fixed"><span>${esc(m)}</span><em>par défaut</em></div>`).join('')}
        ${prem() && customs().length < MAX_CUSTOM ? '<button class="btn" data-act="msg-add">Ajouter un message</button>' : ''}
      </div>
    </div>
    <div class="stack">
      <div class="label">La famille</div>
      ${prem() ? '' : `<div class="hint">Version gratuite : 2 parents et 1 ado. Au-delà : option Premium ${PTAG}</div>`}
      <div class="card" style="padding:8px 16px">${members}</div>
      <form class="card stack" data-form="add">
        <input class="field" name="name" placeholder="Prénom à ajouter" maxlength="24" required>
        <div class="seg"><button type="button" data-act="role" data-r="ado" aria-pressed="${S.addRole === 'ado'}">Ado</button>
          <button type="button" data-act="role" data-r="parent" aria-pressed="${S.addRole === 'parent'}">Parent</button></div>
        <button class="btn" type="submit">Ajouter</button>
      </form>
    </div>
    <div class="stack">
      <div class="label">Inviter</div>
      <div class="card stack">
        <div class="hint" style="font-size:14px;line-height:1.45">Envoie ce lien à chacun. Il l'ouvre dans Safari sur son iPhone, choisit son prénom, puis installe l'app.</div>
        <button class="btn primary" data-act="share">Partager le lien</button>
      </div>
    </div>
  </section>`;
}

function payButton(label) {
  if (!S.payLink) return '';
  const url = `${S.payLink}${S.payLink.includes('?') ? '&' : '?'}client_reference_id=${encodeURIComponent(S.fid)}`;
  return `<a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">${label}</a>
    <div class="hint center">Paiement sécurisé par Stripe. Premium s’active tout seul juste après.</div>`;
}

function premiumCard() {
  const f = S.family;
  if (f.paid) return `<div class="row"><div><div class="t">Premium actif</div><div class="hint">Toutes les options sont débloquées.</div></div>${ico.check}</div>`;
  if (prem()) {
    const end = new Date(f.trialEndsAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    return `<div class="card stack premium"><div style="font-size:17px;font-weight:700">Essai gratuit en cours</div>
      <div class="hint" style="font-size:14px;line-height:1.45">Tout est inclus jusqu’au ${end}. Ensuite, les options marquées ${PTAG} demandent Premium.</div>
      ${payButton('Passer à Premium')}
      <details class="code-box"><summary>J’ai un code</summary>
        <input class="field" name="code" placeholder="Code Premium" autocapitalize="characters" autocomplete="off">
        <button class="btn" data-act="unlock">Débloquer</button></details></div>`;
  }
  return `<div class="card stack premium">
    <div style="font-size:17px;font-weight:700">Passer à Premium</div>
    <ul>
      <li>Plus de 2 parents et plus d’un ado</li>
      <li>« Dans … min » jusqu’à 30 min</li>
      <li>Relance automatique</li>
      <li>Réponse « Dans … min » pour l’ado</li>
      <li>Messages 3 à 6 personnalisés</li>
    </ul>
    ${payButton('Passer à Premium')}
    <details class="code-box"><summary>J’ai un code</summary>
      <input class="field" name="code" placeholder="Code Premium" autocapitalize="characters" autocomplete="off">
      <button class="btn" data-act="unlock">Débloquer</button></details>
  </div>`;
}

function msgEditor() {
  const list = customs();
  return list.map((m, j) => `<div class="msg-edit">
      <input class="field" data-msg="${j}" value="${esc(m)}" maxlength="40" aria-label="Message ${j + 3}">
      <button class="icon-btn" data-act="msg-move" data-j="${j}" data-d="-1" aria-label="Monter" ${j === 0 ? 'disabled' : ''}>${ico.up}</button>
      <button class="icon-btn" data-act="msg-move" data-j="${j}" data-d="1" aria-label="Descendre" ${j === list.length - 1 ? 'disabled' : ''}>${ico.down}</button>
      ${list.length > 2 ? `<button class="icon-btn" data-act="msg-del" data-j="${j}" aria-label="Supprimer">${ico.x}</button>` : ''}
    </div>`).join('');
}

function saveMessages(list) {
  S.family.settings.messages = list;
  render();
  act('settings', { messages: list });
}

function adoScreen() {
  const f = S.family;
  const c = f.call;
  const mine = c?.active ? c.targets[S.me] : null;
  document.body.classList.toggle('red', !!mine);
  if (!mine) {
    return `<section class="screen">
      <div class="top"><div class="brand">À table</div></div>
      ${setupTips()}
      <div class="calm"><div class="plate">${ico.bell(56, 'var(--accent)')}</div>
        <h1>Salut ${esc(meMember().name)}</h1>
        <p class="hint" style="font-size:15px;max-width:290px">Pas d'appel pour l'instant. Tu seras prévenu quand le repas sera prêt.</p></div>
    </section>`;
  }
  const max = maxMins();
  const mins = Math.min(S.adoMins, Math.max(5, max));
  const head = `<div class="alert-top"><div class="avatar">${initial(c.fromName)}</div>
      <div><div style="font-size:15px;font-weight:600">${esc(c.fromName)} t'appelle</div><div class="sub">à ${hhmm(c.at)}${mine.relances ? ` · relance n°${mine.relances + 1}` : ''}</div></div></div>
    <div class="alert-mid"><div class="halo">${ico.table}</div><h1 class="huge">À table !</h1>
      ${c.message ? `<div class="quote">« ${esc(c.message)} »</div>` : ''}</div>`;
  if (mine.answer && !S.editing) {
    const hint = mine.answer === "J'arrive" ? `${esc(c.fromName)} est prévenu. Pas de relance.`
      : mine.answer === 'Déjà là' ? 'Parfait, bon appétit !' : 'Relance automatique à la fin du délai si tu n’es pas là.';
    return `<section class="screen red" style="gap:24px">${head}
      <div class="sent"><div class="t">Réponse envoyée : « ${esc(mine.answer)} »</div><div class="hint">${hint}</div>
        <button class="btn link" data-act="edit">Changer ma réponse</button></div></section>`;
  }
  const holdHint = !prem() ? 'Répondre « Dans … min » : option Premium'
    : max === 0 ? `${esc(c.fromName)} n’autorise pas de délai ce soir`
    : max === 5 ? `${esc(c.fromName)} autorise 5 min maximum` : `Appui long sur « Dans … min » : jusqu’à ${max} min`;
  return `<section class="screen red" style="gap:24px">${head}
    <div class="stack rel">
      ${pickerHTML(max)}
      <button class="ans-main" data-act="ans" data-k="arrive">J'arrive</button>
      <div class="ans-2">
        <button class="ans-ghost noselect${max === 0 ? ' barred' : ''}" data-act="ans" data-k="later" ${max > 5 ? 'data-hold="ado"' : ''} ${max === 0 ? 'disabled' : ''}>${max === 0 ? 'Dans … min' : `Dans ${mins} min`}</button>
        <button class="ans-ghost" data-act="ans" data-k="there">Déjà là</button>
      </div>
      <div class="hint">${holdHint}</div>
    </div></section>`;
}

// ---------- Rendu ----------
let lastHTML = '';
function render() {
  if (S.hold) return; // on ne redessine pas pendant un appui long
  if (document.activeElement?.matches?.('input') && S.family) return;
  let html;
  document.body.classList.remove('red');
  if (!S.fid) html = welcome();
  else if (!S.family) html = `<section class="screen"><div class="calm"><div class="hint">${S.error ? esc(S.error) : 'Chargement…'}</div></div></section>`;
  else if (!meMember()) html = join();
  else if (meMember().role === 'ado' || isCalled()) html = adoScreen();
  else if (route() === 'reglages') html = settings();
  else if (route() === 'attente') html = waiting();
  else html = parentMain();
  if (html !== lastHTML) {
    $app.innerHTML = html;
    lastHTML = html;
  }
}

// ---------- Actions ----------
function go(r) {
  location.hash = r === 'main' ? '' : r;
  window.scrollTo(0, 0);
}

$app.addEventListener('click', async (e) => {
  const go_ = e.target.closest('[data-go]');
  if (go_) return go(go_.dataset.go);
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (suppressClick) { suppressClick = false; return; }
  const f = S.family;
  switch (b.dataset.act) {
    case 'iam':
      S.me = b.dataset.id; persist(); render(); break;
    case 'locked':
      toast('Option Premium : à débloquer dans les Réglages'); break;
    case 'unlock': {
      const code = $app.querySelector('[name="code"]')?.value;
      const r = await act('premium', { code });
      if (r) toast('Premium activé, merci !');
      break;
    }
    case 'toggle': {
      const id = b.dataset.id;
      S.off.has(id) ? S.off.delete(id) : S.off.add(id);
      render(); break;
    }
    case 'msg': {
      const i = Number(b.dataset.i);
      S.msg = S.msg === i ? -1 : i; render(); break;
    }
    case 'relance':
      f.settings.relance = !f.settings.relance; render();
      act('settings', { relance: f.settings.relance }); break;
    case 'call': {
      const to = kids().filter((k) => !S.off.has(k.id) && !k.locked).map((k) => k.id);
      const r = await act('call', { from: S.me, to, message: S.msg, msgMins: S.msgMins });
      if (r) { go('attente'); render(); }
      break;
    }
    case 'nudge': {
      const now = Date.now();
      const ids = Object.entries(f.call.targets).filter(([, t]) => !t.answer || (t.dueAt && now > t.dueAt)).map(([id]) => id);
      for (const id of ids) await act('nudge', { memberId: id });
      toast(ids.length > 1 ? 'Relances envoyées' : 'Relance envoyée');
      break;
    }
    case 'end':
      await act('end', {}); go('main'); break;
    case 'steps': {
      const n = Math.max(0, Math.min(6, f.settings.maxSteps + Number(b.dataset.d)));
      f.settings.maxSteps = n; render();
      act('settings', { maxSteps: n }); break;
    }
    case 'role':
      S.addRole = b.dataset.r; render(); break;
    case 'remove': {
      const m = f.members.find((x) => x.id === b.dataset.id);
      if (m && confirm(`Retirer ${m.name} de la famille ?`)) act('remove', { memberId: m.id });
      break;
    }
    case 'share': {
      const url = `${location.origin}/?f=${S.fid}`;
      const text = 'Rejoins la famille sur « À table » : ouvre ce lien dans Safari.';
      if (navigator.share) navigator.share({ title: 'À table', text, url }).catch(() => {});
      else { await navigator.clipboard?.writeText(url); toast('Lien copié'); }
      break;
    }
    case 'msg-add':
      saveMessages([...customs(), 'Nouveau message']);
      setTimeout(() => { const el = $app.querySelector(`[data-msg="${customs().length - 1}"]`); el?.focus(); el?.select(); }, 50);
      break;
    case 'msg-del': {
      const list = customs().filter((_, j) => j !== Number(b.dataset.j));
      saveMessages(list); break;
    }
    case 'msg-move': {
      const list = [...customs()];
      const j = Number(b.dataset.j), k = j + Number(b.dataset.d);
      if (k < 0 || k >= list.length) break;
      [list[j], list[k]] = [list[k], list[j]];
      saveMessages(list); break;
    }
    case 'notif':
      enableNotifications(); break;
    case 'ans':
      sendAnswer(b.dataset.k, Math.min(S.adoMins, Math.max(5, maxMins()))); break;
    case 'edit':
      S.editing = true; render(); break;
  }
});

async function sendAnswer(kind, mins) {
  const r = await act('answer', { memberId: S.me, kind, mins });
  if (r) { S.editing = false; render(); }
}

$app.addEventListener('change', (e) => {
  const input = e.target.closest('[data-msg]');
  if (!input) return;
  const text = input.value.trim();
  if (!text) { toast('Un message ne peut pas être vide'); input.value = customs()[Number(input.dataset.msg)]; return; }
  const list = [...customs()];
  list[Number(input.dataset.msg)] = text;
  saveMessages(list);
});

$app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const name = new FormData(form).get('name');
  if (form.dataset.form === 'create') {
    try {
      const data = await api('family', { name });
      S.fid = data.family.id; S.me = data.me; S.family = data.family; persist();
    } catch (err) { toast(err.message); }
    render();
  } else if (form.dataset.form === 'add') {
    form.querySelector('input').blur();
    const r = await act('members', { name, role: S.addRole });
    if (r) toast(`${name} ajouté·e`);
  }
});

// ---------- Appui long « Dans … min » ----------
let suppressClick = false;
$app.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-hold]');
  if (!b || b.disabled) return;
  const isAdo = b.dataset.hold === 'ado';
  const limit = isAdo ? maxMins() : parentMax();
  const picker = b.closest('.rel').querySelector('[data-picker]');
  const h = { b, picker, held: false, mins: 5, limit, isAdo };
  S.hold = h;
  const paint = () => {
    b.textContent = `Dans ${h.mins} min`;
    picker.querySelectorAll('[data-step]').forEach((el) => {
      const v = Number(el.dataset.step);
      el.classList.toggle('cur', v === h.mins);
      el.classList.toggle('past', v < h.mins);
    });
  };
  h.t = setTimeout(() => {
    h.held = true;
    picker.hidden = false;
    b.classList.add('holding');
    navigator.vibrate?.(10);
    paint();
    h.iv = setInterval(() => {
      h.mins = h.mins >= h.limit ? 5 : h.mins + 5;
      navigator.vibrate?.(8);
      paint();
    }, 600);
  }, 400);
});
function endHold() {
  const h = S.hold;
  if (!h) return;
  clearTimeout(h.t); clearInterval(h.iv);
  S.hold = null;
  if (!h.held) return;
  suppressClick = true;
  setTimeout(() => (suppressClick = false), 400);
  h.picker.hidden = true;
  h.b.classList.remove('holding');
  if (h.isAdo) { S.adoMins = h.mins; sendAnswer('later', h.mins); }
  else { S.msgMins = h.mins; S.msg = 1; render(); }
}
['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, endHold));
$app.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

// ---------- Démarrage ----------
window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', () => refresh());
}
persist();
render();
refresh();
api('config').then((c) => { S.payLink = c.paymentLink; render(); }).catch(() => {});
// Mise à jour régulière : toutes les 3 s pendant un appel, sinon toutes les 15 s.
let ticks = 0;
setInterval(() => {
  ticks++;
  if (document.hidden || !S.fid) return;
  const live = S.family?.call?.active;
  if (live || ticks % 5 === 0) refresh();
}, 3000);
// Le compte à rebours de l'écran d'attente avance chaque seconde.
setInterval(() => { if (route() === 'attente' && S.family?.call?.active) render(); }, 1000);
