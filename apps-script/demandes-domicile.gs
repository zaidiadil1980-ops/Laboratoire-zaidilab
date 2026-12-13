/**
 * ZaidiLab — réception des demandes de prélèvement à domicile (Google Sheets)
 * À coller dans https://script.google.com (nouveau projet), avec le compte Google du laboratoire.
 * 1. Exécuter une fois la fonction « installer » (elle crée la feuille et demande les autorisations).
 * 2. Déployer → Nouveau déploiement → Application Web : « Exécuter en tant que : Moi »,
 *    « Qui a accès : Tout le monde ». Copier l'URL qui se termine par /exec.
 */
const EMAIL_ALERTE = 'zaidilabtanger@gmail.com'; // reçoit un e-mail à chaque nouvelle demande
const COLONNES = ['Reçue le', 'Nom', 'Téléphone', 'Adresse', 'Date souhaitée', 'Créneau', 'GPS',
                  'Analyses', 'Déplacement (MAD)', 'Total estimé (MAD)', 'Notes', 'Langue', 'Statut'];

function installer() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SHEET_ID');
  if (!id) {
    const ss = SpreadsheetApp.create('Demandes à domicile — ZaidiLab');
    const sh = ss.getSheets()[0];
    sh.setName('Demandes');
    sh.appendRow(COLONNES);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLONNES.length).setFontWeight('bold');
    id = ss.getId();
    props.setProperty('SHEET_ID', id);
  }
  Logger.log('Feuille : https://docs.google.com/spreadsheets/d/' + id);
}

// Empêche qu'un texte commençant par = + - @ soit lu comme une formule
function propre(v) {
  v = (v === undefined || v === null) ? '' : String(v).slice(0, 2000);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    const sh = SpreadsheetApp.openById(id).getSheetByName('Demandes');
    const ligne = [new Date(), d.nom, d.tel, d.adresse, d.date, d.creneau, d.gps,
                   d.analyses, d.deplacement, d.total, d.notes, d.langue, 'À confirmer'].map(propre);
    ligne[0] = new Date();
    sh.appendRow(ligne);
    if (EMAIL_ALERTE) {
      MailApp.sendEmail(EMAIL_ALERTE, 'Nouvelle demande à domicile — ' + propre(d.nom),
        'Nom : ' + d.nom + '\nTéléphone : ' + d.tel + '\nAdresse : ' + d.adresse +
        '\nDate : ' + d.date + ' ' + (d.creneau || '') + '\nAnalyses : ' + (d.analyses || '—') +
        '\nTotal estimé : ' + d.total + ' MAD\n\nFeuille : https://docs.google.com/spreadsheets/d/' + id);
    }
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}
