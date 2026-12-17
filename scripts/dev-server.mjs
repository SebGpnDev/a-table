// Serveur local pour essayer l'app sans Netlify : npm run dev puis http://localhost:8888
// Les familles sont gardées en mémoire, les notifications sont affichées dans la console.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { makeHandler } from '../netlify/functions/lib/router.mjs';
import { tick } from '../netlify/functions/lib/core.mjs';

const root = new URL('../public/', import.meta.url).pathname;
const families = new Map();
const codes = new Map();
const store = {
  get: async (id) => structuredClone(families.get(id) ?? null),
  set: async (id, f) => families.set(id, structuredClone(f)),
  getCode: async (c) => codes.get(c) ?? null,
  setCode: async (c, fid) => codes.set(c, fid),
};
const push = async (_f, notes) => notes.forEach((n) => console.log(`[notif → ${n.to}] ${n.title} — ${n.body}`));
const handle = makeHandler({ store, push, vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '', premiumCodes: (process.env.PREMIUM_CODES || 'ESSAI,ESSAI2').split(','), paymentLink: process.env.STRIPE_PAYMENT_LINK || 'https://buy.stripe.com/test_exemple' });

setInterval(() => {
  for (const f of families.values()) {
    const notes = tick(f);
    if (notes.length) push(f, notes);
  }
}, 10_000);

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const port = Number(process.env.PORT || 8888);

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  // Outil de test local : termine l'essai gratuit d'une famille (/dev/fin-essai?f=ID).
  if (url.pathname === '/dev/fin-essai') {
    const f = families.get(url.searchParams.get('f'));
    if (f) f.createdAt = 0;
    return res.writeHead(f ? 204 : 404).end();
  }
  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await handle(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Introuvable');
  }
}).listen(port, () => console.log(`À table : http://localhost:${port}`));

export { families };
