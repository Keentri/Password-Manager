const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*_-+=?';
const AMBIGUOUS = 'Il1O0';

function pick(charset, count, random) {
  let out = '';
  for (let i = 0; i < count; i += 1) {
    out += charset[random() % charset.length];
  }
  return out;
}

function shuffle(chars, random) {
  const arr = chars.split('');
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = random() % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join('');
}

function secureRandomInt() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0];
}

export function generatePassword(options = {}) {
  const {
    length = 20,
    lower = true,
    upper = true,
    digits = true,
    symbols = true,
    avoidAmbiguous = true,
  } = options;

  let pools = [];
  if (lower) pools.push(LOWER);
  if (upper) pools.push(UPPER);
  if (digits) pools.push(DIGITS);
  if (symbols) pools.push(SYMBOLS);
  if (!pools.length) pools = [LOWER];

  let alphabet = pools.join('');
  if (avoidAmbiguous) {
    alphabet = alphabet
      .split('')
      .filter((c) => !AMBIGUOUS.includes(c))
      .join('');
  }

  const guaranteed = pools
    .map((pool) => {
      const filtered = avoidAmbiguous
        ? pool.split('').filter((c) => !AMBIGUOUS.includes(c)).join('')
        : pool;
      return pick(filtered || pool, 1, secureRandomInt);
    })
    .join('');

  const remaining = Math.max(0, length - guaranteed.length);
  const rest = pick(alphabet, remaining, secureRandomInt);
  return shuffle(guaranteed + rest, secureRandomInt).slice(0, length);
}

export function scorePassword(password) {
  if (!password) return { score: 0, label: 'Empty', entropy: 0 };

  let charset = 0;
  if (/[a-z]/.test(password)) charset += 26;
  if (/[A-Z]/.test(password)) charset += 26;
  if (/\d/.test(password)) charset += 10;
  if (/[^A-Za-z0-9]/.test(password)) charset += 32;

  const entropy = Math.round(password.length * Math.log2(Math.max(charset, 1)));
  let score = 0;
  if (entropy >= 28) score = 1;
  if (entropy >= 45) score = 2;
  if (entropy >= 60) score = 3;
  if (entropy >= 80) score = 4;

  const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Excellent'];
  return { score, label: labels[score], entropy };
}
