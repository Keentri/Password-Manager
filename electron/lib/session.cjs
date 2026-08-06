const {
  createVaultEnvelope,
  decryptJson,
  deriveVaultKey,
  encryptJson,
  fromBase64,
  hashPassword,
  randomBytes,
  verifyPassword,
} = require('./crypto.cjs');
const store = require('./store.cjs');
const {
  buildMfaSetup,
  consumeBackupCode,
  generateBackupCodes,
  hashBackupCodes,
  randomId,
  verifyTotp,
} = require('./totp.cjs');

const pending = {
  register: null,
  login: null,
};

const active = {
  accountId: null,
  username: null,
  vaultKey: null,
};

function clearActive() {
  active.accountId = null;
  active.username = null;
  active.vaultKey = null;
}

function clearPending() {
  pending.register = null;
  pending.login = null;
}

function emptyVault() {
  return { entries: [], updatedAt: new Date().toISOString() };
}

function publicAccount(account) {
  return {
    id: account.id,
    username: account.username,
    mfaEnabled: Boolean(account.mfa?.enabled),
    createdAt: account.createdAt,
    settings: account.settings || { autoLockMinutes: 5, clipboardClearSeconds: 20 },
  };
}

function status() {
  return {
    accounts: store.listAccounts(),
    signedIn: Boolean(active.accountId),
    username: active.username,
    dataPath: store.dataRoot(),
  };
}

async function beginRegister({ username, password, confirm }) {
  const name = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(name)) {
    throw new Error('Username must be 3–32 chars: letters, numbers, . _ -');
  }
  if (!password || password.length < 8) {
    throw new Error('Use at least 8 characters for your password.');
  }
  if (password !== confirm) {
    throw new Error('Passwords do not match.');
  }
  if (store.findAccount(name)) {
    throw new Error('That username already exists on this device.');
  }

  const mfa = await buildMfaSetup(name);
  pending.register = {
    username: name,
    password,
    passwordRecord: hashPassword(password),
    vaultSalt: randomBytes(16),
    mfaSecret: mfa.secret,
    createdAt: new Date().toISOString(),
  };

  return {
    username: name,
    secret: mfa.secret,
    otpauthUrl: mfa.otpauthUrl,
    qrDataUrl: mfa.qrDataUrl,
  };
}

function confirmRegister({ code }) {
  if (!pending.register) throw new Error('No account registration in progress.');
  if (!verifyTotp(pending.register.mfaSecret, code)) {
    throw new Error('Invalid authenticator code. Try again.');
  }

  const backupCodes = generateBackupCodes(8);
  const accountId = randomId();
  const vaultKey = deriveVaultKey(pending.register.password, pending.register.vaultSalt);
  const vault = emptyVault();
  const envelope = createVaultEnvelope(pending.register.vaultSalt, encryptJson(vaultKey, vault));

  const account = {
    id: accountId,
    username: pending.register.username,
    password: pending.register.passwordRecord,
    vaultSalt: pending.register.vaultSalt.toString('base64'),
    mfa: {
      enabled: true,
      secret: pending.register.mfaSecret,
      backupCodeHashes: hashBackupCodes(backupCodes),
    },
    settings: { autoLockMinutes: 5, clipboardClearSeconds: 20 },
    createdAt: pending.register.createdAt,
  };

  store.upsertAccount(account);
  store.saveVaultEnvelope(accountId, envelope);

  active.accountId = accountId;
  active.username = account.username;
  active.vaultKey = vaultKey;
  pending.register = null;
  pending.login = null;

  return {
    account: publicAccount(account),
    vault,
    backupCodes,
  };
}

function cancelRegister() {
  pending.register = null;
  return { ok: true };
}

function beginLogin({ username, password }) {
  const account = store.findAccount(username);
  if (!account || !verifyPassword(password, account.password)) {
    throw new Error('Invalid username or password.');
  }

  pending.login = {
    accountId: account.id,
    username: account.username,
    password,
  };

  return {
    username: account.username,
    requiresMfa: Boolean(account.mfa?.enabled),
  };
}

