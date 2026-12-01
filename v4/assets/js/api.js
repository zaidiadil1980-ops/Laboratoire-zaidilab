/* ============================================================
   ZaidiLab — COUCHE D'ÉCHANGE (API)
   ------------------------------------------------------------
   Toute communication avec l'extérieur passe par ce fichier :
   WhatsApp, Google Sheets, Firebase (suivi) et, demain, le LIS.
   L'interface (app.js) n'appelle que les fonctions exportées ici :
   pour passer au LIS, il suffit de remplir CONFIG.lis.apiBase.
   Contrat attendu du LIS : docs/INTEGRATION-LIS.md
   ============================================================ */
import { CONFIG, VERSION } from './config.js';

const HOTES_DEV = ['localhost', '127.0.0.1'];
const enDev = () => HOTES_DEV.includes(location.hostname);

/* ============================ LIS ============================ */

export function lisBase() {
  let base = CONFIG.lis.apiBase || '';
  // En développement (localhost) uniquement : viser un LIS de test sans toucher config.js
  if (enDev()) { try { base = localStorage.getItem('zl_dev_lis') || base; } catch (e) { /* stockage indisponible */ } }
  return base.replace(/\/+$/, '');
}

// En production, le LIS doit être en HTTPS (sinon le navigateur bloque l'appel depuis une page HTTPS)
export function lisActif() {
  const b = lisBase();
  if (!b) return false;
  if (b.startsWith('https://')) return true;
  return enDev() && (b.startsWith('http://') || b.startsWith('/'));
}

export class ErreurLIS extends Error {
  constructor(message, statut, details) {
    super(message);
    this.name = 'ErreurLIS';
    this.statut = statut || 0;
    this.details = details || null;
  }
}

async function appelLIS(chemin, { methode = 'GET', corps, jeton, entetes = {}, delai = CONFIG.lis.delaiMs } = {}) {
  const ctrl = new AbortController();
  const minuterie = setTimeout(() => ctrl.abort(), delai);
  try {
    const rep = await fetch(lisBase() + chemin, {
      method: methode,
      headers: {
        'Accept': 'application/json',
        ...(corps ? { 'Content-Type': 'application/json' } : {}),
        ...(jeton ? { 'Authorization': 'Bearer ' + jeton } : {}),
        'X-Client-App': 'zaidilab-app/' + VERSION,
        ...entetes
      },
      body: corps ? JSON.stringify(corps) : undefined,
      signal: ctrl.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer'
    });
    const texte = await rep.text();
    let donnees = null;
    try { donnees = texte ? JSON.parse(texte) : null; } catch (e) { donnees = null; }
    if (!rep.ok) throw new ErreurLIS((donnees && donnees.message) || ('HTTP ' + rep.status), rep.status, donnees);
    return donnees;
  } catch (e) {
    if (e instanceof ErreurLIS) throw e;
    throw new ErreurLIS(e && e.name === 'AbortError' ? 'Délai dépassé' : 'Réseau indisponible', 0);
  } finally {
    clearTimeout(minuterie);
  }
}

/* ========================= CATALOGUE ========================= */

// Renvoie la liste du LIS (fusionnée avec les mots de recherche locaux) ou null → catalogue local
export async function chargerCatalogue(local) {
  if (!lisActif() || !CONFIG.lis.catalogueDistant) return null;
  const r = await appelLIS('/public/catalogue');
  const liste = Array.isArray(r) ? r : (r && r.analyses);
  if (!Array.isArray(liste) || !liste.length) return null;
  const parCode = new Map(local.map(a => [a.code, a]));
  return liste.filter(x => x && x.code && x.nom).map(x => {
    const l = parCode.get(String(x.code)) || {};
    return {
      code: String(x.code),
      nom: String(x.nom),
      cat: x.categorie || l.cat || 'bio',
      prix: typeof x.prix === 'number' ? x.prix : null,
      pop: !!(x.populaire ?? l.pop),
      jeun: !!(x.aJeun ?? l.jeun),
      syn: [l.syn, Array.isArray(x.motsCles) ? x.motsCles.join(' ') : x.motsCles].filter(Boolean).join(' '),
      nabm: x.nabm || l.nabm || null,
      lis: x.codeLis || null
    };
  });
}

/* ==================== DEMANDES À DOMICILE ==================== */

