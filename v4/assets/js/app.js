/* ============================================================
   ZaidiLab — INTERFACE DE L'APPLICATION
   Affichage et interactions uniquement. Les réglages sont dans
   config.js, les analyses dans catalogue.js, les textes dans
   i18n.js et tous les échanges extérieurs dans api.js.
   ============================================================ */
import { CONFIG, VERSION } from './config.js';
import { CATEGORIES, ANALYSES, ANCIEN_ORDRE } from './catalogue.js';
import { TR, DISC_ICONS } from './i18n.js';
import * as api from './api.js';

/* ------------------------- utilitaires ------------------------- */
const $ = id => document.getElementById(id);
const val = id => ($(id) && $(id).value || '').trim();
const pause = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[ً-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[’'`´\-_/.,:;()+]/g, ' ').replace(/\s+/g, ' ').trim();
const arrondi = v => Math.round(v * 100) / 100;

const store = {
  get(k, def) { try { const v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou bloqué */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignoré */ } }
};

/* ---------------------------- état ---------------------------- */
const S = {
  lang: 'fr', page: '', cat: 'all',
  catalogue: [], parCode: new Map(),
  panier: new Set(), creneau: '', gps: null,
  occupe: false, occupeChat: false, hist: [],
  arretSuivi: null, carte: null, marqueur: null, minuterieSuivi: null,
  derniereDemande: null, dernierResultat: null, avaitControleur: false
};
const T = () => TR[S.lang];

/* ------------------------ heure du labo ------------------------ */
const minutes = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
function maintenantLabo() {
  const p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.labo.fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
    .formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  const jours = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { iso: `${p.year}-${p.month}-${p.day}`, jour: jours[p.weekday], min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
const estWeekend = j => j === 0 || j === 6;
const horairesDuJour = j => CONFIG.horaires[estWeekend(j) ? 'weekend' : 'semaine'];
const jourSemaine = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const ajouterJours = (iso, k) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + k)).toISOString().slice(0, 10); };
function dateLocale(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  try { return new Intl.DateTimeFormat(T().loc, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d))); }
  catch (e) { return api.dateCourte(iso); }
}

/* ------------------------- prix / textes ------------------------- */
function prixHtml(v) {
  if (v == null) return `<span class="price muted">${esc(T().p_req)}</span>`;
  return S.lang === 'ar'
    ? `<span class="price"><bdi>${api.montant(v)}</bdi> ${esc(T().cur)}</span>`
    : `<span class="price ltr">${api.montant(v)} ${esc(T().cur)}</span>`;
}
function message(id, texte) { const m = $(id); if (!m) return; m.textContent = texte || ''; m.className = texte ? 'msg err' : 'msg'; }

