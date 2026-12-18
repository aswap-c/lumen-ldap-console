import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { config } from './config.js';
import { getConnectionLabel, getContextActor } from './context.js';
import { defaultRequestContext } from './connection.js';
import type { AuditCategory, AuditEvent, AuditResult } from './types.js';

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'auth.login': '登录控制台',
  'auth.logout': '退出登录',
  'auth.login_failed': '登录失败',
  'auth.password.change': '修改密码',
  'user.create': '创建用户',
  'user.update': '更新用户',
  'user.delete': '删除用户',
  'user.password.reset': '重置用户密码',
  'user.ldap_admin.grant': '授予 LDAP 管理员',
  'user.ldap_admin.revoke': '移除 LDAP 管理员',
  'group.create': '创建用户组',
  'group.update': '更新用户组',
  'group.delete': '删除用户组',
  'service.create': '创建服务账号',
  'service.update': '更新服务账号',
  'service.delete': '删除服务账号',
  'service.password.reset': '重置服务账号凭据',
  'ou.create': '创建部门',
  'ou.update': '编辑部门',
  'ou.delete': '删除部门',
  'system.export_ldif': '导出目录 LDIF',
  'system.export_audit': '导出审计日志',
};

export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  auth: '认证',
  user: '用户',
  group: '用户组',
  service: '服务账号',
  ou: '组织架构',
  system: '系统',
};

export interface AuditInput {
  connection?: string;
  actor?: string;
  actorName?: string;
  category: AuditCategory;
  action: string;
  target?: string;
  targetDn?: string;
  result?: AuditResult;
  ip?: string;
  detail?: string;
}

export interface AuditQuery {
  category?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

function shanghaiDateKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function lastNDays(days: number, now = new Date()): Array<{ date: string; label: string; start: number; end: number }> {
  const out: Array<{ date: string; label: string; start: number; end: number }> = [];
  const todayKey = shanghaiDateKey(now);
  const todayStart = Date.parse(`${todayKey}T00:00:00+08:00`);
  for (let i = days - 1; i >= 0; i -= 1) {
    const start = todayStart - i * 86400000;
    const end = start + 86400000;
    const key = shanghaiDateKey(new Date(start + 12 * 3600000));
    const [, month, day] = key.split('-');
    out.push({ date: key, label: `${month}/${day}`, start, end });
  }
  return out;
}

export class AuditStore {
  private events: AuditEvent[] = [];
  private sequence = 0;

  constructor(private readonly file: string) {
    mkdirSync(path.dirname(file), { recursive: true });
    this.load();
  }

  private load(): void {
    const rotated = `${this.file}.1`;
    const loaded: AuditEvent[] = [];
    for (const target of [rotated, this.file]) {
      if (!existsSync(target)) continue;
      try {
        const content = readFileSync(target, 'utf8');
        for (const line of content.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const parsed = JSON.parse(trimmed) as AuditEvent;
            if (parsed && parsed.id && parsed.ts) {
              if (typeof parsed.connection !== 'string') parsed.connection = '';
              loaded.push(parsed);
            }
          } catch {
            // Skip malformed lines; audit file must never break the console.
          }
        }
      } catch {
        // Ignore unreadable audit files at startup.
      }
    }
    loaded.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    this.events = loaded.slice(-10000);
  }

  private rotateIfNeeded(): void {
    try {
      if (!existsSync(this.file)) return;
      if (statSync(this.file).size < config.auditMaxBytes) return;
      const rotated = `${this.file}.1`;
      renameSync(this.file, rotated);
      writeFileSync(this.file, '', { mode: 0o600 });
    } catch {
      // Rotation is best-effort; logging continues even if rotation fails.
    }
  }

