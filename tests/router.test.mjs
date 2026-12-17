import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHandler } from '../netlify/functions/lib/router.mjs';

function server() {
  const fams = new Map(), codes = new Map();
  const store = {
    get: async (id) => structuredClone(fams.get(id) ?? null),
    set: async (id, f) => fams.set(id, structuredClone(f)),
    getCode: async (c) => codes.get(c) ?? null,
    setCode: async (c, fid) => codes.set(c, fid),
  };
  const handle = makeHandler({ store, push: async () => {}, premiumCodes: ['ABC-123', 'XYZ-789'] });
  const post = async (path, body) => {
    const r = await handle(new Request(`http://x/api/${path}`, { method: 'POST', body: JSON.stringify(body) }));
    return { status: r.status, data: await r.json() };
  };
  return { post };
}

test('un code Premium ne sert qu’à une seule famille', async () => {
  const { post } = server();
  const a = (await post('family', { name: 'Papa' })).data.family.id;
  const b = (await post('family', { name: 'Maman' })).data.family.id;
  assert.equal((await post(`family/${a}/premium`, { code: 'faux' })).status, 400);
  const ok = await post(`family/${a}/premium`, { code: ' abc-123 ' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.family.paid, true);
  assert.equal((await post(`family/${a}/premium`, { code: 'ABC-123' })).status, 200); // même famille : OK
  const used = await post(`family/${b}/premium`, { code: 'ABC-123' });
  assert.equal(used.status, 400);
  assert.match(used.data.error, /déjà été utilisé/);
  assert.equal((await post(`family/${b}/premium`, { code: 'XYZ-789' })).status, 200);
});