export function canalEnvoi() {
  if (lisActif()) return 'lis';
  if (/^https:\/\//.test(CONFIG.envoi.sheetsUrl || '')) return 'sheets';
  return 'whatsapp';
}

export function sourceClient() {
  if (window.Capacitor && typeof window.Capacitor.getPlatform === 'function') return 'app-' + window.Capacitor.getPlatform();
  if (document.referrer && document.referrer.startsWith('android-app://')) return 'app-android';
  if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return 'pwa';
  return 'web';
}

// d = objet « demande » (format du contrat LIS, voir docs/INTEGRATION-LIS.md)
export async function envoyerDemande(d) {
  const canal = canalEnvoi();
  if (canal === 'lis') {
    const r = await appelLIS('/public/demandes-domicile', { methode: 'POST', corps: d, entetes: { 'Idempotency-Key': d.reference } });
    return {
      canal: 'lis',
      reference: (r && r.reference) || d.reference,
      statut: (r && r.statut) || 'recue',
      jetonDemande: (r && r.jetonDemande) || null,
      jetonSuivi: (r && r.jetonSuivi) || null
    };
  }
  if (canal === 'sheets') {
    await fetch(CONFIG.envoi.sheetsUrl, {
      method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        reference: d.reference, nom: d.patient.nomComplet, tel: d.patient.telephone, adresse: d.adresse.texte,
        date: d.rendezVous.date, creneau: d.rendezVous.creneau ? d.rendezVous.creneau.debut + '-' + d.rendezVous.creneau.fin : '',
        gps: d.adresse.gps ? lienCarte(d.adresse.gps) : '', analyses: d.analyses.map(a => a.libelle).join(', '),
        deplacement: d.tarif.fraisDomicile, total: d.tarif.total, notes: d.notes, langue: d.langue
      })
    });
    return { canal: 'sheets', reference: d.reference, statut: 'envoyee' };
  }
  return { canal: 'whatsapp', reference: d.reference, statut: 'whatsapp' };
}

// Statut d'une demande (LIS uniquement). Le jeton reçu à l'envoi prouve que c'est bien le demandeur.
export async function statutDemande(reference, jetonDemande) {
  if (!lisActif() || !jetonDemande) return null;
  const r = await appelLIS('/public/demandes-domicile/' + encodeURIComponent(reference), { entetes: { 'X-Jeton-Demande': jetonDemande } });
  return r && r.statut ? r : null;
}

/* ===================== WHATSAPP / LIENS ===================== */

const JOURS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const PEC_FR = { amo: 'AMO', mutuelle_privee: 'Assurance / mutuelle privée', autre: 'Autre' };
export const montant = v => (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '').replace('.', ',');
export const dateCourte = iso => { const [y, m, j] = String(iso).split('-'); return `${j}/${m}/${y}`; };
function dateLongueFr(iso) {
  const [y, m, j] = iso.split('-').map(Number);
  return JOURS_FR[new Date(Date.UTC(y, m - 1, j)).getUTCDay()] + ' ' + dateCourte(iso);
}
export const lienCarte = g => `https://maps.google.com/?q=${g.lat.toFixed(6)},${g.lng.toFixed(6)}`;

// Message reçu par le laboratoire (toujours en français, la langue du patient est indiquée)
export function messageWhatsAppDemande(d) {
  const L = ['Bonjour ZaidiLab 👋', '', '*Demande de prélèvement à domicile*', '🔖 Réf. ' + d.reference,
    '👤 ' + d.patient.nomComplet, '📞 ' + d.patient.telephone, '🏠 ' + d.adresse.texte];
  if (d.adresse.gps) L.push('📍 ' + lienCarte(d.adresse.gps));
  const c = d.rendezVous.creneau;
  L.push('📅 ' + dateLongueFr(d.rendezVous.date) + (c ? ` · ${c.debut} – ${c.fin}` : ' · créneau à convenir'));
  if (d.analyses.length) {
    L.push('', `🔬 Analyses (${d.analyses.length}) :`);
    d.analyses.forEach(a => L.push('• ' + a.libelle + (a.aJeun ? ' (à jeun)' : '')));
    if (d.analyses.some(a => a.aJeun)) L.push('🍽️ À jeun requis pour certaines analyses');
  } else {
    L.push('', '🔬 Analyses : à préciser (ordonnance / notes)');
  }
  L.push('🚗 Service à domicile : ' + montant(d.tarif.fraisDomicile) + ' MAD');
  if (d.tarif.afficher) {
    L.push('💰 Total estimé : ' + montant(d.tarif.total) + ' MAD (tarif non conventionné' + (d.tarif.incomplet ? ', hors analyses à prix sur demande' : '') + ')');
  }
  const p = d.patient, det = [];
  if (p.dateNaissance) det.push('🎂 Naissance : ' + dateCourte(p.dateNaissance));
  if (p.sexe) det.push('Sexe : ' + p.sexe);
  if (det.length) L.push('', det.join(' · '));
  if (d.priseEnCharge && d.priseEnCharge !== 'aucune') L.push('🛡️ Prise en charge : ' + (PEC_FR[d.priseEnCharge] || d.priseEnCharge));
  if (d.ordonnance) L.push('📎 Ordonnance : j’envoie la photo juste après ce message');
  if (d.notes) L.push('', '📝 ' + d.notes);
  L.push('', `(Langue du patient : ${d.langue.toUpperCase()})`);
  return L.join('\n');
}

