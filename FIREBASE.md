# Créer le serveur de synchronisation (une seule fois, environ 10 minutes)

Tout est gratuit (offre « Spark », sans carte bancaire). Utilise ton compte Google.

## 1. Créer le projet
1. Va sur **console.firebase.google.com** → **Créer un projet**.
2. Nom : `pneufield` → Continuer → **désactive Google Analytics** → Créer le projet.

## 2. Activer la connexion Google
1. Menu de gauche **Créer (Build) → Authentication** → **Commencer**.
2. Onglet **Mode de connexion** → **Google** → **Activer** → choisis ton e-mail d'assistance → **Enregistrer**.
3. Onglet **Paramètres** → **Domaines autorisés** → **Ajouter un domaine** → `blin3096.github.io` → Ajouter.

## 3. Créer la base de données
1. Menu **Créer (Build) → Firestore Database** → **Créer une base de données**.
2. Emplacement : **eur3 (Europe)** ou **europe-west9 (Paris)** → Suivant → **Démarrer en mode production** → Créer.
3. Onglet **Règles** : efface tout, colle le contenu du fichier `firestore.rules` (ci-dessous) → **Publier**.

## 4. Choisir le code d'équipe
1. Onglet **Données** → **+ Commencer une collection** → ID : `config` → Suivant.
2. ID du document : `team`.
3. Champ : `code`, type **string**, valeur : **ton code d'équipe** (ex. `PNEU-PL-8421`, invente-le, garde-le pour toi et ton équipe) → Enregistrer.

## 5. M'envoyer la configuration web
1. Roue dentée en haut à gauche → **Paramètres du projet** → en bas, **Vos applications** → icône **`</>`** (Web).
2. Surnom : `pneufield` → **Enregistrer l'application** (ne coche pas Hosting).
3. Firebase affiche un bloc `const firebaseConfig = { apiKey: ..., authDomain: ..., projectId: ..., ... };`
4. **Copie ce bloc et colle-le-moi ici.** Ces valeurs ne sont pas secrètes (elles sont faites pour être dans l'application). La sécurité vient des règles de l'étape 3 et du code d'équipe.
   **Ne m'envoie pas le code d'équipe.**

## Ensuite, pour chaque personne de l'équipe
Ouvrir l'application → **Se connecter avec Google** → saisir le **code d'équipe** (une seule fois par compte). Les appareils suivants du même compte n'ont même plus besoin du code.

## Gérer l'équipe
- Voir les membres : Firestore → Données → collection `members`.
- **Retirer quelqu'un** : supprime son document dans `members`. Pense aussi à changer le code dans `config/team`.

---
### Contenu de firestore.rules
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isMember() {
      return request.auth != null
        && exists(/databases/$(database)/documents/members/$(request.auth.uid));
    }
    // Code d'équipe : créé à la main dans la console, jamais lisible depuis l'application.
    match /config/{docId} {
      allow read, write: if false;
    }
    // Rejoindre l'équipe : seulement avec le bon code d'équipe.
    match /members/{uid} {
      allow read: if request.auth != null && (request.auth.uid == uid || isMember());
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.code == get(/databases/$(database)/documents/config/team).data.code;
      allow update, delete: if false;
    }
    // Données partagées de l'équipe.
    match /items/{itemId} {
      allow read, write: if isMember();
    }
  }
}
```
