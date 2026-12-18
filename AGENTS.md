# Règles du dépôt — WAR A&R

## Ce dépôt

Le suivi d'artistes d'un label : fiches, démos reçues, notes d'écoute, décisions de signature. Une page statique ; les règles sont dans `src/store.mjs` (fonctions pures), l'affichage dans `app.mjs`. Il ne doit pas devenir un outil de notation automatique des artistes : les décisions sont humaines et tracées.

## Avant de proposer un changement

```sh
npm test                 # règles du suivi et analyse
npm run test:browser     # parcours complet dans un navigateur
```

## Interdit ici

- Vraies personnes dans les tests, les exemples ou les captures : uniquement des artistes fabriqués. Ces fiches contiennent des contacts et des avis personnels.
- Envoyer les fiches ailleurs que sur la machine de l'utilisateur sans son choix explicite (WL-LOCAL-001).
- Effacer ou réécrire les données enregistrées (WL-DATA-001). Clé à protéger : `warlike.ar.v1` ; une donnée illisible est mise de côté.
- Insérer du texte saisi comme HTML ; suivre un lien qui n'est pas en `http(s)` (WL-WEB-002). L'export CSV neutralise les formules (WL-WEB-006).
- Script ou style écrit dans la page : la politique est `script-src 'self'`.

## Autorisations

- Travail sur branche dédiée ; cinq pull requests ouvertes au plus (WL-PR-005).
- Ouvrir une PR, fusionner, modifier `main`, déployer : autorisation explicite du propriétaire (WL-PR-006).

## Règles communes

Ce dépôt suit la bible de production WarLike (dépôt `WarLike-Bible-`). Quand les capacités changent, le README et la version changent dans la même PR (WL-WORK-004).
