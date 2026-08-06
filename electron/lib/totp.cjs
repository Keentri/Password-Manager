const crypto = require('crypto');
const OTPAuth = require('otpauth');
const QRCode = require('qrcode');
const { hashBackupCode, randomBytes, toBase64 } = require('./crypto.cjs');

function createTotp(username, secret) {
  return new OTPAuth.TOTP({
    issuer: 'KEEN',
    label: username,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });
}

function generateMfaSecret() {
  const secret = new OTPAuth.Secret({ size: 20 });
  return secret.base32;
}

async function buildMfaSetup(username) {
  const secret = generateMfaSecret();
  const totp = createTotp(username, secret);
  const otpauthUrl = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    margin: 1,
    width: 220,
    color: { dark: '#0b100e', light: '#ffffff' },
  });
  return { secret, otpauthUrl, qrDataUrl };
}

function verifyTotp(secret, token) {
  const code = String(token || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return false;
  const totp = createTotp('keen', secret);
  const delta = totp.validate({ token: code, window: 2 });
  return delta !== null;
}

function generateBackupCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const raw = toBase64(randomBytes(5)).replace(/[^A-Z0-9]/gi, '').slice(0, 8).toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    codes.push(formatted);
  }
  return codes;
}

function hashBackupCodes(codes) {
  return codes.map((code) => hashBackupCode(code));
}

function consumeBackupCode(account, code) {
  const hashed = hashBackupCode(code);
  const list = account.mfa?.backupCodeHashes || [];
  const idx = list.indexOf(hashed);
  if (idx < 0) return false;
  list.splice(idx, 1);
  account.mfa.backupCodeHashes = list;
  return true;
}

function randomId() {
  return crypto.randomUUID();
}

module.exports = {
  buildMfaSetup,
  verifyTotp,
  generateBackupCodes,
  hashBackupCodes,
  consumeBackupCode,
  randomId,
};
