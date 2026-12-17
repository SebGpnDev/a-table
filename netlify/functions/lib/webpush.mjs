// Envoi des notifications avec les clés VAPID rangées dans les variables
// d'environnement Netlify (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY).
import webpush from 'web-push';

export const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
const ready = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
if (ready) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:a-table@example.invalid',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
}

// Envoie chaque notification aux téléphones du destinataire.
// Renvoie true si des abonnements périmés ont été retirés de la famille.
export async function sendAll(family, notes) {
  if (!ready) return false;
  let changed = false;
  await Promise.all(
    notes.flatMap((n) =>
      (family.subs[n.to] || []).map(async (sub) => {
        try {
          await webpush.sendNotification(
            sub,
            JSON.stringify({ title: n.title, body: n.body, tag: n.tag, url: `/?f=${family.id}&m=${n.to}` }),
            { TTL: 600, urgency: 'high' },
          );
        } catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410) {
            family.subs[n.to] = family.subs[n.to].filter((s) => s.endpoint !== sub.endpoint);
            changed = true;
          } else {
            console.error('push', e.statusCode, e.body);
          }
        }
      }),
    ),
  );
  return changed;
}