export const lienWhatsApp = texte => 'https://wa.me/' + CONFIG.labo.whatsapp + (texte ? '?text=' + encodeURIComponent(texte) : '');

export function lienEmailDemande(d) {
  return 'mailto:' + CONFIG.labo.email + '?subject=' + encodeURIComponent('Demande de prélèvement ' + d.reference + ' - ' + d.patient.nomComplet)
    + '&body=' + encodeURIComponent(messageWhatsAppDemande(d).replace(/\*/g, ''));
}

// Ouvre WhatsApp / un lien externe. Doit être appelé directement dans le clic (sinon bloqué sur iPhone).
export function ouvrirExterne(url) {
  try {
    const w = window.open(url, '_blank');
    if (w) { try { w.opener = null; } catch (e) { /* ignoré */ } } else location.href = url;
  } catch (e) { location.href = url; }
}

/* ================== CHARGEMENT DE SCRIPTS ================== */

export function chargerScript(src) {
  return new Promise(ok => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement('script');
    s.src = src; s.onload = () => ok(); s.onerror = () => ok();
    document.head.appendChild(s);
  });
}
export function chargerCss(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = href;
  document.head.appendChild(l);
}

let promesseFirebase = null;
export function firebasePret() {
  if (promesseFirebase) return promesseFirebase;
  promesseFirebase = (async () => {
    await chargerScript('assets/vendor/firebase/firebase-app-compat.js');
    await chargerScript('assets/vendor/firebase/firebase-database-compat.js');
    await chargerScript('firebase-config.js');
    try {
      /* global firebaseConfig */
      const cfg = (typeof firebaseConfig !== 'undefined') ? firebaseConfig : null;
      if (!cfg || !window.firebase) return null;
      const app = window.firebase.apps.length ? window.firebase.app() : window.firebase.initializeApp(cfg);
      return window.firebase.database(app);
    } catch (e) { return null; }
  })();
  return promesseFirebase;
}

/* ===================== SUIVI DU PRÉLEVEUR ===================== */

function normaliserPosition(d) {
  if (!d) return { etat: 'inactif' };
  const maj = typeof d.majA === 'string' ? Date.parse(d.majA) : (d.updatedAt || d.majA || 0);
  const actif = (d.active ?? d.actif) && typeof d.lat === 'number' && typeof d.lng === 'number'
    && maj && (Date.now() - maj) <= CONFIG.suivi.perimeMs;
  return actif
    ? { etat: 'actif', lat: d.lat, lng: d.lng, precision: d.accuracy ?? d.precision ?? null, majA: maj }
    : { etat: 'inactif' };
}

export const suiviParCode = () => lisActif() && CONFIG.lis.suiviDistant;

// Abonnement à la position. Renvoie une fonction pour arrêter l'abonnement.
export function suivre(rappel, { jetonSuivi } = {}) {
  if (suiviParCode()) {
    if (!jetonSuivi) { rappel({ etat: 'sans-code' }); return () => {}; }
    let fini = false, minuterie = null;
    const tour = async () => {
      try {
        const r = await appelLIS('/public/suivi/' + encodeURIComponent(jetonSuivi));
        if (!fini) rappel(normaliserPosition(r));
      } catch (e) {
        if (!fini) rappel({ etat: e.statut === 404 ? 'inactif' : 'erreur' });
      }
      if (!fini) minuterie = setTimeout(tour, CONFIG.suivi.intervalleLisMs);
    };
    tour();
    return () => { fini = true; clearTimeout(minuterie); };
  }
  let ref = null, ecouteur = null, arrete = false;
  firebasePret().then(db => {
    if (arrete) return;
    if (!db) { rappel({ etat: 'erreur' }); return; }
    ref = db.ref(CONFIG.suivi.cheminFirebase);
    ecouteur = ref.on('value', s => rappel(normaliserPosition(s.val())), () => rappel({ etat: 'erreur' }));
  });
  return () => { arrete = true; if (ref && ecouteur) ref.off('value', ecouteur); };
}

/* ======================== PRÉLEVEUR ======================== */

const lireSession = () => { try { return JSON.parse(sessionStorage.getItem('zl_lis_session') || 'null'); } catch (e) { return null; } };

