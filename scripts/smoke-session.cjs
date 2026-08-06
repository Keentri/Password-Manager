/**
 * Integration smoke test for account + MFA + vault session (mocked Electron paths).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const OTPAuth = require('otpauth');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'keen-smoke-'));

const electronStub = {
  app: {
    getPath: () => tmp,
  },
};

const originalLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
  if (request === 'electron') return electronStub;
  return originalLoad(request, parent, isMain);
};

const session = require('../electron/lib/session.cjs');

async function main() {
  const status0 = session.status();
  assert.strictEqual(status0.accounts.length, 0);

  const setup = await session.beginRegister({
    username: 'pasha',
    password: 'TestVault!2026',
    confirm: 'TestVault!2026',
  });
  assert.ok(setup.qrDataUrl);

  const totp = new OTPAuth.TOTP({
    issuer: 'KEEN',
    label: 'pasha',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(setup.secret),
  });

  const created = session.confirmRegister({ code: totp.generate() });
  assert.strictEqual(created.account.username, 'pasha');
  assert.strictEqual(created.backupCodes.length, 8);
  assert.ok(Array.isArray(created.vault.entries));

  created.vault.entries.push({
    id: 'e1',
    title: 'GitHub',
    username: 'pasha@example.com',
    password: 'secret',
    url: 'https://github.com',
    notes: '',
    tags: ['work'],
    favorite: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  session.saveVault(created.vault);
  session.lock();

  session.beginLogin({ username: 'pasha', password: 'TestVault!2026' });
  const unlocked = session.verifyLoginMfa({ code: totp.generate() });
  assert.strictEqual(unlocked.vault.entries[0].title, 'GitHub');

  session.lock();
  session.beginLogin({ username: 'pasha', password: 'TestVault!2026' });
  const viaBackup = session.verifyLoginMfa({ code: created.backupCodes[0] });
  assert.strictEqual(viaBackup.usedBackupCode, true);

  console.log('smoke-session: ok');
  console.log('data dir:', tmp);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
