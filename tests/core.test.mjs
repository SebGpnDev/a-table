import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../netlify/functions/lib/core.mjs';

function setup() {
  const { family: f, member: papa } = core.createFamily('Papa');
  const lea = core.addMember(f, 'Léa', 'ado');
  const hugo = core.addMember(f, 'Hugo', 'ado');
  return { f, papa, lea, hugo };
}

test('un parent appelle les ados choisis', () => {
  const { f, papa, lea, hugo } = setup();
  const notes = core.startCall(f, { from: papa.id, to: [lea.id], message: 0 }, 0);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].to, lea.id);
  assert.deepEqual(Object.keys(f.call.targets), [lea.id]);
  assert.equal(f.call.message, "C'est chaud !");
  assert.ok(!f.call.targets[hugo.id]);
});

test('un ado ne peut pas appeler', () => {
  const { f, lea, hugo } = setup();
  assert.throws(() => core.startCall(f, { from: lea.id, to: [hugo.id] }), /parent/);
});

test('le délai respecte le maximum du parent', () => {
  const { f, papa, lea } = setup();
  core.updateSettings(f, { maxSteps: 2 });
  core.startCall(f, { from: papa.id, to: [lea.id] }, 0);
  assert.throws(() => core.answer(f, { memberId: lea.id, kind: 'later', mins: 15 }), /non autorisé/);
  assert.throws(() => core.answer(f, { memberId: lea.id, kind: 'later', mins: 7 }), /non autorisé/);
  const notes = core.answer(f, { memberId: lea.id, kind: 'later', mins: 10 }, 1000);
  assert.equal(f.call.targets[lea.id].answer, 'Dans 10 min');
  assert.equal(notes[0].to, papa.id);
  core.updateSettings(f, { maxSteps: 0 });
  assert.throws(() => core.answer(f, { memberId: lea.id, kind: 'later', mins: 5 }), /Pas de délai/);
});

test('relance toutes les 2 min, 3 fois au plus', () => {
  const { f, papa, lea, hugo } = setup();
  core.startCall(f, { from: papa.id, to: [lea.id, hugo.id] }, 0);
  core.answer(f, { memberId: lea.id, kind: 'arrive' }, 1000);
  assert.equal(core.tick(f, 60_000).length, 0);
  let n = 0;
  for (let t = 120_000; t <= 20 * 60_000; t += 60_000) n += core.tick(f, t).length;
  assert.equal(n, 3);
  assert.equal(f.call.targets[hugo.id].relances, 3);
});

test('« Dans X min » : un rappel à la fin du délai', () => {
  const { f, papa, lea } = setup();
  core.startCall(f, { from: papa.id, to: [lea.id] }, 0);
  core.answer(f, { memberId: lea.id, kind: 'later', mins: 10 }, 0);
  assert.equal(core.tick(f, 9 * 60_000).length, 0);
  const notes = core.tick(f, 10 * 60_000);
  assert.equal(notes.length, 1);
  assert.match(notes[0].body, /délai est passé/);
  assert.equal(core.tick(f, 12 * 60_000).length, 0);
});

test('pas de relance automatique si elle est coupée', () => {
  const { f, papa, lea } = setup();
  core.updateSettings(f, { relance: false });
  core.startCall(f, { from: papa.id, to: [lea.id] }, 0);
  assert.equal(core.tick(f, 5 * 60_000).length, 0);
  assert.equal(core.nudge(f, lea.id, 5 * 60_000).length, 1);
});

test("l'appel se termine quand tout le monde est là", () => {
  const { f, papa, lea, hugo } = setup();
  core.startCall(f, { from: papa.id, to: [lea.id, hugo.id] }, 0);
  core.answer(f, { memberId: lea.id, kind: 'there' }, 0);
  assert.equal(f.call.active, true);
  core.answer(f, { memberId: hugo.id, kind: 'there' }, 0);
  assert.equal(f.call.active, false);
});

test('les abonnements ne sortent jamais du serveur', () => {
  const { f, lea } = setup();
  core.addSubscription(f, lea.id, { endpoint: 'https://push.example/x', keys: { p256dh: 'a', auth: 'b' } });
  const pub = core.publicFamily(f);
  assert.equal(pub.subs, undefined);
  assert.equal(pub.members.find((m) => m.id === lea.id).notif, true);
});

test('un parent peut appeler un autre adulte, mais pas lui-même', () => {
  const { f, papa, lea } = setup();
  const maman = core.addMember(f, 'Maman', 'parent');
  const notes = core.startCall(f, { from: papa.id, to: [papa.id, maman.id, lea.id] }, 0);
  assert.deepEqual(notes.map((n) => n.to).sort(), [maman.id, lea.id].sort());
  core.answer(f, { memberId: maman.id, kind: 'arrive' }, 0);
  assert.equal(f.call.targets[maman.id].answer, "J'arrive");
  assert.throws(() => core.startCall(f, { from: papa.id, to: [papa.id] }), /au moins une personne/);
});
