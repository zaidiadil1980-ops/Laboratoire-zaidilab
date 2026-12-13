# App Android (Capacitor) — ZaidiLab

Même app que l'iPhone : les fichiers viennent de `v4/`, copiés dans `www/` par `./sync-www.sh`.
Rien n'a été envoyé sur Google Play.

## Ce qui est prêt
- Projet Android dans `android/` (identifiant `com.zaidilab.app`, nom « ZaidiLab », version 1.0 / code 1).
- Icônes et écran de démarrage aux couleurs de ZaidiLab (bleu #06335F).
- Permissions : Internet et localisation au premier plan (pour « Partager ma position » dans la demande
  à domicile). Pas de localisation en arrière-plan : Google Play exige une justification et une vidéo pour ça.
- Le lien « Espace préleveur » n'est plus dans le pied de page ; les préleveuses ouvrent `…#prel`.

## Pour produire le fichier à envoyer sur Google Play (sur un PC, avec Android Studio)
1. Installer Android Studio, puis dans ce dossier : `npm install` puis `./sync-www.sh`.
2. Ouvrir le dossier `android/` dans Android Studio et attendre la fin de « Gradle sync ».
3. Tester sur un téléphone Android (câble USB, mode développeur) : bouton ▶ Run.
4. Menu Build → Generate Signed App Bundle → Android App Bundle, avec la clé de signature
   `zaidilab-upload` déjà créée (fichier `android.keystore`, à garder hors de GitHub).
5. Le fichier `.aab` obtenu se dépose dans la Play Console (test fermé d'abord).

À chaque mise à jour de `v4/` : augmenter `VERSION` (v4/assets/js/config.js), `versionCode` et
`versionName` (android/app/build.gradle), relancer `./sync-www.sh`, refaire l'étape 4.