function unlockFromPending() {
  const account = store.findAccountById(pending.login.accountId);
  if (!account) throw new Error('Account not found.');

  const salt = fromBase64(account.vaultSalt);
  const vaultKey = deriveVaultKey(pending.login.password, salt);
  const envelope = store.loadVaultEnvelope(account.id);
  if (!envelope) throw new Error('Vault file missing on disk.');

  const vault = decryptJson(vaultKey, envelope);
  active.accountId = account.id;
  active.username = account.username;
  active.vaultKey = vaultKey;
  pending.login = null;

  return {
    account: publicAccount(account),
    vault: {
      entries: Array.isArray(vault.entries) ? vault.entries : [],
      updatedAt: vault.updatedAt || new Date().toISOString(),
    },
  };
}

function verifyLoginMfa({ code }) {
  if (!pending.login) throw new Error('No login in progress.');
  const account = store.findAccountById(pending.login.accountId);
  if (!account) throw new Error('Account not found.');

  const token = String(code || '').trim();
  const isTotp = verifyTotp(account.mfa.secret, token);
  let usedBackup = false;
  if (!isTotp) {
    usedBackup = consumeBackupCode(account, token);
    if (!usedBackup) throw new Error('Invalid MFA or backup code.');
    store.upsertAccount(account);
  }

  const result = unlockFromPending();
  return { ...result, usedBackupCode: usedBackup };
}

function saveVault(vault) {
  if (!active.accountId || !active.vaultKey) throw new Error('Not signed in.');
  const account = store.findAccountById(active.accountId);
  if (!account) throw new Error('Account not found.');
  const payload = {
    entries: Array.isArray(vault?.entries) ? vault.entries : [],
    updatedAt: new Date().toISOString(),
  };
  const envelope = createVaultEnvelope(fromBase64(account.vaultSalt), encryptJson(active.vaultKey, payload));
  store.saveVaultEnvelope(active.accountId, envelope);
  return { ok: true, updatedAt: payload.updatedAt };
}

function exportVault() {
  if (!active.accountId) throw new Error('Not signed in.');
  const envelope = store.loadVaultEnvelope(active.accountId);
  if (!envelope) throw new Error('No vault to export.');
  return envelope;
}

function importVault(envelope) {
  if (!active.accountId || !active.vaultKey) throw new Error('Not signed in.');
  if (!envelope?.salt || !envelope?.iv || !envelope?.ciphertext) {
    throw new Error('Invalid vault file.');
  }
  let vault;
  try {
    vault = decryptJson(active.vaultKey, envelope);
  } catch {
    throw new Error('Could not decrypt import with this account password.');
  }
  const saved = saveVault(vault);
  return {
    ...saved,
    vault: {
      entries: Array.isArray(vault.entries) ? vault.entries : [],
      updatedAt: saved.updatedAt,
    },
  };
}

function updateSettings(settings) {
  if (!active.accountId) throw new Error('Not signed in.');
  const account = store.findAccountById(active.accountId);
  if (!account) throw new Error('Account not found.');
  account.settings = {
    autoLockMinutes: Number(settings.autoLockMinutes) || 0,
    clipboardClearSeconds: Number(settings.clipboardClearSeconds) || 0,
  };
  store.upsertAccount(account);
  return publicAccount(account);
}

function lock() {
  clearActive();
  clearPending();
  return { ok: true };
}

function deleteCurrentAccount() {
  if (!active.accountId) throw new Error('Not signed in.');
  store.deleteAccount(active.accountId);
  clearActive();
  clearPending();
  return { ok: true };
}

function getPrefs() {
  return store.loadPrefs();
}

function setPrefs(prefs) {
  const current = store.loadPrefs();
  const next = { ...current, ...prefs };
  store.savePrefs(next);
  return next;
}

module.exports = {
  status,
  beginRegister,
  confirmRegister,
  cancelRegister,
  beginLogin,
  verifyLoginMfa,
  saveVault,
  exportVault,
  importVault,
  updateSettings,
  lock,
  deleteCurrentAccount,
  getPrefs,
  setPrefs,
  clearActive,
};
