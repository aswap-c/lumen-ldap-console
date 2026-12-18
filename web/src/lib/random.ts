/** Client-side credential generation + strength estimation. */

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*-_=+';

function randomInt(max: number): number {
  if (max <= 0) return 0;
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const bucket = new Uint32Array(1);
    // Rejection sampling keeps the distribution uniform.
    const limit = Math.floor(0xffffffff / max) * max;
    let value = 0;
    do {
      cryptoObj.getRandomValues(bucket);
      value = bucket[0];
    } while (value >= limit);
    return value % max;
  }
  return Math.floor(Math.random() * max);
}

export interface PasswordOptions {
  length?: number;
  symbols?: boolean;
}

/** Cryptographically random password with at least one uppercase, lowercase, digit (and symbol). */
export function randomPassword(options: PasswordOptions = {}): string {
  const { length = 14, symbols = true } = options;
  const pools = [UPPER, LOWER, DIGITS, ...(symbols ? [SYMBOLS] : [])];
  const all = pools.join('');
  const size = Math.max(length, pools.length);
  const chars: string[] = pools.map((pool) => pool.charAt(randomInt(pool.length)));
  while (chars.length < size) {
    chars.push(all.charAt(randomInt(all.length)));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: 'danger' | 'warning' | 'success' | 'primary';
}

export function passwordStrength(password: string, minLength = 8): PasswordStrength {
  const value = password ?? '';
  if (!value) return { score: 0, label: '未输入', tone: 'danger' };
  let points = 0;
  if (value.length >= minLength) points += 1;
  if (value.length >= Math.max(12, minLength + 4)) points += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) points += 1;
  if (/\d/.test(value)) points += 1;
  if (/[^A-Za-z0-9]/.test(value)) points += 1;
  let score: PasswordStrength['score'];
  if (value.length < minLength) {
    score = 0;
  } else if (points <= 2) {
    score = 1;
  } else if (points === 3) {
    score = 2;
  } else if (points === 4) {
    score = 3;
  } else {
    score = 4;
  }
  const labels: Record<number, string> = {
    0: `太短（至少 ${minLength} 位）`,
    1: '较弱',
    2: '一般',
    3: '良好',
    4: '强',
  };
  const tones: Record<number, PasswordStrength['tone']> = {
    0: 'danger',
    1: 'danger',
    2: 'warning',
    3: 'primary',
    4: 'success',
  };
  return { score, label: labels[score], tone: tones[score] };
}
