#!/usr/bin/env bash
# Copie l'app web v4/ dans www/ (dossier source des apps natives Capacitor),
# puis synchronise les projets iOS et Android. À lancer après chaque modification de v4/.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf www
mkdir www
cp -R v4/. www/
npx cap sync
echo "www/, ios/ et android/ mis à jour."
