# PneuField PL — fiche de reprise pour Claude

**Toujours répondre en français.** L'utilisateur est technicien poids lourd. Il demande des modifications de l'appli par petites étapes et vérifie chaque version sur son téléphone.

## Ce qu'est l'appli
- PWA hors-ligne publiée sur GitHub Pages : https://blin3096.github.io/pneufield/ (dépôt `blin3096/pneufield`, branche `main`).
- Synchro d'équipe via Firebase, projet `pneufield-cc0d3` (connexion Google et code d'équipe). Le code d'équipe n'est jamais demandé à l'utilisateur.
- Trois rôles :
  - **Technicien** : téléphone.
  - **ATC** : visites de flotte, travaux préconisés.
  - **Agence** : ordinateur.

## Où modifier
- **Une seule source : `source/source.html`**, l'application mono-fichier. La racine du dépôt est générée : on n'y modifie jamais rien à la main.
- Les autres fichiers sont décrits dans `source/MAINTENANCE.md` : `build.js`, `src/sync.js`, `firestore.rules`.
- `source/firebase-config.json` contient la configuration **réelle** (`pneufield-cc0d3`). C'est une config web Firebase, publique par nature.
  - Pour les tests locaux, on la remplace temporairement par une config d'émulateur.
  - **Il faut la remettre avant de publier.**

## Publier
```
cd source && npm ci && node build.js source.html
cd .. && find . -mindepth 1 -maxdepth 1 ! -name .git ! -name source ! -name .gitignore ! -name INSTALLER.md ! -name FIREBASE.md ! -name firestore.rules ! -name CLAUDE.md -exec rm -rf {} + && cp -r source/dist/. .
git add -A && git commit -m "…" && git push origin main
```
- Les appareils installés se mettent à jour tout seuls : le service worker sert d'abord le cache, puis recharge l'appli quand une nouvelle version arrive.
- Tester avant de publier avec Playwright (Chromium préinstallé) : `cd source/dist && python3 -m http.server 8765`.
- Pour simuler un compte dans les tests, poser `localStorage.pneufield_sync_mode = 'off'` et un `pneufield_account_v1`, par exemple `{firstName, lastName, role: 'tech' | 'agency' | 'atc'}`.

## Repères dans le code (`source.html`)
### Mode technicien
- Ordre d'exécution en 4 étapes :
  1. Infos véhicule.
  2. Schéma des roues.
  3. Points de contrôle, fin d'intervention, « À prévoir », signature ou « Client absent ».
  4. Rapport au format PDF modèle.
- Le menu Actions est défini dans `TECH_ACTIONS`. À l'accueil, il propose :
  - créer un ordre d'exécution ;
  - travaux préconisés ;
  - historique des rapports d'un véhicule ;
  - Infos utiles.
- Assistants pneu déposé (3a, multi-roues) et pneu posé (3b) : objet `tw`, fonctions `twRenderMulti` et `twServiceList`.
- Exclusions de prestations dans `SERVICE_EXCLUSIONS` : Permutation et Retour sur jante excluent Démontage, Dépose, Montage et Pose.
- Flèches de permutation : `permArrows`.
- Kilométrage : `lastKnownKm`, `saveVehicleKm`.
- Rapport : `collectReportState` et `buildReportHtml`. Archivage : `archiveTechReport`, synchronisé avec l'agence.
- Statut en direct envoyé à l'agence par `techLivePush`, au départ, au début et à la fin d'intervention. Il est stocké dans `extraData['live:<techKey>']`.

### Mode agence
- Les onglets sont :
  - Tableau de bord (`agRenderDashboard`) : aujourd'hui, à traiter, activité du mois avec navigation par mois.
  - Planning.
  - Statistiques.
  - Rapports, avec filtres.
  - Annuaire.
  - Tarifs.
  - Infos utiles.
- Couleurs des statuts d'ordre (`AG_STATUS`) : 🔵 en déplacement, 🟡 en intervention, 🟢 finalisée, ⚪ prévu. **Pas de « en retard ».**

### Infos utiles
- Fonction `renderInfos`. Les fiches sont tirées du dossier Drive partagé « Infos Utiles Poids Lourds » (documents Michelin) :
  - documents (liens Drive) ;
  - pressions ;
  - recreusage ;
  - mixabilité ;
  - litrage PAC ;
  - garantie.
- Les PDF ne sont pas copiés dans l'appli, qui est publique.
- L'agence peut ajouter des liens de documents : `extraData.infoDocs`.

## Préférences de l'utilisateur (décisions déjà prises)
- Ne pas modifier les dessins des véhicules.
- Le schéma des roues reste sobre : toucher une roue ouvre les infos du pneu. Les prestations passent par le menu Actions. Pas de badges sur le schéma.
- Pas de numéros dans les menus.
- Mode agence : pas d'alertes « retard annoncé », « client absent » ni « en retard ».

## En attente
- **Fiche « Serrage des roues »** (Infos utiles) : volontairement vide, avec la mention « Fiche en préparation ». L'utilisateur va fournir son document. **Ne pas la remplir avec des valeurs trouvées ailleurs.**
- Scan du numéro de série des pneus : abandonné pour l'instant, l'OCR ne marchait pas sur les vraies photos. « On verra un autre jour. »
- Liaison Salesforce : l'utilisateur se renseigne, rien à faire.
- Tableau complet des pressions par dimension : possible si l'utilisateur envoie une photo nette du poster, car le texte du PDF mélange les colonnes.
