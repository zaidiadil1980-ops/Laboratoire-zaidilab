/* ============================================================
   ZaidiLab — CONFIGURATION DE L'APPLICATION
   ------------------------------------------------------------
   C'est le SEUL fichier à modifier pour changer les réglages
   (contacts, horaires, créneaux, frais) ou pour brancher le
   nouveau LIS. Après modification : augmenter VERSION ici et
   dans sw.js pour que les téléphones prennent la mise à jour.
   ============================================================ */

export const VERSION = '4.0.0';

export const CONFIG = {
  labo: {
    nom: 'ZaidiLab',
    whatsapp: '212601501476',            // numéro WhatsApp du labo, sans + ni espaces
    appel: '+212601501476',              // bouton « Appeler »
    fixes: ['05 39 35 60 54', '05 39 95 91 16'],
    fixeConfirmation: '+212539356054',   // bouton « Appeler le labo » après une demande
    email: 'zaidilabtanger@gmail.com',
    site: 'www.zaidilab.com',
    carte: 'https://maps.app.goo.gl/2zLtQqDvdvRysiZZ7', // fiche Google Maps du laboratoire
    fuseau: 'Africa/Casablanca'
  },

  // Horaires d'ouverture (le prélèvement à domicile suit ces horaires)
  horaires: {
    semaine: { ouverture: '07:30', fermeture: '21:00' },   // lundi → vendredi
    weekend: { ouverture: '08:00', fermeture: '18:00' }    // samedi, dimanche
  },

  domicile: {
    frais: 50,                 // MAD, ajoutés automatiquement au total
    creneaux: {
      semaine: ['07:30-09:30', '09:30-11:30', '11:30-13:30', '14:00-16:00', '16:00-18:00', '18:00-20:00'],
      weekend: ['08:00-10:00', '10:00-12:00', '12:00-14:00', '14:00-16:00', '16:00-18:00']
    },
    margeMinutes: 60,          // aujourd'hui : un créneau reste proposé s'il finit dans plus de 60 min
    joursMax: 60               // on peut réserver jusqu'à 60 jours à l'avance
  },

  tarifs: {
    afficher: true,            // false = masquer les prix dans l'app
    prixUnitaires: false,      // false = pas de prix par analyse, seulement le total (décision du 13/12/2026)
    type: 'non_conventionne'   // les prix affichés sont le tarif non conventionné
  },

  // Envoi des demandes de prélèvement : LIS (si branché) → Google Sheets (si rempli) → WhatsApp
  envoi: {
    sheetsUrl: ''              // ancienne option Google Apps Script, facultative
  },

  /* ---------------- NOUVEAU LIS ----------------
     Pour brancher l'app sur le LIS :
       1. mettre ici l'adresse HTTPS de son API, ex. 'https://lis.zaidilab.ma/api/v1'
       2. ajouter la même origine (https://lis.zaidilab.ma) dans la ligne
          Content-Security-Policy, rubrique connect-src, en haut d'index.html
     Le contrat d'API attendu est décrit dans docs/INTEGRATION-LIS.md        */
  lis: {
    apiBase: '',
    catalogueDistant: true,    // analyses + prix lus depuis le LIS (sinon catalogue.js)
    suiviDistant: true,        // suivi du préleveur via le LIS (sinon Firebase)
    connexionPreleveur: true,  // comptes préleveurs du LIS (sinon code PIN)
    secoursWhatsApp: true,     // si le LIS ne répond pas, proposer l'envoi par WhatsApp
    delaiMs: 12000             // temps d'attente maximum d'une réponse du LIS
  },

  // Suivi actuel du préleveur (avant le LIS) : Firebase Realtime Database
  suivi: {
    cheminFirebase: 'live/preleveur',
    perimeMs: 120000,          // position considérée comme périmée après 2 min
    intervalleLisMs: 10000     // fréquence de mise à jour en mode LIS
  },

  assistantProxy: ''           // proxy IA de l'assistant (facultatif). Vide = réponses locales
};
