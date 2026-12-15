// Un assistant collaborateur du dossier peut déposer et lister des fichiers dans la zone
// « lettre_de_mission » (il aide le senior), sans pouvoir les supprimer. Instance jetable.
//   cd server && npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'visa-test-lettre-'));
process.env.VISA_DATA_DIR = DONNEES;
process.env.JWT_SECRET = 'secret-de-test';

const express = require('express');
const jwt = require('jsonwebtoken');
const { getDb, run } = require('../db');

let serveur, url;
const jeton = jwt.sign({ id: 2, role: 'assistant' }, 'secret-de-test');
const auth = { Authorization: `Bearer ${jeton}` };

test.before(async () => {
  await getDb();
  run(`INSERT INTO utilisateurs (id, nom, email, mot_de_passe, role, initiales)
       VALUES (2, 'Assistant Test', 'assistant@test', 'x', 'assistant', 'AT')`);
  run(`INSERT INTO dossiers (id, nom_entite, ncc_entite, exercice, date_creation, cree_par)
       VALUES ('acme', 'ACME SARL', 'NCC', '2025', '2026-01-01', 2)`);
  run(`INSERT INTO collaborateurs_dossier (dossier_id, utilisateur_id) VALUES ('acme', 2)`);
  const app = express();
  app.use(express.json());
  app.use('/api/fichiers', require('../routes/fichiers').router);
  await new Promise(ok => { serveur = app.listen(0, '127.0.0.1', ok); });
  url = `http://127.0.0.1:${serveur.address().port}`;
});

test.after(() => {
  serveur.close();
  fs.rmSync(DONNEES, { recursive: true, force: true });
});

test("l'assistant dépose la lettre de mission et la voit, sans pouvoir la supprimer", async () => {
  const form = new FormData();
  form.append('fichier', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'lettre signee.pdf');
  let r = await fetch(`${url}/api/fichiers/acme/lettre_de_mission`, { method: 'POST', headers: auth, body: form });
  assert.strictEqual(r.status, 200);

  r = await fetch(`${url}/api/fichiers/acme/lettre_de_mission`, { headers: auth });
  assert.strictEqual(r.status, 200);
  const fichiers = await r.json();
  assert.strictEqual(fichiers.length, 1);

  assert.strictEqual(fichiers[0].nom, 'lettre signee.pdf');
  const nom = fichiers[0].id;
  r = await fetch(`${url}/api/fichiers/acme/fichier/lettre_de_mission/${encodeURIComponent(nom)}`, { method: 'DELETE', headers: auth });
  assert.strictEqual(r.status, 403);
});
