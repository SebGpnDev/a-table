# À table — notes pour Claude

## Avec qui on travaille
- Seb est propriétaire du projet et ne code pas. Réponds-lui en français, brièvement, sans jargon, avec une question à la fois.
- Chaque changement passe par une pull request avec des captures iPhone (390 × 844) dans `docs/captures/`. Seb fusionne lui-même.
- Fusionner sur `main` met le site en ligne tout seul (Netlify). Chaque PR a aussi un aperçu Netlify.
- Mets à jour ce fichier et le `README.md` à chaque évolution des règles ou du fonctionnement.

## Ce que fait l'app
Web app familiale (PWA) à installer sur iPhone depuis Safari (Partager, puis « Sur l'écran d'accueil »). Notifications web : iOS 16.4 ou plus récent, app installée.
- Un parent appelle à table. Tout le monde sauf lui est coché par défaut (adultes et ados), et un appui décoche une personne.
- Petits mots : « C'est prêt ! » et « Dans … min » sont fixes et côte à côte. Le second se règle par appui long, de 5 en 5 min. Viennent ensuite 2 à 4 messages personnalisables, un par ligne. Par défaut : « Venez mettre la table » et « On mange dehors ». On peut les modifier et les réordonner dans les Réglages.
- La personne appelée répond « J'arrive », « Déjà là » ou « Dans … min ». Ce dernier se règle par appui long, jusqu'au maximum fixé par le parent (0 à 6 pas de 5 min).
- Relance automatique toutes les 2 min, 3 fois au plus, et un rappel à la fin du « Dans … min ». Le parent est notifié de chaque réponse et peut relancer à la main.
- Identité dans l'adresse : `/?f=<famille>&m=<membre>`. Sur iOS, Safari et l'app installée ne partagent pas leur stockage. Le lien d'invitation est `/?f=<famille>`.

## Gratuit, essai, Premium (décidé par Seb)
- Essai de 7 jours, tout inclus, à partir de la création de la famille (`createdAt`).
- La version gratuite comprend :
  - 2 parents et 1 ado. Les membres en trop restent visibles, mais verrouillés.
  - « Dans … min » côté parent limité à 5 ou 10 min.
  - Les messages 3 et 4 avec leur texte par défaut.
  - Pas de relance automatique.
  - Pour l'ado, seulement les réponses « J'arrive » et « Déjà là ».
- Premium débloque tout. Il s'active de deux façons, qui posent toutes les deux `f.premium = true`.
  - **Paiement Stripe** : le bouton « Passer à Premium » ouvre le lien de paiement Stripe (`STRIPE_PAYMENT_LINK`) avec `client_reference_id=<famille>`. Stripe prévient ensuite `/stripe-webhook` (`netlify/functions/stripe-webhook.mjs`), qui vérifie la signature avec `STRIPE_WEBHOOK_SECRET` et débloque la famille. Si un abonnement est résilié (`customer.subscription.deleted`), la famille repasse en gratuit ; le store Blobs `abonnements` fait le lien entre l'abonnement et la famille.
  - **Code** saisi dans les Réglages, sous « J'ai un code ». Chaque code ne sert qu'à une famille : le store Blobs `codes` retient qui l'a utilisé. La liste des codes est dans `PREMIUM_CODES`. Seb a sa liste dans les fichiers du projet, jamais dans le dépôt. 
- Les limites sont vérifiées par le serveur (`netlify/functions/lib/core.mjs`, `isPremium`, `activeIds`) et l'écran les reflète.

## Technique
- `public/` contient des pages statiques, sans étape de build : `app.js` (écrans et actions), `style.css`, `sw.js` (service worker : notifications et cache) et les icônes.
- `netlify/functions/api.mjs` : l'API `/api/*`. Les données sont dans Netlify Blobs (store `familles`, une entrée JSON par famille).
- `netlify/functions/relance.mjs` : fonction planifiée qui tourne chaque minute pour les relances.
- `netlify/functions/lib/core.mjs` contient toutes les règles. `router.mjs` gère les routes et `webpush.mjs` l'envoi des notifications.
- Variables Netlify, dont les valeurs ne doivent jamais être écrites dans le dépôt :
  - `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` (la seconde est marquée secrète) : les clés des notifications.
  - `PREMIUM_CODES` : les codes Premium valides, séparés par des virgules.
  - `STRIPE_PAYMENT_LINK` : le lien de paiement Stripe (https://buy.stripe.com/…).
  - `STRIPE_WEBHOOK_SECRET` : le secret du webhook Stripe (whsec_…), marqué secret.
  - Webhook Stripe à créer vers `https://atabletoutlemonde.netlify.app/stripe-webhook`, avec les événements `checkout.session.completed`, `checkout.session.async_payment_succeeded` et `customer.subscription.deleted`.
- Adresse en ligne : https://atabletoutlemonde.netlify.app

## Vérifier
- `npm install`, puis `npm test` pour les tests des règles. Ajoute un test pour chaque nouvelle règle.
- `npm run dev` lance le serveur local sur http://localhost:8888, avec les données en mémoire. Les notifications s'affichent dans la console, le code Premium de test est `ESSAI`, et `/dev/fin-essai?f=<id>` termine l'essai d'une famille.
- Captures : Chrome en mode iPhone (Playwright), 390 × 844 à l'échelle 3.