/* ============================ LANGUE ============================ */
function langueInitiale() {
  let l = null;
  try { l = localStorage.getItem('zl_lang'); } catch (e) { /* ignoré */ }
  if (l && TR[l]) return l;
  const nav = (navigator.language || 'fr').slice(0, 2);
  return TR[nav] ? nav : 'fr';
}
function appliquerLangue(l) {
  if (!TR[l]) l = 'fr';
  S.lang = l;
  try { localStorage.setItem('zl_lang', l); } catch (e) { /* ignoré */ }
  const t = T();
  document.documentElement.lang = l;
  document.documentElement.dir = t.dir;
  document.title = t.title;
  document.querySelectorAll('[data-lang]').forEach(b => { const on = b.dataset.lang === l; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('[data-i]').forEach(e => { const v = t[e.dataset.i]; if (typeof v === 'string') e.textContent = v; });
  document.querySelectorAll('[data-ph]').forEach(e => { const v = t[e.dataset.ph]; if (typeof v === 'string') e.placeholder = v; });
  document.querySelectorAll('[data-al]').forEach(e => { const v = t[e.dataset.al]; if (typeof v === 'string') e.setAttribute('aria-label', v); });
  $('gps-t').textContent = S.gps ? t.gps_ok : t.gps;
  toutAfficher();
}
function toutAfficher() {
  afficherAccueil();
  afficherCategories();
  afficherAnalyses();
  afficherCreneaux();
  afficherPanier();
  afficherGuide();
  initChat();
  afficherMesDemandes();
  if (!$('req-done').hidden && S.derniereDemande && S.dernierResultat) afficherConfirmation(S.derniereDemande, S.dernierResultat);
  if ($('pr-st')) etatPreleveur(api.tourneeEnCours());
  majPastille();
}

/* ============================ PAGES ============================ */
const PAGES = ['home', 'tests', 'request', 'results', 'guide', 'ai', 'track', 'prel'];
const segmentsHash = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
const pageDuHash = () => { const p = segmentsHash()[0]; return PAGES.includes(p) ? p : 'home'; };

function aller(p) {
  if (!PAGES.includes(p)) p = 'home';
  if (location.hash !== '#' + p) history.pushState(null, '', '#' + p);
  afficherPage(p);
}
function afficherPage(p) {
  const avant = S.page;
  S.page = p;
  document.querySelectorAll('.page').forEach(e => e.classList.toggle('on', e.id === 'p-' + p));
  document.querySelectorAll('.nav button').forEach(b => {
    const on = b.dataset.go === p;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  if (avant === 'track' && p !== 'track') arreterSuiviPage();
  if (p === 'request') afficherDemande();
  if (p === 'results') preRemplirResultats();
  if (p === 'track') ouvrirSuivi();
  if (p === 'prel') ouvrirPreleveur();
  majPastille();
  if (avant && avant !== p) {
    const h = document.querySelector('#p-' + p + ' h2');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
}

/* ============================ ACCUEIL ============================ */
function afficherAccueil() {
  const t = T();
  $('discs').innerHTML = t.dn.map((n, i) => `<div class="disc"><i aria-hidden="true">${DISC_ICONS[i]}</i>${esc(n)}</div>`).join('');
  $('steps').innerHTML = t.st.map((s, i) => `<div class="step"><div class="n" aria-hidden="true">${i + 1}</div><div><b>${esc(s[0])}</b><span>${esc(s[1])}</span></div></div>`).join('');
  $('h-wk').textContent = `${CONFIG.horaires.semaine.ouverture} – ${CONFIG.horaires.semaine.fermeture}`;
  $('h-we').textContent = `${CONFIG.horaires.weekend.ouverture} – ${CONFIG.horaires.weekend.fermeture}`;
  afficherStatut();
}
function afficherStatut() {
  const t = T(), n = maintenantLabo(), h = horairesDuJour(n.jour);
  const o = minutes(h.ouverture), f = minutes(h.fermeture), ouvert = n.min >= o && n.min < f;
  $('dot').classList.toggle('off', !ouvert);
  $('stat').textContent = ouvert ? `${t.open} · ${t.until} ${h.fermeture}`
    : n.min < o ? `${t.closed} · ${t.opens} ${h.ouverture}`
      : `${t.closed} · ${t.opens_t} ${horairesDuJour((n.jour + 1) % 7).ouverture}`;
}
function afficherContacts() {
  const L = CONFIG.labo;
  document.querySelectorAll('[data-tel="appel"]').forEach(a => { a.href = 'tel:' + L.appel; });
  document.querySelectorAll('[data-lien="carte"]').forEach(a => { a.href = L.carte; });
  $('contacts').innerHTML = `☎️ ${L.fixes.map(f => `<a class="ltr" href="tel:${esc(f.replace(/\s/g, ''))}">${esc(f)}</a>`).join(' · ')}<br>`
    + `✉️ <a class="ltr" href="mailto:${esc(L.email)}">${esc(L.email)}</a> · 🌐 <a class="ltr" href="https://${esc(L.site)}" target="_blank" rel="noopener">${esc(L.site)}</a>`;
}

/* =========================== CATALOGUE =========================== */
function preparerCatalogue(liste) {
  const nomsCat = c => ['fr', 'es', 'ar'].map(l => TR[l].cats[c] || '').join(' ');
  liste.forEach(a => {
    a._nom = norm(a.nom);
    a._hay = norm([a.nom, a.code, a.syn || '', nomsCat(a.cat)].join(' '));
  });
  S.catalogue = liste;
  S.parCode = new Map(liste.map(a => [a.code, a]));
  for (const c of [...S.panier]) if (!S.parCode.has(c)) S.panier.delete(c);
}
function migrerPanier() {
  let codes = store.get('zl_panier', null);
  if (!Array.isArray(codes)) {
    const ancien = store.get('zl_cart2', []);   // v3 : positions dans l'ancienne liste
    codes = Array.isArray(ancien) ? ancien.map(i => ANCIEN_ORDRE[i]).filter(Boolean) : [];
    store.del('zl_cart2');
    store.set('zl_panier', codes);
  }
  S.panier = new Set(codes);
}
const sauverPanier = () => store.set('zl_panier', [...S.panier]);

function afficherCategories() {
  const t = T();
  $('cats').innerHTML = ['all', ...Object.keys(CATEGORIES)].map(x => {
    const on = x === S.cat;
    return `<button type="button" class="${on ? 'on' : ''}" data-act="cat" data-arg="${x}" aria-pressed="${on}">${x === 'all' ? esc(t.all) : CATEGORIES[x] + ' ' + esc(t.cats[x])}</button>`;
  }).join('');
}
function filtrer() {
  const q = norm($('q').value), mots = q ? q.split(' ') : [];
  const liste = S.catalogue.filter(a => (S.cat === 'all' || a.cat === S.cat) && mots.every(m => a._hay.includes(m)));
  const score = a => (q && a._nom.startsWith(q) ? 4 : 0) + (q && a._nom.includes(q) ? 2 : 0) + (a.pop ? 1 : 0);
  return liste.map((a, i) => [a, i]).sort((x, y) => score(y[0]) - score(x[0]) || x[1] - y[1]).map(x => x[0]);
}
function ligneAnalyse(a) {
  const t = T(), sel = S.panier.has(a.code);
  return `<div class="test${sel ? ' sel' : ''}"><div class="ic" aria-hidden="true">${CATEGORIES[a.cat] || '🧪'}</div>`
    + `<div class="in"><b>${esc(a.nom)}${a.pop ? ' <span aria-hidden="true">⭐</span>' : ''}</b>`
    + `<small>${esc(t.cats[a.cat] || '')}${a.jeun ? ` · <span class="tag">🍽️ ${esc(t.fast)}</span>` : ''}</small></div>`
    + (CONFIG.tarifs.afficher && CONFIG.tarifs.prixUnitaires !== false ? prixHtml(a.prix) : '')
    + `<button type="button" class="add" data-act="tog" data-arg="${esc(a.code)}" aria-pressed="${sel}" aria-label="${esc((sel ? t.rem_l : t.add_l)(a.nom))}">${sel ? '✓' : '+'}</button></div>`;
}
function afficherAnalyses() {
  const liste = filtrer();
  $('count').textContent = T().count(liste.length);
  $('list').innerHTML = liste.length ? liste.map(ligneAnalyse).join('') : `<p class="s empty">${esc(T().none)}</p>`;
}
function basculer(code) {
  if (!S.parCode.has(code)) return;
  if (S.panier.has(code)) S.panier.delete(code); else S.panier.add(code);
  sauverPanier();
  const btn = document.querySelector(`#list .add[data-arg="${code}"]`);
  if (btn) {
    const sel = S.panier.has(code), a = S.parCode.get(code);
    btn.closest('.test').classList.toggle('sel', sel);
    btn.textContent = sel ? '✓' : '+';
    btn.setAttribute('aria-pressed', String(sel));
    btn.setAttribute('aria-label', (sel ? T().rem_l : T().add_l)(a.nom));
  }
  if (!$('req-done').hidden) nouvelleDemande(false);
  afficherPanier();
  majPastille();
}
function calculer() {
  const items = [...S.panier].map(c => S.parCode.get(c)).filter(Boolean);
  const sousTotal = items.reduce((s, a) => s + (a.prix || 0), 0), frais = CONFIG.domicile.frais;
  return { items, sousTotal, frais, total: sousTotal + frais, incomplet: items.some(a => a.prix == null), jeun: items.some(a => a.jeun) };
}
function majPastille() {
  const n = S.panier.size;
  $('pill').classList.toggle('on', n > 0 && S.page === 'tests');
  if (n) $('pill-t').textContent = T().pill(n) + (CONFIG.tarifs.afficher ? ` · ${api.montant(calculer().sousTotal)} ${T().cur}` : '');
}

/* ===================== DEMANDE À DOMICILE ===================== */
function creneauxPour(iso) {
  let liste = CONFIG.domicile.creneaux[estWeekend(jourSemaine(iso)) ? 'weekend' : 'semaine'];
  const n = maintenantLabo();
  if (iso === n.iso) liste = liste.filter(s => minutes(s.split('-')[1]) - CONFIG.domicile.margeMinutes > n.min);
  return liste;
}
function preparerDate() {
  const d = $('f-date'), auj = maintenantLabo().iso;
  d.min = auj;
  d.max = ajouterJours(auj, CONFIG.domicile.joursMax);
  if (!d.value || d.value < auj) d.value = creneauxPour(auj).length ? auj : ajouterJours(auj, 1);
}
function afficherCreneaux() {
  const iso = $('f-date').value, liste = iso ? creneauxPour(iso) : [];
  if (!liste.includes(S.creneau)) S.creneau = '';
  $('slots').innerHTML = liste.map(s => {
    const [a, b] = s.split('-'), on = s === S.creneau;
    return `<button type="button" role="radio" aria-checked="${on}" class="slot${on ? ' on' : ''}" data-act="slot" data-arg="${s}"><span class="ltr">${a} – ${b}</span></button>`;
  }).join('');
  $('slots-empty').hidden = !(iso && !liste.length);
}
function afficherPanier() {
  const c = calculer(), t = T();
  $('cartbox').innerHTML = c.items.length
    ? c.items.map(a => `<div class="mini"><span>${esc(a.nom)}${a.jeun ? ' <span class="tag" aria-hidden="true">🍽️</span>' : ''}${CONFIG.tarifs.afficher && CONFIG.tarifs.prixUnitaires !== false ? ' · ' + prixHtml(a.prix) : ''}</span>`
      + `<button type="button" data-act="tog" data-arg="${esc(a.code)}" aria-label="${esc(t.rem_l(a.nom))}">✕</button></div>`).join('')
    : `<p class="s">${esc(t.cartempty)}</p>`;
  $('jeun-note').hidden = !c.jeun;
  afficherRecap();
}
function afficherRecap() {
  const c = calculer(), t = T(), iso = $('f-date').value;
  const rdv = iso ? `${esc(dateLocale(iso))} · ${S.creneau ? `<span class="ltr">${esc(S.creneau.replace('-', ' – '))}</span>` : esc(t.rc_any)}` : '—';
  let h = `<div class="rc"><span>${esc(t.rc_rdv)}</span><b>${rdv}</b></div>`;
  h += `<div class="rc"><span>${esc(t.rc_an(c.items.length))}</span><b>${CONFIG.tarifs.afficher ? prixHtml(arrondi(c.sousTotal)) : ''}</b></div>`;
  h += `<div class="rc"><span>${esc(t.fee)}</span><b>${prixHtml(c.frais)}</b></div>`;
  if (CONFIG.tarifs.afficher) h += `<div class="tot"><span>${esc(t.total)}</span>${prixHtml(arrondi(c.total))}</div>`;
  h += `<p class="s small">${esc(CONFIG.tarifs.afficher ? t.tnote : t.pnote)}${c.incomplet ? ' ' + esc(t.rc_inc) : ''}</p>`;
  $('recap').innerHTML = h;
  const canal = api.canalEnvoi();
  $('send-hint').textContent = canal === 'lis' ? t.hint_lis : canal === 'sheets' ? t.hint_sheets : t.hint_wa;
}
function afficherDemande() {
  preparerDate();
  afficherCreneaux();
  afficherPanier();
  afficherMesDemandes();
}

const chiffresLatins = s => String(s).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0);
function normTel(brut) {
  let s = chiffresLatins(brut).replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^\+2120[5-7]\d{8}$/.test(s)) s = '+212' + s.slice(5);
  else if (/^0[5-7]\d{8}$/.test(s)) s = '+212' + s.slice(1);
  else if (/^212[5-7]\d{8}$/.test(s)) s = '+' + s;
  else if (/^[5-7]\d{8}$/.test(s)) s = '+212' + s;
  return s;
}
const telValide = s => s.startsWith('+212') ? /^\+212[5-7]\d{8}$/.test(s) : /^\+?\d{9,15}$/.test(s);

function nouvelleReference() {
  const alpha = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', r = new Uint8Array(4);
  crypto.getRandomValues(r);
  return 'ZL-' + maintenantLabo().iso.slice(2).replace(/-/g, '') + '-' + [...r].map(x => alpha[x % alpha.length]).join('');
}
function construireDemande() {
  const c = calculer(), [debut, fin] = S.creneau ? S.creneau.split('-') : [];
  return {
    version: 1,
    reference: nouvelleReference(),
    creeLe: new Date().toISOString(),
    source: api.sourceClient(),
    versionApp: VERSION,
    langue: S.lang,
    patient: { nomComplet: val('f-name'), telephone: normTel(val('f-phone')), dateNaissance: $('f-dob').value || null, sexe: $('f-sex').value || null },
    adresse: { texte: val('f-addr'), ville: 'Tanger', gps: S.gps },
    rendezVous: { date: $('f-date').value, creneau: S.creneau ? { debut, fin } : null },
    analyses: c.items.map(a => ({ code: a.code, libelle: a.nom, prix: a.prix, aJeun: !!a.jeun, codeLis: a.lis || null })),
    tarif: { devise: 'MAD', type: CONFIG.tarifs.type, sousTotal: arrondi(c.sousTotal), fraisDomicile: c.frais, total: arrondi(c.total), incomplet: c.incomplet, afficher: CONFIG.tarifs.afficher },
    priseEnCharge: $('f-cov').value || 'aucune',
    ordonnance: $('f-ordo').checked,
    notes: val('f-notes'),
    consentement: { accepte: true, le: new Date().toISOString(), texte: T().f_consent }
  };
}
function valider() {
  const t = T(), erreurs = [];
  const champ = (id, ok, msg) => {
    const el = $(id);
    el.classList.toggle('bad', !ok);
    if (ok) el.removeAttribute('aria-invalid'); else { el.setAttribute('aria-invalid', 'true'); erreurs.push([el, msg]); }
  };
  champ('f-date', (() => { const v = $('f-date').value; return !!v && v >= maintenantLabo().iso && v <= $('f-date').max; })(), t.e_date);
  champ('f-name', val('f-name').length >= 2, t.e_name);
  champ('f-phone', telValide(normTel(val('f-phone'))), t.e_phone);
  champ('f-addr', val('f-addr').length >= 4, t.e_addr);
  const accord = $('f-consent').checked;
  $('consent-box').classList.toggle('bad', !accord);
  if (!accord) erreurs.push([$('f-consent'), t.e_consent]);
  return erreurs;
}
function memoriserCoordonnees() {
  if ($('f-remember').checked) store.set('zl_coord', { nom: val('f-name'), tel: val('f-phone'), adresse: val('f-addr') });
  else store.del('zl_coord');
}
function restaurerCoordonnees() {
  const c = store.get('zl_coord', null);
  if (!c) return;
  if (!val('f-name')) $('f-name').value = c.nom || '';
  if (!val('f-phone')) $('f-phone').value = c.tel || '';
  if (!val('f-addr')) $('f-addr').value = c.adresse || '';
}
function envoyerDemande() {
  if (S.occupe) return;
  const erreurs = valider();
  if (erreurs.length) {
    message('rmsg', erreurs[0][1]);
    erreurs[0][0].focus({ preventScroll: true });
    erreurs[0][0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  message('rmsg', '');
  const d = construireDemande();
  S.derniereDemande = d;
  memoriserCoordonnees();
  if (api.canalEnvoi() === 'whatsapp') {
    // ouverture immédiate, dans le geste de l'utilisateur (sinon bloquée sur iPhone)
    api.ouvrirExterne(api.lienWhatsApp(api.messageWhatsAppDemande(d)));
    demandeTerminee(d, { canal: 'whatsapp', reference: d.reference, statut: 'whatsapp' });
    return;
  }
  envoyerEnLigne(d);
}
async function envoyerEnLigne(d) {
  S.occupe = true;
  const b = $('sendbtn'), lbl = b.querySelector('span');
  b.disabled = true; b.setAttribute('aria-busy', 'true'); lbl.textContent = T().sending;
  try {
    demandeTerminee(d, await api.envoyerDemande(d));
  } catch (e) {
    if (CONFIG.lis.secoursWhatsApp) {
      const m = $('rmsg');
      m.innerHTML = `${esc(T().e_lis)}<button type="button" class="btn btn-wa full" data-act="send-wa">💬 ${esc(T().e_send_wa)}</button>`;
      m.className = 'msg err';
    } else message('rmsg', T().pr_noconn);
  } finally {
    S.occupe = false; b.disabled = false; b.removeAttribute('aria-busy'); lbl.textContent = T().f_send;
  }
}
function envoyerParWhatsApp() {   // secours, ou réouverture de WhatsApp après une demande
  const d = S.derniereDemande;
  if (!d) { api.ouvrirExterne(api.lienWhatsApp('')); return; }
  api.ouvrirExterne(api.lienWhatsApp(api.messageWhatsAppDemande(d)));
  if ($('req-done').hidden) demandeTerminee(d, { canal: 'whatsapp', reference: d.reference, statut: 'whatsapp' });
}
function demandeTerminee(d, r) {
  enregistrerDemande(d, r);
  S.panier.clear(); sauverPanier(); afficherAnalyses(); majPastille();
  S.dernierResultat = r;
  afficherConfirmation(d, r);
  window.scrollTo(0, 0);
  $('done-t').focus({ preventScroll: true });
  afficherMesDemandes();
}
function afficherConfirmation(d, r) {
  const t = T(), wa = r.canal === 'whatsapp', box = $('req-done');
  $('req-form').hidden = true;
  box.hidden = false;
  box.innerHTML = `<div class="big" aria-hidden="true">${wa ? '📲' : '✅'}</div>`
    + `<h3 tabindex="-1" id="done-t">${esc(wa ? t.d_wa_t : t.d_ok_t)}</h3>`
    + `<p class="ref">${esc(t.d_ref)} : <b class="ltr">${esc(r.reference)}</b></p>`
    + `<p class="s">${esc(wa ? t.d_wa_s : t.d_ok_s)}</p>`
    + (d.ordonnance && wa ? `<p class="note">📎 ${esc(t.d_ordo)}</p>` : '')
    + (r.canal === 'lis' ? '' : `<button type="button" class="btn btn-wa full" data-act="send-wa">💬 ${esc(wa ? t.d_wa_b : t.ok_wa)}</button>`)
    + (r.jetonSuivi ? `<button type="button" class="btn btn-t full" data-go="track">🛵 ${esc(t.d_track)}</button>` : '')
    + `<a class="btn btn-l full" href="tel:${esc(CONFIG.labo.fixeConfirmation)}">📞 ${esc(t.ok_call)}</a>`
    + (r.canal === 'lis' ? '' : `<a class="btn btn-l full" href="${esc(api.lienEmailDemande(d))}">✉️ ${esc(t.ok_mail)}</a>`)
    + `<button type="button" class="btn btn-n full" data-act="new">➕ ${esc(t.d_new)}</button>`;
}
function nouvelleDemande(versHaut = true) {
  $('req-done').hidden = true;
  $('req-form').hidden = false;
  ['f-notes', 'f-dob'].forEach(id => { $(id).value = ''; });
  $('f-sex').value = ''; $('f-cov').value = 'aucune';
  $('f-ordo').checked = false; $('f-consent').checked = false;
  S.creneau = ''; S.gps = null; $('gps').classList.remove('ok'); $('gps-t').textContent = T().gps;
  restaurerCoordonnees();
  afficherDemande();
  if (versHaut) window.scrollTo(0, 0);
}
function lireGPS() {
  if (!navigator.geolocation) { $('gps-t').textContent = T().gps_ko; return; }
  $('gps-t').textContent = T().gps_w;
  navigator.geolocation.getCurrentPosition(p => {
    S.gps = { lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)), precision: Math.round(p.coords.accuracy || 0) };
    $('gps').classList.add('ok'); $('gps-t').textContent = T().gps_ok;
  }, () => { $('gps-t').textContent = T().gps_ko; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}

/* ------------------------- mes demandes ------------------------- */
function enregistrerDemande(d, r) {
  const h = store.get('zl_demandes', []).filter(x => x.reference !== d.reference);
  h.unshift({
    reference: r.reference || d.reference, creeLe: d.creeLe, date: d.rendezVous.date, creneau: d.rendezVous.creneau,
    analyses: d.analyses.map(a => a.code), canal: r.canal, statut: r.statut || r.canal,
    jetonDemande: r.jetonDemande || null, jetonSuivi: r.jetonSuivi || null
  });
  store.set('zl_demandes', h.slice(0, 10));
}
function afficherMesDemandes() {
  const h = store.get('zl_demandes', []), t = T();
  if (!h.length) { $('myreq').innerHTML = ''; return; }
  $('myreq').innerHTML = `<div class="sec"><span aria-hidden="true">🗂️</span><span>${esc(t.my_t)}</span><button type="button" class="link" data-act="clear-my">${esc(t.my_clear)}</button></div>`
    + h.map(x => `<div class="myr"><div><b class="ltr">${esc(x.reference)}</b><small>${esc(dateLocale(x.date))}`
      + `${x.creneau ? ` · <span class="ltr">${esc(x.creneau.debut + ' – ' + x.creneau.fin)}</span>` : ''} · ${esc(t.rc_an(x.analyses.length))}</small></div>`
      + `<span class="st">${esc(t.stt[x.statut] || x.statut)}</span></div>`).join('');
  rafraichirStatuts(h);
}
let statutsLus = false;
async function rafraichirStatuts(h) {
  if (statutsLus || !api.lisActif()) return;
  statutsLus = true;
  const limite = Date.now() - 30 * 864e5;
  let change = false;
  for (const x of h.filter(x => x.jetonDemande && Date.parse(x.creeLe) > limite).slice(0, 3)) {
    try {
      const r = await api.statutDemande(x.reference, x.jetonDemande);
      if (r && r.statut && r.statut !== x.statut) { x.statut = r.statut; change = true; }
    } catch (e) { /* hors ligne : on garde l'ancien statut */ }
  }
  if (change) { store.set('zl_demandes', h); afficherMesDemandes(); }
}
function effacerMesDonnees() {
  if (!window.confirm(T().my_clear_q)) return;
  store.del('zl_demandes'); store.del('zl_coord');
  afficherMesDemandes();
}

/* ============================ RÉSULTATS ============================ */
function preRemplirResultats() {
  const c = store.get('zl_coord', null);
  if (c && !val('r-name')) $('r-name').value = c.nom || '';
}
function demanderResultats() {
  const t = T(), nom = val('r-name'), dob = $('r-dob').value;
  $('r-name').classList.toggle('bad', nom.length < 2);
  $('r-dob').classList.toggle('bad', !dob);
  if (nom.length < 2) { message('r-msg', t.e_name); $('r-name').focus(); return; }
  if (!dob) { message('r-msg', t.e_dob); $('r-dob').focus(); return; }
  message('r-msg', '');
  api.ouvrirExterne(api.lienWhatsApp(t.res_msg(nom, api.dateCourte(dob), val('r-ref'))));
}

/* ============================== GUIDE ============================== */
function afficherGuide() {
  $('acc').innerHTML = T().g.map((g, i) => `<div class="acc" id="ac${i}"><button type="button" class="q" data-act="acc" data-arg="${i}" aria-expanded="false" aria-controls="aa${i}">`
    + `<span class="ei" aria-hidden="true">${g[0]}</span>${esc(g[1])}<span class="ar" aria-hidden="true">▾</span></button>`
    + `<div class="a" id="aa${i}">${esc(g[2])}</div></div>`).join('');
}
function basculerQuestion(i, btn) {
  const el = $('ac' + i), ouvert = !el.classList.contains('open');
  el.classList.toggle('open', ouvert);
  btn.setAttribute('aria-expanded', String(ouvert));
}

/* ============================ ASSISTANT ============================ */
function bulle(texte, cls) {
  const d = document.createElement('div');
  d.className = 'bub ' + cls; d.textContent = texte;
  $('chat').appendChild(d); $('chat').scrollTop = 1e6;
  return d;
}
function initChat() {
  $('chat').innerHTML = ''; S.hist = [];
  bulle(T().a_hello, 'bot');
  $('sug').innerHTML = T().chips.map(c => `<button type="button" data-act="ask" data-arg="${esc(c)}">${esc(c)}</button>`).join('');
}
function reponseLocale(q) {
  const t = T(), K = t.kw, n = norm(q);
  for (const k of Object.keys(K)) {
    if (K[k].some(w => n.includes(norm(w)))) return /^\d+$/.test(k) ? t.g[Number(k)][2] : t.kb[k];
  }
  return t.kb.def;
}
async function demander(texte) {
  const inp = $('ai-in'), q = (texte || inp.value).trim();
  if (!q || S.occupeChat) return;
  inp.value = '';
  bulle(q, 'me'); S.hist.push({ role: 'user', content: q });
  S.occupeChat = true;
  const th = document.createElement('div');
  th.className = 'bub bot typing'; th.setAttribute('aria-hidden', 'true'); th.innerHTML = '<span></span><span></span><span></span>';
  $('chat').appendChild(th); $('chat').scrollTop = 1e6;
  let rep = await api.demanderAssistant(S.hist.slice(-8), S.lang);
  if (!rep) { await pause(400); rep = reponseLocale(q); }
  th.remove(); bulle(rep, 'bot'); S.hist.push({ role: 'assistant', content: rep });
  S.occupeChat = false;
}

/* ======================= SUIVI DU PRÉLEVEUR ======================= */
async function chargerCarte() {
  if (window.L) return;
  api.chargerCss('assets/vendor/leaflet/leaflet.css');
  await api.chargerScript('assets/vendor/leaflet/leaflet.js');
}
function jetonSuiviConnu() {
  const code = segmentsHash()[1];
  if (code) return code;
  const r = store.get('zl_demandes', []).find(x => x.jetonSuivi);
  return r ? r.jetonSuivi : '';
}
function ouvrirSuivi(jeton) {
  arreterSuiviPage();
  const parCode = api.suiviParCode();
  $('trk-code-box').hidden = !parCode;
  if (parCode) {
    jeton = jeton || jetonSuiviConnu();
    $('trk-code').value = jeton || '';
  }
  majSuivi({ etat: 'inactif' });
  S.arretSuivi = api.suivre(majSuivi, { jetonSuivi: jeton });
}
function arreterSuiviPage() {
  if (S.arretSuivi) { S.arretSuivi(); S.arretSuivi = null; }
  clearInterval(S.minuterieSuivi);
}
function majSuivi(p) {
  const t = T(), actif = p.etat === 'actif';
  $('t-idle').hidden = actif;
  $('t-live').hidden = !actif;
  $('t-idle-d').textContent = p.etat === 'erreur' ? t.trk_err : p.etat === 'sans-code' ? t.trk_nocode : t.trk_idle_d;
  clearInterval(S.minuterieSuivi);
  if (!actif) return;
  chargerCarte().then(() => {
    if (!window.L || S.page !== 'track') return;
    if (!S.carte) {
      S.carte = window.L.map('tmap').setView([p.lat, p.lng], 15);
      window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(S.carte);
      S.marqueur = window.L.marker([p.lat, p.lng], { icon: window.L.divIcon({ html: '<div class="pinme"></div>', className: '', iconSize: [18, 18] }) }).addTo(S.carte);
    } else { S.marqueur.setLatLng([p.lat, p.lng]); S.carte.panTo([p.lat, p.lng]); }
    setTimeout(() => S.carte && S.carte.invalidateSize(), 60);
  });
  const maj = () => { const s = Math.max(0, Math.floor((Date.now() - p.majA) / 1000)); $('t-time').textContent = s < 10 ? t.now : t.ago.replace('{n}', s); };
  maj(); S.minuterieSuivi = setInterval(maj, 3000);
}

/* ============================ PRÉLEVEUR ============================ */
function ouvrirPreleveur() {
  const P = api.preleveur, mode = P.mode(), connecte = P.estConnecte();
  $('pr-pin').hidden = !(mode === 'pin' && !connecte);
  $('pr-lis').hidden = !(mode === 'lis' && !connecte);
  $('pr-main').hidden = !connecte;
  const s = P.session();
  $('pr-hello').textContent = mode === 'lis' && s ? T().pr_hello(s.nom) : '';
  $('pr-hello').hidden = !(mode === 'lis' && s);
  etatPreleveur(api.tourneeEnCours());
  $('pr-tour').innerHTML = '';
  if (connecte && mode === 'lis') chargerTournee();
}
function etatPreleveur(on) {
  $('pr-dot').classList.toggle('off', !on);
  $('pr-st').textContent = on ? T().pr_on : T().pr_off;
  $('pr-start').hidden = on;
  $('pr-stop').hidden = !on;
}
async function connexionPreleveur() {
  const P = api.preleveur, lis = P.mode() === 'lis';
  message('pr-bad', ''); message('pr-bad2', '');
  try {
    const ok = lis
      ? await P.connexion({ identifiant: val('pr-user'), motDePasse: $('pr-pass').value })
      : await P.connexion({ pin: val('pr-code') });
    if (!ok) { message('pr-bad', T().pr_bad); return; }
    $('pr-code').value = ''; $('pr-pass').value = '';
    ouvrirPreleveur();
  } catch (e) {
    message(lis ? 'pr-bad2' : 'pr-bad', (e.statut === 401 || e.statut === 403) ? T().pr_bad2 : T().pr_noconn);
  }
}
function sessionExpiree() {
  api.preleveur.deconnexion();
  ouvrirPreleveur();
  message('pr-bad2', T().pr_sess);
}
function erreurTournee(type) {
  if (type === 'session') { arreterTournee(); sessionExpiree(); return; }
  message('pr-err', type === 'gps' ? T().pr_gps : T().pr_noconn);
}
async function demarrerTournee() {
  message('pr-err', '');
  try { await api.demarrerTournee(erreurTournee, T().pr_on); etatPreleveur(true); }
  catch (e) { message('pr-err', e && e.message === 'gps' ? T().pr_gps : T().pr_noconn); }
}
async function arreterTournee() {
  await api.arreterTournee();
  etatPreleveur(false);
  message('pr-err', '');
}
async function deconnexionPreleveur() {
  if (api.tourneeEnCours()) await arreterTournee();
  api.preleveur.deconnexion();
  ouvrirPreleveur();
}
function carteVisite(x) {
  const t = T(), p = x.patient || {}, ad = x.adresse || {}, an = x.analyses || [], c = x.creneau;
  const gps = ad.gps && typeof ad.gps.lat === 'number' && typeof ad.gps.lng === 'number' ? ad.gps : null;
  const id = esc(x.id);
  return `<div class="visit"><div class="vh"><b>${esc(p.nomComplet || '')}</b>${c ? `<span class="ltr">${esc(c.debut + ' – ' + c.fin)}</span>` : ''}</div>`
    + `<p class="s">${esc(ad.texte || '')}</p>`
    + (an.length ? `<p class="s">${esc(an.map(a => a.libelle || a.code).join(', '))}${an.some(a => a.aJeun) ? ' · 🍽️ ' + esc(t.fast) : ''}</p>` : '')
    + `<div class="row">${p.telephone ? `<a class="btn btn-l" href="tel:${esc(p.telephone)}">📞 ${esc(t.call)}</a>` : ''}`
    + `${gps ? `<a class="btn btn-l" href="${esc(api.lienCarte(gps))}" target="_blank" rel="noopener">🧭 ${esc(t.pr_nav)}</a>` : ''}</div>`
    + `<div class="row3"><button type="button" class="btn btn-t" data-act="visite" data-arg="${id}|en_route">🛵 ${esc(t.pr_go)}</button>`
    + `<button type="button" class="btn btn-n" data-act="visite" data-arg="${id}|prelevee">✅ ${esc(t.pr_done)}</button>`
    + `<button type="button" class="btn btn-l" data-act="visite" data-arg="${id}|absent">🚪 ${esc(t.pr_abs)}</button></div>`
    + (x.statut ? `<small class="st">${esc(t.stt[x.statut] || x.statut)}</small>` : '') + '</div>';
}
async function chargerTournee() {
  const box = $('pr-tour'), t = T();
  try {
    const v = await api.preleveur.tournee();
    box.innerHTML = `<div class="sec"><span aria-hidden="true">🗺️</span><span>${esc(t.pr_tour)}</span></div>`
      + (v.length ? v.map(carteVisite).join('') : `<p class="s">${esc(t.pr_none)}</p>`);
  } catch (e) {
    if (e.statut === 401) sessionExpiree();
    else box.innerHTML = `<p class="msg err">${esc(t.pr_noconn)}</p>`;
  }
}
async function majVisite(arg) {
  const [id, statut] = String(arg).split('|');
  try { await api.preleveur.statutVisite(id, statut); chargerTournee(); }
  catch (e) { if (e.statut === 401) sessionExpiree(); else message('pr-err', T().pr_noconn); }
}

/* =================== MISE À JOUR / HORS LIGNE =================== */
function majConnexion() { $('offline').hidden = navigator.onLine !== false; }
function enregistrerServiceWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  // App native (Capacitor) : les fichiers sont déjà dans l'app, pas de cache hors ligne en plus
  if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return;
  S.avaitControleur = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (S.avaitControleur) $('toast').hidden = false;   // nouvelle version prête : on propose, on ne recharge pas de force
    S.avaitControleur = true;
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(reg => {
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    }).catch(() => {});
  });
}

/* ========================== ÉVÉNEMENTS ========================== */
const ACTIONS = {
  wa: arg => api.ouvrirExterne(api.lienWhatsApp(arg ? T()[arg] : '')),
  cat: arg => { S.cat = arg; afficherCategories(); afficherAnalyses(); },
  tog: arg => basculer(arg),
  slot: arg => { S.creneau = S.creneau === arg ? '' : arg; afficherCreneaux(); afficherRecap(); },
  gps: () => lireGPS(),
  send: () => envoyerDemande(),
  'send-wa': () => envoyerParWhatsApp(),
  new: () => nouvelleDemande(),
  'clear-my': () => effacerMesDonnees(),
  results: () => demanderResultats(),
  acc: (arg, el) => basculerQuestion(arg, el),
  ask: arg => demander(arg),
  'ask-send': () => demander(),
  'track-code': () => { const c = val('trk-code'); if (c) { history.replaceState(null, '', '#track/' + encodeURIComponent(c)); ouvrirSuivi(c); } },
  'prel-login': () => connexionPreleveur(),
  'prel-start': () => demarrerTournee(),
  'prel-stop': () => arreterTournee(),
  'prel-logout': () => deconnexionPreleveur(),
  visite: arg => majVisite(arg),
  update: () => location.reload()
};

function brancherEvenements() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-lang],[data-go],[data-act]');
    if (!el) return;
    if (el.dataset.lang) { appliquerLangue(el.dataset.lang); return; }
    if (el.dataset.go) { e.preventDefault(); aller(el.dataset.go); return; }
    const f = ACTIONS[el.dataset.act];
    if (f) { e.preventDefault(); f(el.dataset.arg, el, e); }
  });
  window.addEventListener('popstate', () => afficherPage(pageDuHash()));
  window.addEventListener('hashchange', () => { if (pageDuHash() !== S.page) afficherPage(pageDuHash()); });
  $('q').addEventListener('input', afficherAnalyses);
  $('f-date').addEventListener('change', () => { afficherCreneaux(); afficherRecap(); });
  ['f-name', 'f-phone', 'f-addr', 'f-date', 'r-name', 'r-dob'].forEach(id => $(id).addEventListener('input', () => { $(id).classList.remove('bad'); $(id).removeAttribute('aria-invalid'); }));
  $('f-consent').addEventListener('change', () => $('consent-box').classList.remove('bad'));
  // dès que l'utilisateur corrige le formulaire, on retire le message d'erreur affiché
  $('req-form').addEventListener('input', () => { if ($('rmsg').classList.contains('err') && !$('rmsg').querySelector('button')) message('rmsg', ''); });
  $('req-form').addEventListener('change', () => { if ($('rmsg').classList.contains('err') && !$('rmsg').querySelector('button')) message('rmsg', ''); });
  $('ai-in').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); demander(); } });
  ['pr-code', 'pr-pass'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); connexionPreleveur(); } }));
  $('trk-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ACTIONS['track-code'](); } });
  window.addEventListener('online', majConnexion);
  window.addEventListener('offline', majConnexion);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) afficherStatut(); });
  document.addEventListener('securitypolicyviolation', e => console.warn('[ZaidiLab] Bloqué par la politique de sécurité (CSP) :', e.blockedURI, '— à autoriser dans index.html si besoin.'));
}

/* ============================ DÉMARRAGE ============================ */
async function chargerCatalogueDistant() {
  try {
    const liste = await api.chargerCatalogue(ANALYSES);
    if (liste && liste.length) { preparerCatalogue(liste); afficherAnalyses(); afficherPanier(); majPastille(); }
  } catch (e) { /* le catalogue local reste affiché */ }
}

function demarrer() {
  migrerPanier();
  preparerCatalogue(ANALYSES.map(a => ({ ...a })));
  brancherEvenements();
  afficherContacts();
  $('ver').textContent = VERSION;
  preparerDate();
  restaurerCoordonnees();
  appliquerLangue(langueInitiale());
  afficherPage(pageDuHash());
  majConnexion();
  enregistrerServiceWorker();
  setInterval(afficherStatut, 60000);
  chargerCatalogueDistant();
  document.documentElement.classList.add('pret');
}
demarrer();
