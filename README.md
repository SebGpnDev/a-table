# À table

Web app familiale à installer sur iPhone (depuis Safari : Partager, puis « Sur l'écran d'accueil »).

- Un parent appelle les ados à table. Tout le monde est coché par défaut, un appui décoche.
- Chaque ado répond « J'arrive », « Déjà là » ou « Dans … min ».
- « Dans … min » se règle par appui long, de 5 en 5 min, jusqu'au maximum fixé par le parent dans les réglages (0 à 30 min).
- Relance automatique toutes les 2 min (3 fois au plus) pour ceux qui ne répondent pas, et un rappel à la fin du délai demandé.

## Gratuit, essai et Premium

- 7 jours d'essai avec tout inclus à la création de la famille.
- Ensuite, en gratuit : 2 parents et 1 ado, « Dans 5 ou 10 min » côté parent, messages par défaut, pas de relance automatique ni de réponse « Dans … min » pour l'ado.
- Premium débloque tout : paiement par carte avec Stripe, déblocage automatique, ou code saisi dans les Réglages. Les codes valides sont dans la variable Netlify `PREMIUM_CODES` (séparés par des virgules) ; chaque code ne sert qu'à une seule famille.

## Hébergement (gratuit, Netlify)

Netlify sert les pages, garde les données de la famille (Netlify Blobs) et lance les relances chaque minute.
Deux variables d'environnement sont nécessaires pour les notifications :
`VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` (générées avec `npx web-push generate-vapid-keys`).

## Pour les développeurs

```
npm install
npm test        # tests de la logique (appels, délais, relances)
npm run dev     # http://localhost:8888, sans notifications réelles
```

| Dossier | Contenu |
| --- | --- |
| `public/` | L'app : écrans, style, service worker, icônes |
| `netlify/functions/api.mjs` | L'API (`/api/...`) |
| `netlify/functions/relance.mjs` | Relances, chaque minute |
| `netlify/functions/lib/core.mjs` | Règles de l'app |
| `docs/captures/` | Captures iPhone |
