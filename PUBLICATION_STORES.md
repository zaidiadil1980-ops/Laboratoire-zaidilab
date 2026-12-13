# Publier ZaidiLab sur Google Play et l'App Store — ce qui reste à faire

État au 13 décembre 2026. Rien n'a été soumis ni créé sur les stores.

## Déjà prêt dans ce dépôt
- Android : `twa-manifest.json` (Bubblewrap, `com.zaidilab.app`, domaine `app.zaidilab.com`),
  `.well-known/assetlinks.json`, fiche et captures dans `play-store/`.
- iOS : projet Capacitor `ios/` (`com.zaidilab.app`), `IOS_README.md`.
- Politique de confidentialité : `politique-confidentialite.html` (FR).

## À régler avant de soumettre
1. **Domaine `app.zaidilab.com`** : il doit pointer vers ce site (GitHub Pages → réglage
   « Custom domain », plus un CNAME chez l'hébergeur DNS), sinon l'app Android s'ouvre
   avec une barre d'adresse. Le fichier `.nojekyll` ajouté ici permet à GitHub Pages de
   servir `/.well-known/assetlinks.json`, que Google vérifie.
2. **Mode préleveur dans l'app des patients** : le code PIN est lisible dans
   `firebase-config.js`, donc il ne protège rien. À faire : comptes Firebase Authentication
   pour les préleveuses + règle Firebase « écriture sur `live/` seulement si connecté ».
   Pour Apple, la localisation « toujours » (`UIBackgroundModes=location`) dans une app
   destinée aux patients risque un refus (règle 2.5.4) : mieux vaut sortir le mode
   préleveur de l'app publique (app interne séparée, ou page `preleveur.html`).
3. **Comptes développeur au nom du laboratoire** (pas à titre personnel) :
   - Google Play Console (25 USD une fois). Un compte personnel récent doit faire un test
     fermé avec au moins 12 testeurs pendant 14 jours avant la mise en ligne ; un compte
     « organisation » demande un numéro D-U-N-S.
   - Apple Developer Program (99 USD/an), compte « organisation » avec D-U-N-S : Apple
     demande que les apps de santé soient publiées par l'établissement lui-même.
4. **Formulaires des stores** :
   - Google : « Sécurité des données » (nom, téléphone, adresse, position approximative,
     analyses demandées = données de santé ; transmises par WhatsApp, rien de stocké par
     l'app), déclaration « Applications de santé », classification du contenu, URL de la
     politique de confidentialité.
   - Apple : « App Privacy » (mêmes données), catégorie Médecine, URL de confidentialité,
     compte de test si besoin.
5. **Risque App Store 4.2 (fonctionnalité minimale)** : une app qui n'est qu'un site web
   peut être refusée. Points qui aident : fonctionnement hors ligne, demande à domicile,
   suivi en direct, guide de préparation en 3 langues.
6. **Captures iPhone** (6,7" et 6,5") à produire ; celles de `play-store/` servent pour Android.
