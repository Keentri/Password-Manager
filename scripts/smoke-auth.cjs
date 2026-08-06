/**
 * Headless smoke test for crypto + TOTP helpers (no Electron window).
 */
const assert = require('assert');
const OTPAuth = require('otpauth');
const {
  hashPassword,
  verifyPassword,
  deriveVaultKey,
  encryptJson,
  decryptJson,
  createVaultEnvelope,
  randomBytes,
  hashBackupCode,
} = require('../electron/lib/crypto.cjs');
const {
  buildMfaSetup,
  verifyTotp,
  generateBackupCodes,
  hashBackupCodes,
} = require('../electron/lib/totp.cjs');

async function main() {
  const pw = hashPassword('TestVault!2026');
  assert.strictEqual(verifyPassword('TestVault!2026', pw), true);
  assert.strictEqual(verifyPassword('wrong', pw), false);

  const salt = randomBytes(16);
  const key = deriveVaultKey('TestVault!2026', salt);
  const vault = { entries: [{ id: '1', title: 'GitHub' }], updatedAt: new Date().toISOString() };
  const enc = encryptJson(key, vault);
  const envelope = createVaultEnvelope(salt, enc);
  const unlocked = decryptJson(key, envelope);
  assert.strictEqual(unlocked.entries[0].title, 'GitHub');

  const setup = await buildMfaSetup('pasha');
  const totp = new OTPAuth.TOTP({
    issuer: 'KEEN',
    label: 'pasha',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(setup.secret),
  });
  const token = totp.generate();
  assert.strictEqual(verifyTotp(setup.secret, token), true);
  assert.strictEqual(verifyTotp(setup.secret, '000000'), false);

  const codes = generateBackupCodes(8);
  assert.strictEqual(codes.length, 8);
  const hashes = hashBackupCodes(codes);
  assert.strictEqual(hashes.includes(hashBackupCode(codes[0])), true);
  assert.ok(setup.qrDataUrl.startsWith('data:image/png'));

  console.log('smoke-auth: ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
