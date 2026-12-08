// Droits d'expert-comptable accordés à un collaborateur senior précis : il voit tous les
// dossiers comme un expert, garde son rôle senior et ne gère pas les comptes. Instance jetable.
//   cd server && npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DONNEES = fs.mkdtempSync(path.join(os.tmpdir(), 'visa-test-droits-'));
process.env.VISA_DATA_DIR = DONNEES;
process.env.JWT_SECRET = 'secret-de-test';

const express = require('express');
const jwt = require('jsonwebtoken');
const { getDb, run } = require('../db');

let serveur, url;
const jetonDe = id => jwt.sign({ id, role: 'peu-importe' }, 'secret-de-test');
const EXPERT = jetonDe(1), SORO = jetonDe(2), AUTRE_SENIOR = jetonDe(3);

const appel = (jeton, methode, chemin, corps) => fetch(`${url}${chemin}`, {
  method: methode,
  headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
  body: corps === undefined ? undefined : JSON.stringify(corps),
});

test.before(async () => {
  await getDb();
  run(`INSERT INTO utilisateurs (id, nom, email, mot_de_passe, role, initiales) VALUES
       (1, 'Expert Test', 'expert@test', 'x', 'expert', 'ET'),
       (2, 'Soro Test', 'soro@test', 'x', 'senior', 'ST'),
       (3, 'Senior Test', 'senior@test', 'x', 'senior', 'SE')`);
  run(`INSERT INTO dossiers (id, nom_entite, ncc_entite, exercice, date_creation, cree_par)
       VALUES ('acme', 'ACME SARL', 'NCC', '2025', '2026-01-01', 1)`);
  const app = express();
  app.use(express.json());
  app.use('/api/dossiers', require('../routes/dossiers'));
  app.use('/api/utilisateurs', require('../routes/utilisateurs'));
  await new Promise(ok => { serveur = app.listen(0, '127.0.0.1', ok); });
  url = `http://127.0.0.1:${serveur.address().port}`;
});

test.after(() => {
  serveur.close();
  fs.rmSync(DONNEES, { recursive: true, force: true });
});

test("un senior avec les droits d'expert voit tous les dossiers et garde son rôle", async () => {
  // sans les droits : un senior ne voit que les dossiers dont il est membre
  assert.deepStrictEqual(await (await appel(SORO, 'GET', '/api/dossiers')).json(), []);

  const r = await appel(EXPERT, 'PUT', '/api/utilisateurs/2', { droitsExpert: true });
  assert.strictEqual(r.status, 200);
  const soro = await r.json();
  assert.strictEqual(soro.role, 'senior');
  assert.strictEqual(soro.droitsExpert, true);

  const dossiers = await (await appel(SORO, 'GET', '/api/dossiers')).json();
  assert.deepStrictEqual(dossiers.map(d => d.id), ['acme']);
  assert.strictEqual((await appel(SORO, 'GET', '/api/dossiers/acme')).status, 200);
  // les autres seniors ne sont pas concernés
  assert.deepStrictEqual(await (await appel(AUTRE_SENIOR, 'GET', '/api/dossiers')).json(), []);
});

test('les droits ne donnent pas la gestion des comptes', async () => {
  assert.strictEqual((await appel(SORO, 'PUT', '/api/utilisateurs/3', { droitsExpert: true })).status, 403);
  assert.strictEqual((await appel(SORO, 'POST', '/api/utilisateurs',
    { nom: 'X', email: 'x@test', motDePasse: 'secret1', role: 'expert' })).status, 403);
  assert.strictEqual((await appel(SORO, 'DELETE', '/api/utilisateurs/3')).status, 403);
});

test('les droits tombent si le compte change de rôle, et se retirent', async () => {
  // un changement de nom ne retire pas les droits
  let soro = await (await appel(EXPERT, 'PUT', '/api/utilisateurs/2', { nom: 'Soro Test' })).json();
  assert.strictEqual(soro.droitsExpert, true);
  soro = await (await appel(EXPERT, 'PUT', '/api/utilisateurs/2', { droitsExpert: false })).json();
  assert.strictEqual(soro.droitsExpert, false);
  assert.deepStrictEqual(await (await appel(SORO, 'GET', '/api/dossiers')).json(), []);
  // réservés au rôle senior
  const assistant = await (await appel(EXPERT, 'PUT', '/api/utilisateurs/3',
    { role: 'assistant', droitsExpert: true })).json();
  assert.strictEqual(assistant.droitsExpert, false);
});
