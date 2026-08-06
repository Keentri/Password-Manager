const crypto = require('crypto');

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 32;
const PBKDF2_ITERATIONS = 310_000;
const IV_BYTES = 12;

function toBase64(buf) {
  return Buffer.from(buf).toString('base64');
}

function fromBase64(value) {
  return Buffer.from(value, 'base64');
}

function randomBytes(length) {
  return crypto.randomBytes(length);
}

function hashPassword(password, salt = randomBytes(16)) {
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return {
    salt: toBase64(salt),
    hash: toBase64(hash),
    params: { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, keylen: SCRYPT_KEYLEN },
  };
}

function verifyPassword(password, record) {
  if (!record?.salt || !record?.hash) return false;
  const salt = fromBase64(record.salt);
  const expected = fromBase64(record.hash);
  const actual = crypto.scryptSync(password, salt, record.params?.keylen || SCRYPT_KEYLEN, {
    N: record.params?.N || SCRYPT_N,
    r: record.params?.R || record.params?.r || SCRYPT_R,
    p: record.params?.p || SCRYPT_P,
  });
  return crypto.timingSafeEqual(actual, expected);
}

function deriveVaultKey(password, saltBuf) {
  return crypto.pbkdf2Sync(password, saltBuf, PBKDF2_ITERATIONS, 32, 'sha256');
}

function encryptJson(key, data) {
  const iv = randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: toBase64(iv),
    tag: toBase64(tag),
    ciphertext: toBase64(encrypted),
  };
}

function decryptJson(key, payload) {
  const iv = fromBase64(payload.iv);
  const tag = fromBase64(payload.tag);
  const ciphertext = fromBase64(payload.ciphertext);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

function createVaultEnvelope(saltBuf, encrypted) {
  return {
    version: 2,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(saltBuf),
    ...encrypted,
  };
}

function hashBackupCode(code) {
  return crypto.createHash('sha256').update(String(code).trim().toUpperCase()).digest('hex');
}

module.exports = {
  randomBytes,
  toBase64,
  fromBase64,
  hashPassword,
  verifyPassword,
  deriveVaultKey,
  encryptJson,
  decryptJson,
  createVaultEnvelope,
  hashBackupCode,
  PBKDF2_ITERATIONS,
};
