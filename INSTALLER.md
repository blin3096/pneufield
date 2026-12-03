# Installer PneuField PL sur Android et PC

## Étape 1 : mettre l'application en ligne (une seule fois, gratuit)
Android et Chrome n'acceptent d'installer une application web que depuis une adresse https.

**Option A : GitHub Pages (recommandée, adresse permanente)**
1. Crée un compte sur github.com.
2. Clique sur « New repository », nomme-le `pneufield`, coche « Public », puis « Create ».
3. Clique sur « uploading an existing file » et glisse **tout le contenu** du zip décompressé (index.html, sw.js, manifest.webmanifest, dossiers icons et vendor). Clique sur « Commit changes ».
4. Va dans Settings → Pages → Branch : `main` / `(root)` → Save.
5. Au bout d'environ 1 minute, l'application est disponible à `https://TON-PSEUDO.github.io/pneufield/`.

**Option B : Netlify Drop (plus rapide)**
Ouvre app.netlify.com/drop, crée un compte et glisse le dossier décompressé. Une adresse en https est donnée tout de suite.

⚠ Si le dépôt est public, n'importe qui peut ouvrir l'application. Elle contient la liste des véhicules et des centres intégrée au fichier. Tes saisies, elles, restent sur ton appareil.

## Étape 2 : installer
- **Android** : ouvre l'adresse dans **Chrome**, puis menu ⋮ → « Installer l'application » (ou le bouton orange « Installer l'application » en bas à droite). L'icône apparaît sur l'écran d'accueil.
- **PC** : ouvre l'adresse dans **Chrome** ou **Edge**, puis clique sur l'icône d'installation à droite de la barre d'adresse (ou sur le bouton orange). L'application s'ouvre dans sa propre fenêtre, avec un raccourci dans le menu Démarrer et sur le bureau.

Ouvre l'application une fois avec internet. Ensuite elle fonctionne **sans réseau**.

## Récupérer tes données actuelles
L'application installée a sa propre mémoire. Dans l'ancienne version (fichier HTML), fais **Exporter**. Dans l'application installée, fais **Importer** avec ce fichier JSON. Fais-le sur chaque appareil.

## Mettre à jour plus tard
Remplace les fichiers en ligne par la nouvelle version (la même procédure qu'à l'étape 1). Les appareils récupèrent la mise à jour à l'ouverture suivante avec internet : ferme puis rouvre l'application une 2ᵉ fois pour la voir.
