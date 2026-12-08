// Demande de documents : statut « partiellement reçu » avec ce qui manque, retour à « non
// reçu », et pièces du bouclage visibles par FIDEA. Instance jetable.
//   cd server && npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'visa-test-documents-'));
process.env.VISA_DATA_DIR = DONNEES;
process.env.JWT_SECRET = 'secret-de-test';
const JETON = 'j'.repeat(40);
process.env.VISA_JETON_INTEGRATION = JETON;

const express = require('express');
const jwt = require('jsonwebtoken');
const { getDb, run } = require('../db');
const { MISSIONS_DIR } = require('../config');

let serveur, url;
const jeton = jwt.sign({ id: 1, role: 'expert' }, 'secret-de-test');

const patch = (docId, corps) => fetch(`${url}/api/dossiers/acme/documents-recus/${docId}`, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(corps),
});

test.before(async () => {
  await getDb();
  run(`INSERT INTO utilisateurs (id, nom, email, mot_de_passe, role, initiales)
       VALUES (1, 'Expert Test', 'expert@test', 'x', 'expert', 'ET')`);
  run(`INSERT INTO dossiers (id, nom_entite, ncc_entite, exercice, date_creation, cree_par)
       VALUES ('acme', 'ACME SARL', 'NCC', '2025', '2026-01-01', 1)`);
  const app = express();
  app.use(express.json());
  app.use('/api/dossiers', require('../routes/dossiers'));
  app.use('/api/integration', require('../routes/integration'));
  await new Promise(ok => { serveur = app.listen(0, '127.0.0.1', ok); });
  url = `http://127.0.0.1:${serveur.address().port}`;
});

test.after(() => {
  serveur.close();
  fs.rmSync(DONNEES, { recursive: true, force: true });
});

test('un document partiellement reçu garde ce qui manque', async () => {
  let r = await patch('doc_6', { statut: 'partiel', note: 'Relevés de novembre et décembre' });
  assert.strictEqual(r.status, 200);
  let d = await r.json();
  assert.strictEqual(d.documentsRecus.doc_6, 'partiel');
  assert.strictEqual(d.documentsNotes.doc_6, 'Relevés de novembre et décembre');
  assert.match(d.historique.at(-1).action, /Document partiellement reçu : "Copie du ou des Relevé/);

  // la note change sans nouvelle entrée d'historique
  const nbHistorique = d.historique.length;
  d = await (await patch('doc_6', { statut: 'partiel', note: 'Relevé de décembre' })).json();
  assert.strictEqual(d.documentsNotes.doc_6, 'Relevé de décembre');
  assert.strictEqual(d.historique.length, nbHistorique);

  // reçu en entier : la note tombe
  d = await (await patch('doc_6', { statut: 'ok' })).json();
  assert.strictEqual(d.documentsRecus.doc_6, 'ok');
  assert.strictEqual(d.documentsNotes.doc_6, undefined);
});

test('retour à « non reçu » et statut inconnu refusé', async () => {
  await patch('doc_1', { statut: 'non_applicable' });
  const r = await patch('doc_1', { statut: null });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await r.json()).documentsRecus.doc_1, undefined);
  assert.strictEqual((await patch('doc_1', { statut: 'peut-etre' })).status, 400);
});

test('les pièces du bouclage sont listées pour FIDEA', async () => {
  const f = path.join(MISSIONS_DIR, 'ACME_SARL_2025', 'bouclage', '1767225600000_checklist signee.pdf');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, '%PDF-1.4');
  const r = await fetch(`${url}/api/integration/dossiers/acme/documents`, { headers: { Authorization: `Bearer ${JETON}` } });
  const { documents } = await r.json();
  assert.deepStrictEqual(documents.map(d => [d.repertoire, d.nom]), [['bouclage', 'checklist signee.pdf']]);
});