  log(input: AuditInput): AuditEvent {
    this.sequence = (this.sequence + 1) % 10000;
    const now = new Date();
    const id = `evt_${now.getTime().toString(36)}_${String(this.sequence).padStart(4, '0')}_${randomBytes(2).toString('hex')}`;
    const actor = getContextActor();
    const event: AuditEvent = {
      id,
      ts: now.toISOString(),
      connection: input.connection ?? getConnectionLabel(),
      actor: input.actor ?? actor?.dn ?? 'unknown',
      actorName: input.actorName ?? actor?.name ?? '',
      category: input.category,
      action: input.action,
      actionLabel: AUDIT_ACTION_LABELS[input.action] ?? input.action,
      target: input.target ?? '',
      targetDn: input.targetDn ?? '',
      result: input.result ?? 'success',
      ip: input.ip ?? '',
      detail: input.detail ?? '',
    };
    this.events.push(event);
    if (this.events.length > 10000) this.events.shift();
    try {
      this.rotateIfNeeded();
      appendFileSync(this.file, `${JSON.stringify(event)}\n`, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Audit persistence is best-effort; do not fail the user's operation.
    }
    return event;
  }

  all(): AuditEvent[] {
    return this.events;
  }

  count(): number {
    return this.events.length;
  }

  /** Legacy events (written before v1.1) have no connection and belong to the default target. */
  private matchesConnection(event: AuditEvent, connection?: string): boolean {
    if (!connection) return true;
    if (event.connection === connection) return true;
    if (!event.connection) return connection === defaultRequestContext().connectionLabel;
    return false;
  }

  recent(limit: number, connection?: string): AuditEvent[] {
    return this.events
      .filter((event) => this.matchesConnection(event, connection))
      .slice(-limit)
      .reverse();
  }

  activity(days = 7, connection?: string): Array<{ date: string; label: string; count: number }> {
    const ranges = lastNDays(days);
    return ranges.map((range) => ({
      date: range.date,
      label: range.label,
      count: this.events.filter((event) => {
        if (!this.matchesConnection(event, connection)) return false;
        const ts = Date.parse(event.ts);
        return ts >= range.start && ts < range.end;
      }).length,
    }));
  }

  private filter(query: AuditQuery): AuditEvent[] {
    const category = (query.category ?? '').trim();
    const q = (query.q ?? '').trim().toLowerCase();
    return this.events.filter((event) => {
      if (category && category !== 'all' && event.category !== category) return false;
      if (q) {
        const haystack = `${event.connection} ${event.actor} ${event.actorName} ${event.target} ${event.targetDn} ${event.detail} ${event.actionLabel} ${event.action} ${event.ip}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  query(query: AuditQuery): {
    items: AuditEvent[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    stats: { today: number; week: number; failures: number; logins: number };
    categories: Array<{ key: AuditCategory; label: string; count: number }>;
  } {
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 12));
    const filtered = this.filter(query).slice().reverse();
    const total = filtered.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
    const page = Math.min(Math.max(1, query.page ?? 1), Math.max(1, totalPages));
    const start = (page - 1) * pageSize;
    const todayKey = shanghaiDateKey(new Date());
    const weekRanges = lastNDays(7);
    const weekStart = weekRanges[0]?.start ?? 0;
    const stats = {
      today: this.events.filter((event) => shanghaiDateKey(new Date(event.ts)) === todayKey).length,
      week: this.events.filter((event) => {
        const ts = Date.parse(event.ts);
        return ts >= weekStart;
      }).length,
      failures: this.events.filter((event) => event.result === 'failure').length,
      logins: this.events.filter((event) => event.action === 'auth.login' && event.result === 'success').length,
    };
    const categories = (Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[]).map((key) => ({
      key,
      label: AUDIT_CATEGORY_LABELS[key],
      count: this.events.filter((event) => event.category === key).length,
    }));
    return {
      items: filtered.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages,
      stats,
      categories,
    };
  }
}

function csvEscape(value: string): string {
  let text = value ?? '';
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) in user-controlled fields.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function auditToCsv(events: AuditEvent[]): string {
  const header = ['时间（Asia/Shanghai）', '连接', '分类', '动作', '动作标识', '操作人', '操作人 DN', '操作对象', '对象 DN', '结果', 'IP', '详情'];
  const lines = [header.map(csvEscape).join(',')];
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  for (const event of events) {
    lines.push(
      [
        formatter.format(new Date(event.ts)).replace(/\//g, '-'),
        event.connection ?? '',
        AUDIT_CATEGORY_LABELS[event.category] ?? event.category,
        event.actionLabel,
        event.action,
        event.actorName || event.actor,
        event.actor || '',
        event.target,
        event.targetDn,
        event.result === 'success' ? '成功' : '失败',
        event.ip,
        event.detail,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function exportAuditCsv(query: AuditQuery): { csv: string; count: number } {
  const category = (query.category ?? '').trim();
  const q = (query.q ?? '').trim().toLowerCase();
  const filtered = store
    .all()
    .filter((event) => {
      if (category && category !== 'all' && event.category !== category) return false;
      if (q) {
        const haystack = `${event.connection} ${event.actor} ${event.actorName} ${event.target} ${event.targetDn} ${event.detail} ${event.actionLabel} ${event.action} ${event.ip}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .slice()
    .reverse();
  return { csv: auditToCsv(filtered), count: filtered.length };
}

export const store = new AuditStore(config.auditFile);
