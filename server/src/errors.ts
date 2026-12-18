import { ResultCodeError } from 'ldapts';

export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, code = 'VALIDATION_ERROR', details?: unknown): AppError {
  return new AppError(400, code, message, details);
}

export function notFound(message = '未找到对应的目录条目'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflict(code: string, message: string, details?: unknown): AppError {
  return new AppError(409, code, message, details);
}

/** Translate ldapts / LDAP result code errors into user-facing AppError. */
export function translateLdapError(error: unknown, fallbackMessage?: string): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ResultCodeError) {
    const code = error.code;
    switch (code) {
      case 49:
        return new AppError(401, 'UNAUTHENTICATED', '账号或密码不正确，或登录凭据已失效');
      case 50:
        return new AppError(403, 'LDAP_INSUFFICIENT_ACCESS', '当前账号没有执行该操作的权限（请检查目录 ACL 授权）');
      case 32:
        return new AppError(404, 'NOT_FOUND', '目录条目不存在或已被删除');
      case 68:
        return conflict('CONFLICT', '目录条目已存在，请检查名称是否重复');
      case 65:
        return new AppError(400, 'LDAP_SCHEMA_ERROR', '属性不符合目录 Schema 约束，请检查必填项与格式');
      case 34:
        return new AppError(400, 'INVALID_DN', '目录条目名称格式不正确，请检查后重试');
      case 64:
        return new AppError(400, 'LDAP_SCHEMA_ERROR', '命名违反目录规范，请检查名称');
      case 67:
        return new AppError(400, 'LDAP_SCHEMA_ERROR', '该条目不允许包含所提交的属性');
      case 53:
        return new AppError(409, 'LDAP_REFUSED', '目录服务拒绝执行该操作，请检查约束条件（例如名称已存在或权限不足）');
      case 16:
        return new AppError(400, 'LDAP_NO_ATTRIBUTE', '要删除的属性当前不存在');
      case 21:
        return new AppError(400, 'LDAP_SCHEMA_ERROR', '目录条目结构不支持该修改');
      case 11:
        return new AppError(409, 'LDAP_LIMIT', '目录查询超出服务端限制');
      case 4:
        return new AppError(504, 'LDAP_TIMEOUT', '目录服务响应超时，请检查 LDAP 地址、端口、网络或 TLS CA 后重试');
      case 52:
        return new AppError(503, 'LDAP_UNAVAILABLE', '目录服务暂时不可用，请稍后重试');
      case 81:
        return new AppError(503, 'LDAP_UNAVAILABLE', '无法连接目录服务，请检查 LDAP 地址、端口、网络或 TLS CA');
      default:
        return new AppError(502, 'LDAP_ERROR', fallbackMessage || `目录服务返回错误（LDAP ${code}：${error.message}）`, {
          ldapCode: code,
        });
    }
  }
  if (error instanceof Error) {
    if (/timeout|timed out/i.test(error.message)) {
      return new AppError(504, 'LDAP_TIMEOUT', '目录服务响应超时，请检查 LDAP 地址、端口、网络或 TLS CA 后重试');
    }
    if (/certificate|self[- ]signed|unable to verify|CERT_|ERR_TLS|SSL routines|TLS handshake/i.test(error.message)) {
      return new AppError(
        400,
        'LDAP_TLS_ERROR',
        'TLS 证书校验失败；如使用自签证书，请提供 CA 证书（PEM），并确认连接地址与证书中的主机名/IP 匹配',
      );
    }
    if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|ECONNRESET|EPIPE|socket hang up|connect ECONN/i.test(error.message)) {
      return new AppError(503, 'LDAP_UNAVAILABLE', '无法连接目录服务，请检查 LDAP 地址、端口、网络或 TLS CA 后重试');
    }
  }
  return new AppError(500, 'INTERNAL', fallbackMessage || '服务器内部错误，请稍后重试');
}

/** RFC 4515 filter value escaping. */
export function escapeFilter(value: string): string {
  return value.replace(/[\0\\*()]/g, (ch) => {
    switch (ch) {
      case '\0':
        return '\\00';
      case '\\':
        return '\\5c';
      case '*':
        return '\\2a';
      case '(':
        return '\\28';
      case ')':
        return '\\29';
      default:
        return ch;
    }
  });
}

/** Escape an RDN attribute value (RFC 4514). */
export function escapeRdnValue(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]!;
    if (i === 0 && (ch === ' ' || ch === '#')) {
      out += `\\${ch}`;
      continue;
    }
    if (i === value.length - 1 && ch === ' ') {
      out += '\\ ';
      continue;
    }
    if (ch === ',' || ch === '+' || ch === '"' || ch === '\\' || ch === '<' || ch === '>' || ch === ';' || ch === '=') {
      out += `\\${ch}`;
      continue;
    }
    if (ch === '\0') {
      out += '\\00';
      continue;
    }
    out += ch;
  }
  return out;
}

/** Split a DN into RDN strings, respecting backslash escapes and quotes. */
export function splitDn(dn: string): string[] {
  const parts: string[] = [];
  let current = '';
  let escaped = false;
  let quoted = false;
  for (const ch of dn) {
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      quoted = !quoted;
      current += ch;
      continue;
    }
    if (ch === ',' && !quoted) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);
  return parts.map((p) => p.trim());
}

/** Return the parent DN, or '' for a root DN. */
export function parentDn(dn: string): string {
  const parts = splitDn(dn);
  return parts.slice(1).join(',');
}

/** Extract unescaped value of an RDN like `cn=研发中心` or `uid=linchen`. */
export function rdnValue(rdn: string): string {
  let escaped = false;
  let result = '';
  let seenEquals = false;
  for (const ch of rdn) {
    if (!seenEquals) {
      if (ch === '=') seenEquals = true;
      continue;
    }
    if (escaped) {
      result += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    result += ch;
  }
  return result;
}

export function rdnAttribute(rdn: string): string {
  const index = rdn.indexOf('=');
  return index === -1 ? '' : rdn.slice(0, index).trim();
}

export function normalizeDn(dn: string): string {
  return dn.trim().toLowerCase();
}

export function isDnInSubtree(dn: string, base: string): boolean {
  const d = normalizeDn(dn);
  const b = normalizeDn(base);
  return d === b || d.endsWith(`,${b}`);
}
