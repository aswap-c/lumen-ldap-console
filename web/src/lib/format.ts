/** Formatting helpers. All absolute dates are rendered in Asia/Shanghai. */

const TZ = 'Asia/Shanghai';

const partsFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface DateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function shanghaiParts(input: string | number | Date): DateParts | null {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  const map: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatFullDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const p = shanghaiParts(iso);
  if (!p) return '—';
  return `${p.year}年${p.month}月${p.day}日 ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const p = shanghaiParts(iso);
  if (!p) return '—';
  return `${p.year}年${p.month}月${p.day}日 ${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const p = shanghaiParts(iso);
  if (!p) return '—';
  return `${p.year}年${p.month}月${p.day}日`;
}

export function formatMonthDay(iso?: string | null): string {
  if (!iso) return '—';
  const p = shanghaiParts(iso);
  if (!p) return '—';
  return `${p.month}月${p.day}日`;
}

/** `MM-DD HH:mm:ss` (Asia/Shanghai) — audit table timestamp. */
export function formatShortDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const p = shanghaiParts(iso);
  if (!p) return '—';
  return `${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

export function formatClock(iso?: string | null): string {
  if (!iso) return '—';
  const p = shanghaiParts(iso);
  if (!p) return '—';
  return `${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

/** Relative time in Chinese: 刚刚 / N 分钟前 / N 小时前 / 昨天 / N 天前 / M月D日 */
export function formatRelative(iso?: string | null, now: number = Date.now()): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const diff = now - t;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 172_800_000) return '昨天';
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  const p = shanghaiParts(iso);
  if (!p) return '—';
  const today = shanghaiParts(new Date());
  if (today && today.year !== p.year) return `${p.year}年${p.month}月${p.day}日`;
  return `${p.month}月${p.day}日`;
}

/** `12月16日 · 周三` for the overview date chip. */
export function todayLabel(now: Date = new Date()): string {
  const p = shanghaiParts(now);
  if (!p) return '';
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][
    new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()
  ];
  return `${p.month}月${p.day}日 · ${weekday}`;
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5 || h >= 18) return '晚上好';
  if (h < 12) return '早上好';
  return '下午好';
}

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return new Intl.NumberFormat('zh-CN').format(n);
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 10) return `${ms.toFixed(1)} ms`;
  return `${Math.round(ms)} ms`;
}

/** YYYYMMDD-HHmm in Asia/Shanghai for fallback export filenames. */
export function fileStamp(now: Date = new Date()): string {
  const p = shanghaiParts(now);
  if (!p) return 'export';
  return `${p.year}${pad2(p.month)}${pad2(p.day)}-${pad2(p.hour)}${pad2(p.minute)}`;
}

/** `2026-12-16` in Asia/Shanghai. */
export function isoDate(now: Date = new Date()): string {
  const p = shanghaiParts(now);
  if (!p) return '';
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/** Avatar initials: first CJK char for Chinese names, first letter uppercase for latin names. */
export function initials(name?: string | null): string {
  const s = (name ?? '').trim();
  if (!s) return '?';
  if (/[\u3400-\u9fff]/.test(s)) return s.replace(/\s+/g, '').charAt(0);
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

/**
 * Derive LDAP `sn` / `givenName` from the display name (`cn`).
 * - Chinese name: first character -> sn, the rest -> givenName (林辰 -> sn 林, givenName 辰)
 * - Latin name: last word -> sn, preceding words -> givenName (John Smith -> sn Smith, givenName John)
 */
export function splitName(cn: string): { sn: string; givenName: string } {
  const s = cn.trim().replace(/\s+/g, ' ');
  if (!s) return { sn: '', givenName: '' };
  if (/\s/.test(s)) {
    const parts = s.split(' ');
    return { sn: parts[parts.length - 1], givenName: parts.slice(0, -1).join(' ') };
  }
  if (/^[\u3400-\u9fff]+$/.test(s)) {
    return { sn: s.charAt(0), givenName: s.slice(1) };
  }
  return { sn: s, givenName: '' };
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const UID_RE = /^[a-zA-Z][a-zA-Z0-9._-]{1,31}$/;
export const SERVICE_CN_RE = /^[a-z][a-z0-9._-]{1,31}$/;
export const OU_NAME_FORBIDDEN_RE = /[,=+\\"<>;]/;

export function parseListParam(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
