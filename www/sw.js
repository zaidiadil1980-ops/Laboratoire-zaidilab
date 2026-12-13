/* ZaidiLab — service worker (fonctionnement hors ligne + mises à jour)
   À CHAQUE MISE À JOUR DU SITE : changer VERSION ci-dessous (même numéro que assets/js/config.js). */
const VERSION = '4.0.0';
const CACHE = 'zaidilab-' + VERSION;
const FICHIERS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './assets/css/app.css',
  './assets/js/app.js',
  './assets/js/api.js',
  './assets/js/config.js',
  './assets/js/catalogue.js',
  './assets/js/i18n.js',
  './assets/img/logo.webp',
  './assets/img/badge.webp',
  './politique-confidentialite.html',
  './firebase-config.js',
  './assets/vendor/firebase/firebase-app-compat.js',
  './assets/vendor/firebase/firebase-database-compat.js',
  './assets/vendor/leaflet/leaflet.js',
  './assets/vendor/leaflet/leaflet.css'
];

// Installation : on force un vrai aller-retour réseau (cache:'reload') pour ne pas figer une copie périmée.
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(FICHIERS.map(u => fetch(u, { cache: 'reload' }).then(r => { if (r.ok) return c.put(u, r); }).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(cles => Promise.all(cles.filter(k => k.startsWith('zaidilab') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;          // LIS, Firebase, cartes : jamais mis en cache ici

  // Pages : réseau d'abord (toujours la dernière version), cache si hors ligne
  if (req.mode === 'navigate') {
    const accueil = url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    e.respondWith(
      fetch(req).then(r => {
        if (r.ok && r.type === 'basic') {
          const copie = r.clone();
          caches.open(CACHE).then(c => c.put(accueil ? './index.html' : req, copie));
        }
        return r;
      }).catch(() => caches.match(accueil ? './index.html' : req, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // Fichiers de l'app : réponse immédiate depuis le cache, mise à jour en arrière-plan
  e.respondWith(
    caches.match(req).then(enCache => {
      const reseau = fetch(req).then(r => {
        if (r.ok && r.type === 'basic') { const copie = r.clone(); caches.open(CACHE).then(c => c.put(req, copie)); }
        return r;
      }).catch(() => enCache);
      return enCache || reseau;
    })
  );
});