export const preleveur = {
  mode: () => (lisActif() && CONFIG.lis.connexionPreleveur) ? 'lis' : 'pin',
  session: lireSession,
  estConnecte() {
    if (this.mode() === 'lis') {
      const s = lireSession();
      return !!(s && s.jeton && (!s.expireA || Date.parse(s.expireA) > Date.now()));
    }
    try { return localStorage.getItem('zl_preleveur_ok') === '1'; } catch (e) { return false; }
  },
  async connexion({ pin, identifiant, motDePasse }) {
    if (this.mode() === 'lis') {
      const r = await appelLIS('/auth/preleveur/connexion', { methode: 'POST', corps: { identifiant, motDePasse } });
      if (!r || !r.jeton) throw new ErreurLIS('Réponse invalide', 0);
      sessionStorage.setItem('zl_lis_session', JSON.stringify({ jeton: r.jeton, nom: r.nom || identifiant, expireA: r.expireA || null }));
      return true;
    }
    // Mode actuel : simple code PIN (firebase-config.js). Ne protège pas la base Firebase elle-même.
    await firebasePret();
    /* global PRELEVEUR_PIN */
    const code = (typeof PRELEVEUR_PIN !== 'undefined') ? String(PRELEVEUR_PIN) : null;
    if (code && pin === code) { try { localStorage.setItem('zl_preleveur_ok', '1'); } catch (e) { /* ignoré */ } return true; }
    return false;
  },
  deconnexion() {
    try { sessionStorage.removeItem('zl_lis_session'); localStorage.removeItem('zl_preleveur_ok'); } catch (e) { /* ignoré */ }
  },
  async tournee() {
    if (this.mode() !== 'lis') return null;
    const r = await appelLIS('/preleveur/tournee', { jeton: (lireSession() || {}).jeton });
    return Array.isArray(r) ? r : ((r && r.visites) || []);
  },
  async statutVisite(id, statut) {
    return appelLIS('/preleveur/visites/' + encodeURIComponent(id) + '/statut', { methode: 'POST', jeton: (lireSession() || {}).jeton, corps: { statut } });
  }
};

let surveillanceWeb = null, surveillanceNative = null, dernierEnvoiLis = 0;
const pluginGpsNatif = () => window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.BackgroundGeolocation;
export const tourneeEnCours = () => surveillanceWeb !== null || surveillanceNative !== null;

// Démarre la diffusion de la position. surErreur('gps' | 'reseau' | 'session')
export async function demarrerTournee(surErreur, texteNotification) {
  const lis = preleveur.mode() === 'lis';
  const db = lis ? null : await firebasePret();
  if (!lis && !db) throw new Error('reseau');

  const envoyer = async (lat, lng, precision) => {
    if (lis) {
      const t = Date.now();
      if (t - dernierEnvoiLis < 15000) return;            // une position toutes les 15 s suffit
      dernierEnvoiLis = t;
      try {
        await appelLIS('/preleveur/positions', { methode: 'POST', jeton: (lireSession() || {}).jeton, corps: { lat, lng, precision: precision || null, horodatage: new Date().toISOString() } });
      } catch (e) { surErreur(e.statut === 401 ? 'session' : 'reseau'); }
    } else {
      db.ref(CONFIG.suivi.cheminFirebase).set({ lat, lng, accuracy: precision || 0, active: true, updatedAt: Date.now() });
    }
  };

  const BG = pluginGpsNatif();
  if (BG) {   // application iPhone (Capacitor) : GPS conservé écran verrouillé
    surveillanceNative = await BG.addWatcher(
      { backgroundTitle: 'ZaidiLab', backgroundMessage: texteNotification || '', requestPermissions: true, stale: false, distanceFilter: 15 },
      (loc, err) => { if (err) { surErreur('gps'); return; } if (loc) envoyer(loc.latitude, loc.longitude, loc.accuracy); }
    );
    return;
  }
  if (!navigator.geolocation) throw new Error('gps');
  surveillanceWeb = navigator.geolocation.watchPosition(
    p => envoyer(p.coords.latitude, p.coords.longitude, p.coords.accuracy),
    () => surErreur('gps'),
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
  );
}

export async function arreterTournee() {
  const BG = pluginGpsNatif();
  if (BG && surveillanceNative) { try { await BG.removeWatcher({ id: surveillanceNative }); } catch (e) { /* ignoré */ } }
  surveillanceNative = null;
  if (surveillanceWeb !== null) { navigator.geolocation.clearWatch(surveillanceWeb); surveillanceWeb = null; }
  if (preleveur.mode() === 'lis') {
    try { await appelLIS('/preleveur/tournee/fin', { methode: 'POST', jeton: (lireSession() || {}).jeton }); } catch (e) { /* ignoré */ }
  } else {
    const db = await firebasePret();
    if (db) db.ref(CONFIG.suivi.cheminFirebase).update({ active: false });
  }
}

/* ======================== ASSISTANT ======================== */

export async function demanderAssistant(messages, langue) {
  if (!CONFIG.assistantProxy) return '';
  try {
    const r = await fetch(CONFIG.assistantProxy, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, lang: langue }) });
    const j = await r.json();
    return (j && j.reply) || '';
  } catch (e) { return ''; }
}
