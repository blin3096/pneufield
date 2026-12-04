# Modifier PneuField PL

L'application publiée (racine du dépôt) est **générée** : on ne la modifie pas directement.

- `source.html` : l'application d'origine (mono-fichier). **C'est ici qu'on fait les modifications.**
- `src/sync.js` : module de synchronisation d'équipe (Firebase : connexion Google, code d'équipe, synchro fiche par fiche, hors-ligne).
- `build.js` : fabrique l'application installable : librairies et police en local, Tailwind compilé, manifest, icônes, service worker (mise à jour automatique), injection de la synchro si `firebase-config.json` existe.
- `firestore.rules` : règles de sécurité à coller dans la console Firebase.
- `firebase.json` : configuration des émulateurs pour les tests (`npx firebase emulators:start --only auth,firestore --project demo-pneufield`).

## Reconstruire et publier
```
cd source
npm ci
node build.js source.html          # produit source/dist/
```
Puis copier le contenu de `source/dist/` à la racine du dépôt (sans toucher à `source/`), commit, push sur `main` : GitHub Pages publie, et les appareils installés se mettent à jour tout seuls.

## Points d'attention
- Le style vient de Tailwind compilé à partir des classes écrites dans `source.html` : une classe construite dynamiquement (`bg-${x}-500`) ne serait pas générée.
- Les données de chaque appareil sont dans `localStorage` ; `src/sync.js` intercepte les écritures des clés listées dans `COLS`. Une nouvelle clé de données à partager doit y être ajoutée.
- Ne pas modifier les dessins des véhicules (validés par l'utilisateur).
