const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function dataRoot() {
  const root = path.join(app.getPath('userData'), 'keen-data');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(path.join(root, 'vaults'), { recursive: true });
  return root;
}

function accountsPath() {
  return path.join(dataRoot(), 'accounts.json');
}

function vaultPath(accountId) {
  return path.join(dataRoot(), 'vaults', `${accountId}.json`);
}

function prefsPath() {
  return path.join(dataRoot(), 'prefs.json');
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    /* ignore on platforms without chmod semantics */
  }
}

function loadAccountsDb() {
  return readJson(accountsPath(), { version: 1, accounts: [] });
}

function saveAccountsDb(db) {
  writeJson(accountsPath(), db);
}

function listAccounts() {
  return loadAccountsDb().accounts.map((account) => ({
    id: account.id,
    username: account.username,
    mfaEnabled: Boolean(account.mfa?.enabled),
    createdAt: account.createdAt,
  }));
}

function findAccount(username) {
  const needle = String(username || '').trim().toLowerCase();
  return loadAccountsDb().accounts.find((a) => a.username === needle) || null;
}

function findAccountById(id) {
  return loadAccountsDb().accounts.find((a) => a.id === id) || null;
}

function upsertAccount(account) {
  const db = loadAccountsDb();
  const idx = db.accounts.findIndex((a) => a.id === account.id);
  if (idx >= 0) db.accounts[idx] = account;
  else db.accounts.push(account);
  saveAccountsDb(db);
  return account;
}

function deleteAccount(accountId) {
  const db = loadAccountsDb();
  db.accounts = db.accounts.filter((a) => a.id !== accountId);
  saveAccountsDb(db);
  const file = vaultPath(accountId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function loadVaultEnvelope(accountId) {
  return readJson(vaultPath(accountId), null);
}

function saveVaultEnvelope(accountId, envelope) {
  writeJson(vaultPath(accountId), envelope);
}

function loadPrefs() {
  return readJson(prefsPath(), {});
}

function savePrefs(prefs) {
  writeJson(prefsPath(), prefs);
}

module.exports = {
  dataRoot,
  listAccounts,
  findAccount,
  findAccountById,
  upsertAccount,
  deleteAccount,
  loadVaultEnvelope,
  saveVaultEnvelope,
  loadPrefs,
  savePrefs,
};
