# WAR A&R

Suivi d'artistes pour un label : qui a été repéré, quelles démos sont arrivées, ce qu'on en a pensé à l'écoute, et quelle décision a été prise, avec sa raison. Version 0.1.0.

Une page web sans dépendance ni serveur. **Les fiches restent dans le navigateur, sur l'appareil** : rien n'est envoyé nulle part.

## Ce que fait l'application

- **Fiches artistes** : nom, genre, ville, contact, lien, origine du repérage, étiquettes, notes, prochaine action et échéance.
- **Parcours** : Repéré → Contacté → Démo reçue → En discussion → Signé, ou Refusé, ou En veille. Chaque changement est daté et gardé avec sa raison.
- **Démos** : titre, lien d'écoute, date de réception. L'écoute se note sur quatre critères (voix, production, originalité, potentiel) de 0 à 5, avec un verdict et des remarques.
- **Vue d'ensemble** : effectifs par étape, démos à écouter, échéances atteintes.
- **Recherche, filtres** par statut et étiquette, **tri** par activité, échéance, note ou nom.
- **Sauvegarde JSON**, export **CSV** pour tableur, et **import** qui ajoute les fiches nouvelles sans toucher aux fiches existantes.

Les démos sont des liens : aucun fichier audio n'est stocké.

## Démarrer

```sh
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. La page se déploie telle quelle sur un hébergement statique (Cloudflare Pages : aucune commande de build, racine du dépôt) ; `_headers` y applique une Content-Security-Policy qui n'autorise que les fichiers du site.

## Données et précautions

- Les fiches vivent dans le stockage local du navigateur : vider les données du site, changer de navigateur ou d'appareil les fait disparaître. **La sauvegarde JSON est le seul filet.**
- Pas de comptes, pas de synchronisation, pas de travail à plusieurs.
- Les fiches contiennent des données personnelles (noms, e-mails, appréciations). Elles ne quittent pas l'appareil, mais leur tenue relève de celui qui les saisit.
- À la lecture comme à l'import, tout est revérifié : entrées mal formées écartées, liens limités à http(s), texte jamais interprété comme du HTML. L'export CSV neutralise les cellules qui commenceraient une formule.

## Vérifier une modification

Node.js 22 ou plus récent.

```sh
npm test                 # règles de données (src/store.mjs)
npm install --no-save playwright && npx playwright install chromium
npm run test:browser     # la page dans Chromium, servie avec la politique de _headers
```

## Organisation

| Fichier | Rôle |
| --- | --- |
| `src/store.mjs` | Toutes les règles : fiches, démos, décisions, résumé, lecture vérifiée, fusion, CSV. Fonctions pures, testées sous Node. |
| `app.mjs`, `index.html`, `style.css` | La page : affichage et enregistrement. |
| `src/analysis.mjs` | Analyse d'une session musicale (notes, frappes, densité), héritée de la première ébauche. Pas encore reliée à la page. |

## Limites connues

- Essayé dans Chromium uniquement, avec des données d'essai inventées.
- Pas de pièce jointe, pas de rappel automatique, pas de tableau de bord par période.
- Les statuts, critères et verdicts sont fixés dans le code.
