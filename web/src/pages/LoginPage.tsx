import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  Info,
  KeyRound,
  Network,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  Trash2,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { ApiError, errorMessage } from '../lib/api';
import {
  hostFromUrl,
  isLdapsUrl,
  normalizeLdapUrl,
  readSavedConnections,
  removeSavedConnection,
  upsertSavedConnection,
  writeSavedConnections,
  type SavedConnection,
} from '../lib/connections';
import { cx, formatLatency } from '../lib/format';
import { useDocumentTitle, useHealth, type HealthState } from '../lib/hooks';
import { safeFromPath } from '../lib/nav';
import { useToast } from '../lib/toast';
import type {
  LoginConnectionInput,
  ServerInfo,
  SessionDefaults,
} from '../lib/types';
import { Button } from '../components/Button';
import { Field, PasswordInput, TextArea, TextInput } from '../components/Inputs';
import { BrandLockup, Sparkle } from '../components/Logo';
import { InlineAlert, LiveDot } from '../components/Misc';

/* ------------------------------------------------------------------ */
/*  Decorative star field (deterministic, purely visual)               */
/* ------------------------------------------------------------------ */

const STARS = Array.from({ length: 48 }, (_, index) => {
  const a = Math.abs(Math.sin((index + 1) * 12.9898) * 43758.5453);
  const b = Math.abs(Math.sin((index + 3) * 78.233) * 43758.5453);
  const x = (a - Math.floor(a)) * 100;
  const y = (b - Math.floor(b)) * 100;
  const size = index % 9 === 0 ? 2 : index % 4 === 0 ? 1.5 : 1;
  const opacity = 0.1 + ((index * 37) % 45) / 100;
  return {
    left: `${x.toFixed(2)}%`,
    top: `${y.toFixed(2)}%`,
    width: `${size}px`,
    height: `${size}px`,
    opacity,
    animationDelay: `${((index * 7) % 40) / 10}s`,
  };
});

/* ------------------------------------------------------------------ */
/*  Service status pill (health on default URL / neutral on manual)     */
/* ------------------------------------------------------------------ */

function ServiceStatusPill({
  health,
  onDark,
  mode,
}: {
  health: HealthState;
  onDark?: boolean;
  mode: 'health' | 'manual';
}) {
  const base =
    'inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[11.5px] font-medium leading-none backdrop-blur-md transition-colors';

  if (mode === 'manual') {
    return (
      <div
        className={cx(
          base,
          onDark
            ? 'border-amber-300/20 bg-amber-300/[0.06] text-amber-100/80'
            : 'border-warning/30 bg-warning/[0.07] text-warning-ink',
        )}
        title="服务器地址与默认连接不同；提交时才会校验该地址"
      >
        <LiveDot tone="amber" pulse={false} />
        <span>登录时校验连接</span>
      </div>
    );
  }

  const online = health.status === 'online';
  const loading = health.status === 'loading';
  const tone = online ? 'emerald' : loading ? 'amber' : 'rose';
  const label = online ? '目录服务在线' : loading ? '正在检测目录服务' : '目录服务暂不可达';

  return (
    <button
      type="button"
      onClick={health.refresh}
      title="点击重新检测服务状态"
      className={cx(
        base,
        'focus-visible:outline-none focus-visible:ring-2',
        onDark
          ? 'border-white/[0.09] bg-white/[0.05] text-white/75 hover:bg-white/[0.09] focus-visible:ring-indigo-300/60'
          : 'border-line bg-surface text-ink-2 shadow-[var(--shadow-sm)] hover:bg-surface-2 focus-visible:ring-primary/40',
      )}
    >
      <LiveDot tone={tone} pulse={online} />
      <span>{label}</span>
      {online ? (
        <>
          <span className={cx('h-3 w-px', onDark ? 'bg-white/15' : 'bg-line')} aria-hidden="true" />
          <span className="num text-[11px] font-semibold tabular-nums">
            {formatLatency(health.latencyMs)}
          </span>
        </>
      ) : null}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Constellation art                                                  */
/* ------------------------------------------------------------------ */

const SATELLITES: {
  label: string;
  sub: string;
  icon: LucideIcon;
  tone: string;
  position: string;
  delay: string;
}[] = [
  {
    label: '用户',
    sub: '身份与访问',
    icon: Users,
    tone: 'bg-indigo-400/20 text-indigo-200',
    position: 'left-[0%] top-[11%]',
    delay: '0s',
  },
  {
    label: '用户组',
    sub: '团队与授权',
    icon: UsersRound,
    tone: 'bg-emerald-400/20 text-emerald-200',
    position: 'right-[-1%] top-[19%]',
    delay: '-2.2s',
  },
  {
    label: '服务账号',
    sub: '应用与自动化',
    icon: KeyRound,
    tone: 'bg-amber-400/20 text-amber-200',
    position: 'left-[2%] bottom-[11%]',
    delay: '-3.8s',
  },
  {
    label: '组织架构',
    sub: '部门与层级',
    icon: Network,
    tone: 'bg-sky-400/20 text-sky-200',
    position: 'right-[1%] bottom-[8%]',
    delay: '-5.2s',
  },
];

type VisualState = 'online' | 'loading' | 'offline' | 'manual';

const VISUAL_STATUS: Record<
  VisualState,
  { label: string; tone: 'emerald' | 'amber' | 'rose'; pulse: boolean }
> = {
  online: { label: '目录服务运行正常', tone: 'emerald', pulse: true },
  loading: { label: '正在检测目录服务', tone: 'amber', pulse: false },
  offline: { label: '目录服务暂不可达', tone: 'rose', pulse: false },
  manual: { label: '登录时校验连接', tone: 'amber', pulse: false },
};

function Constellation({ baseLabel, state }: { baseLabel: string; state: VisualState }) {
  const status = VISUAL_STATUS[state];
  const dim = state === 'offline';
  return (
    <div
      className={cx(
        'relative aspect-square w-[min(88%,536px)] transition-[opacity,filter] duration-700',
        dim && 'opacity-60 saturate-[0.65]',
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 520 520" className="absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <radialGradient id="constellation-core" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#818CF8" stopOpacity="0.5" />
            <stop offset="0.55" stopColor="#6366F1" stopOpacity="0.16" />
            <stop offset="1" stopColor="#6366F1" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="constellation-arc" x1="80" y1="80" x2="440" y2="440" gradientUnits="userSpaceOnUse">
            <stop stopColor="#818CF8" />
            <stop offset="0.5" stopColor="#22D3EE" />
            <stop offset="1" stopColor="#818CF8" stopOpacity="0.2" />
          </linearGradient>
          <radialGradient id="constellation-halo" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#A5B4FC" stopOpacity="0.25" />
            <stop offset="1" stopColor="#A5B4FC" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* ambient halos */}
        <circle cx="260" cy="260" r="250" fill="url(#constellation-halo)" />
        <circle cx="260" cy="260" r="112" fill="url(#constellation-core)" />

        {/* orbit rings */}
        <circle cx="260" cy="260" r="232" fill="none" stroke="rgba(255,255,255,0.055)" strokeWidth="1" />
        <circle cx="260" cy="260" r="166" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
        <g
          className="animate-spin-slow"
          style={{ transformBox: 'view-box', transformOrigin: '260px 260px' }}
        >
          <circle
            cx="260"
            cy="260"
            r="200"
            fill="none"
            stroke="url(#constellation-arc)"
            strokeWidth="1.1"
            strokeDasharray="2 10"
            strokeLinecap="round"
          />
          <circle
            cx="260"
            cy="260"
            r="200"
            fill="none"
            stroke="url(#constellation-arc)"
            strokeWidth="1.6"
            strokeDasharray="64 1192"
            strokeLinecap="round"
            opacity="0.85"
          />
          <circle cx="460" cy="260" r="3" fill="#A5B4FC" />
        </g>
        <g
          className="animate-spin-slower"
          style={{ transformBox: 'view-box', transformOrigin: '260px 260px' }}
        >
          <circle
            cx="260"
            cy="260"
            r="166"
            fill="none"
            stroke="rgba(129,140,248,0.35)"
            strokeWidth="1"
            strokeDasharray="40 1002"
            strokeLinecap="round"
          />
          <circle cx="94" cy="260" r="2.2" fill="#67E8F9" />
        </g>

        {/* pulse rings around the core */}
        <circle
          cx="260"
          cy="260"
          r="58"
          fill="none"
          stroke="rgba(165,180,252,0.5)"
          strokeWidth="1"
          className="animate-orbit-pulse"
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        />
        <circle
          cx="260"
          cy="260"
          r="58"
          fill="none"
          stroke="rgba(103,232,249,0.38)"
          strokeWidth="1"
          className="animate-orbit-pulse"
          style={{ transformBox: 'fill-box', transformOrigin: 'center', animationDelay: '1.7s' }}
        />

        {/* connector paths to satellites */}
        {[
          'M260 260 C 212 214 170 164 118 122',
          'M260 260 C 318 220 368 174 410 144',
          'M260 260 C 208 312 166 362 116 404',
          'M260 260 C 320 314 372 370 414 412',
        ].map((path, index) => (
          <g key={path}>
            <path d={path} fill="none" stroke="rgba(255,255,255,0.11)" strokeWidth="1" />
            <path
              d={path}
              fill="none"
              stroke="rgba(165,180,252,0.65)"
              strokeWidth="1.2"
              strokeDasharray="3 9"
              strokeLinecap="round"
              className="animate-dash"
              style={{ animationDelay: `${index * -0.7}s` }}
            />
          </g>
        ))}

        {/* tiny drifting specks */}
        <circle cx="180" cy="330" r="1.4" fill="#A5B4FC" opacity="0.7" />
        <circle cx="342" cy="198" r="1.4" fill="#67E8F9" opacity="0.7" />
        <circle cx="360" cy="330" r="1.2" fill="#A5B4FC" opacity="0.5" />
        <circle cx="160" cy="200" r="1.2" fill="#67E8F9" opacity="0.5" />
      </svg>

      {/* Core node */}
      <div className="absolute left-1/2 top-1/2 flex w-[min(86%,360px)] -translate-x-1/2 -translate-y-1/2 flex-col items-center">
        <span className="mb-4 text-[9px] font-semibold uppercase tracking-[0.28em] text-white/35">
          Directory Root
        </span>
        <div className="relative flex h-[84px] w-[84px] items-center justify-center">
          <span className="absolute inset-[-16px] rounded-full border border-indigo-300/15" />
          <span className="absolute inset-[-38px] rounded-full border border-indigo-300/[0.07]" />
          <span className="absolute inset-0 rounded-full bg-indigo-500/45 blur-2xl" />
          <span className="relative flex h-[76px] w-[76px] items-center justify-center rounded-full border border-white/20 bg-[radial-gradient(circle_at_32%_26%,rgba(199,210,254,0.95),rgba(99,102,241,0.92)_42%,rgba(30,27,75,0.96)_100%)] shadow-[0_0_54px_rgba(99,102,241,0.6),inset_0_1px_1px_rgba(255,255,255,0.42)]">
            <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_16px_5px_rgba(224,231,255,0.9)]" />
          </span>
        </div>
        <div className="mt-5 flex max-w-full flex-col items-center gap-2">
          <span
            className="max-w-full truncate rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 font-mono text-[10.5px] leading-none text-white/80 backdrop-blur-md"
            title={baseLabel}
          >
            {baseLabel}
          </span>
          <span
            className={cx(
              'inline-flex items-center gap-1.5 text-[10px] leading-none',
              status.tone === 'emerald'
                ? 'text-emerald-300/80'
                : status.tone === 'amber'
                  ? 'text-amber-200/70'
                  : 'text-rose-300/80',
            )}
          >
            <LiveDot tone={status.tone} pulse={status.pulse} />
            {status.label}
          </span>
        </div>
      </div>

      {/* Satellite nodes */}
      {SATELLITES.map((satellite) => {
        const Icon = satellite.icon;
        return (
          <div
            key={satellite.label}
            className={cx('animate-float-slow absolute', satellite.position)}
            style={{ animationDelay: satellite.delay }}
          >
            <div className="flex items-center gap-2.5 rounded-[14px] border border-white/[0.09] bg-white/[0.055] px-3 py-2.5 shadow-[0_18px_44px_-20px_rgba(0,0,0,0.85)] backdrop-blur-md">
              <span className={cx('inline-flex h-8 w-8 items-center justify-center rounded-[9px]', satellite.tone)}>
                <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="flex flex-col">
                <span className="text-[12px] font-medium leading-tight text-white/88">{satellite.label}</span>
                <span className="mt-0.5 text-[9.5px] leading-tight text-white/38">{satellite.sub}</span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Form state & helpers                                               */
/* ------------------------------------------------------------------ */

interface LoginForm {
  url: string;
  baseDn: string;
  dn: string;
  password: string;
  connectionName: string;
  usersBaseDn: string;
  groupsBaseDn: string;
  servicesBaseDn: string;
  tlsCaPem: string;
  autoProvision: boolean;
}

type LoginField =
  | 'url'
  | 'baseDn'
  | 'dn'
  | 'password'
  | 'connectionName'
  | 'usersBaseDn'
  | 'groupsBaseDn'
  | 'servicesBaseDn'
  | 'tlsCaPem'
  | 'autoProvision';

type FieldErrors = Partial<Record<LoginField, string>>;

const FIELD_IDS: Record<LoginField, string> = {
  url: 'login-url',
  baseDn: 'login-baseDn',
  dn: 'login-dn',
  password: 'login-password',
  connectionName: 'login-connectionName',
  usersBaseDn: 'login-usersBaseDn',
  groupsBaseDn: 'login-groupsBaseDn',
  servicesBaseDn: 'login-servicesBaseDn',
  tlsCaPem: 'login-tlsCaPem',
  autoProvision: 'login-autoProvision',
};

const CONTAINER_FIELDS: LoginField[] = ['usersBaseDn', 'groupsBaseDn', 'servicesBaseDn'];
const CONNECTION_ONLY_FIELDS: LoginField[] = [
  'url',
  'baseDn',
  'dn',
  'connectionName',
  ...CONTAINER_FIELDS,
  'tlsCaPem',
  'autoProvision',
];

function trimmed(value: string): string {
  return (value ?? '').trim();
}

/** Default prefill from server `defaults` (falling back to session `server` fields). */
function buildDefaultForm(
  defaults: SessionDefaults | null,
  server: ServerInfo | null,
): LoginForm {
  return {
    url: trimmed(defaults?.url ?? server?.ldapUrl ?? ''),
    baseDn: trimmed(defaults?.baseDn ?? server?.baseDn ?? ''),
    dn: trimmed(defaults?.adminDn ?? server?.adminDn ?? ''),
    password: '',
    connectionName: trimmed(
      defaults?.name ?? server?.connectionName ?? server?.organization ?? '',
    ),
    usersBaseDn: trimmed(defaults?.usersBaseDn ?? server?.usersBaseDn ?? ''),
    groupsBaseDn: trimmed(defaults?.groupsBaseDn ?? server?.groupsBaseDn ?? ''),
    servicesBaseDn: trimmed(defaults?.servicesBaseDn ?? server?.servicesBaseDn ?? ''),
    tlsCaPem: '',
    autoProvision: defaults?.autoProvision ?? true,
  };
}

function formFromProfile(profile: SavedConnection): LoginForm {
  return {
    url: profile.url,
    baseDn: profile.baseDn,
    dn: profile.adminDn,
    password: '',
    connectionName: profile.name,
    usersBaseDn: profile.usersBaseDn ?? '',
    groupsBaseDn: profile.groupsBaseDn ?? '',
    servicesBaseDn: profile.servicesBaseDn ?? '',
    tlsCaPem: profile.tlsCaPem ?? '',
    autoProvision: profile.autoProvision ?? true,
  };
}

/* ------------------------------------------------------------------ */
/*  Login error mapping (field-level + top message + hints)            */
/* ------------------------------------------------------------------ */

interface MappedLoginError {
  message: string;
  hint?: string;
  fields: FieldErrors;
  expandAdvanced?: boolean;
  focus?: LoginField;
}

function normalizeFieldPath(raw: unknown): LoginField | null {
  if (typeof raw !== 'string') return null;
  const clean = raw
    .trim()
    .replace(/^body\./, '')
    .replace(/^connection\./, '')
    .replace(/^data\./, '');
  switch (clean) {
    case 'url':
      return 'url';
    case 'baseDn':
      return 'baseDn';
    case 'dn':
      return 'dn';
    case 'password':
      return 'password';
    case 'connectionName':
    case 'name':
      return 'connectionName';
    case 'usersBaseDn':
      return 'usersBaseDn';
    case 'groupsBaseDn':
      return 'groupsBaseDn';
    case 'servicesBaseDn':
      return 'servicesBaseDn';
    case 'tlsCaPem':
      return 'tlsCaPem';
    case 'autoProvision':
      return 'autoProvision';
    default:
      return null;
  }
}

function guessContainerField(message: string): LoginField | null {
  if (message.includes('服务')) return 'servicesBaseDn';
  if (message.includes('用户组')) return 'groupsBaseDn';
  if (message.includes('用户')) return 'usersBaseDn';
  return null;
}

function mapLoginError(err: unknown): MappedLoginError {
  if (!(err instanceof ApiError)) {
    return { message: errorMessage(err), fields: {} };
  }
  const code = err.code;
  const details = (err.details ?? {}) as {
    field?: unknown;
    fields?: unknown;
    missing?: unknown;
    issues?: unknown;
    namingContexts?: unknown;
    message?: unknown;
  };
  const rawMessage =
    (typeof details.message === 'string' && details.message.trim()) || err.message;
  const message = rawMessage || '连接目录失败，请检查填写内容后重试。';
  const fields: FieldErrors = {};
  let hint: string | undefined;
  let expandAdvanced = false;
  let focus: LoginField | undefined;

  const mark = (field: LoginField | null, text?: string) => {
    if (!field) return;
    if (!fields[field]) fields[field] = text || message;
    if (!focus) focus = field;
    if (field === 'tlsCaPem' || CONTAINER_FIELDS.includes(field)) expandAdvanced = true;
  };

  // 1) Zod issues: [{ path, message }] (path may be `connection.url`, `dn`, `password`, …)
  const issues = Array.isArray(details.issues) ? details.issues : [];
  for (const issue of issues) {
    if (!issue || typeof issue !== 'object') continue;
    const rec = issue as { path?: unknown; message?: unknown };
    const field = normalizeFieldPath(rec.path);
    const text = typeof rec.message === 'string' && rec.message.trim() ? rec.message : message;
    mark(field, text);
  }

  // 2) CONTAINER_MISSING: { fields: [...], missing: [{ field, label, dn }] }
  if (code === 'CONTAINER_MISSING') {
    expandAdvanced = true;
    const missing = Array.isArray(details.missing)
      ? details.missing.filter(
          (item): item is { field?: unknown; label?: unknown; dn?: unknown } =>
            Boolean(item) && typeof item === 'object',
        )
      : [];
    for (const item of missing) {
      const field = normalizeFieldPath(item.field);
      if (!field) continue;
      const label = typeof item.label === 'string' ? item.label : '';
      const dn = typeof item.dn === 'string' ? item.dn : '';
      mark(field, `容器不存在${label ? `（${label}）` : ''}${dn ? `：${dn}` : ''}`);
    }
    const detailFields = Array.isArray(details.fields) ? details.fields : [];
    for (const raw of detailFields) {
      const field = normalizeFieldPath(raw);
      if (field && !fields[field]) mark(field, message);
    }
    if (Object.keys(fields).length === 0) {
      const guessed = guessContainerField(message);
      if (guessed) mark(guessed, message);
    }
    hint = '容器不存在；可开启「自动创建缺失的容器」，或先在目录中创建对应容器后重试。';
  }

  // 3) details.field for single business errors
  if (Object.keys(fields).length === 0 && details.field) {
    mark(normalizeFieldPath(details.field));
  }

  // 4) CONTAINER_MISSING already expanded; details.fields can also carry container fields
  if (Object.keys(fields).length === 0 && Array.isArray(details.fields)) {
    for (const raw of details.fields) {
      const field = normalizeFieldPath(raw);
      if (field) mark(field, message);
    }
    if (Object.keys(fields).length > 0) expandAdvanced = true;
  }

  // 5) Code-based fallbacks when the backend did not attach a field
  if (Object.keys(fields).length === 0) {
    switch (code) {
      case 'INVALID_LDAP_URL':
      case 'LDAP_HOST_NOT_ALLOWED':
        mark('url');
        break;
      case 'BASE_DN_REQUIRED':
        mark('baseDn');
        break;
      case 'BASE_DN_NOT_FOUND':
        mark('baseDn');
        break;
      case 'ADMIN_DN_REQUIRED':
        mark('baseDn');
        break;
      case 'INVALID_DN':
        mark('dn');
        break;
      case 'INVALID_CONTAINER_DN':
      case 'CONTAINER_NOT_OU':
      case 'CONTAINER_PARENT_MISSING':
        expandAdvanced = true;
        mark(guessContainerField(message), message);
        break;
      case 'INVALID_CA_CERT':
      case 'LDAP_TLS_ERROR':
        expandAdvanced = true;
        mark('tlsCaPem', message);
        break;
      case 'UNAUTHENTICATED':
        focus = 'password';
        fields.password = message;
        break;
      default:
        break;
    }
  }

  // 6) Code-specific hints (independent of whether a field error was attached).
  if (!hint) {
    switch (code) {
      case 'BASE_DN_REQUIRED': {
        const contexts = Array.isArray(details.namingContexts)
          ? details.namingContexts.filter((v): v is string => typeof v === 'string')
          : [];
        hint = contexts.length
          ? `探测到多个 namingContext：${contexts.join('、')}。请填写 Base DN 后重试。`
          : '无法自动探测 Base DN，请填写 Base DN 后重试。';
        break;
      }
      case 'ADMIN_DN_REQUIRED':
        hint = '请填写 Base DN，或改用完整管理员 DN（如 cn=admin,dc=example,dc=com）。';
        break;
      case 'INVALID_CA_CERT':
      case 'LDAP_TLS_ERROR':
        hint = '自签证书请在「高级连接选项」填写 PEM 格式 CA 证书；不填写则按系统信任链校验。';
        break;
      case 'LDAP_UNAVAILABLE':
      case 'LDAP_TIMEOUT':
      case 'LDAP_ERROR':
        hint = '请检查服务器地址、端口、网络连通性或 TLS CA 配置后重试。';
        break;
      case 'LDAP_INSUFFICIENT_ACCESS':
        hint = '当前账号没有在目录中创建容器或执行该操作的权限；可关闭「自动创建缺失的容器」或更换有权限的账号。';
        break;
      case 'ADMIN_WRITE_REQUIRED':
        hint = '此入口仅允许具备目录写权限的 LDAP 管理员登录；普通用户 / 首次登录 / 密码过期请前往「修改密码」页面（/account，无需登录）。';
        break;
      case 'PASSWORD_CHANGE_REQUIRED':
        hint = '首次登录或密码已过期，请前往「修改密码」页面（/account，无需登录）修改密码后再登录。';
        break;
      case 'ADMIN_REQUIRED':
        hint = '当前账号只有普通用户权限，请前往「修改密码」页面（/account，无需登录）修改密码。';
        break;
      case 'ADMIN_CHECK_UNSUPPORTED':
        hint = '目录未按标准校验权限，无法确认管理员写权限；请更换管理员账号或目录后重试。';
        break;
      default:
        if (err.status === 0) {
          hint = '无法连接控制台服务，请确认后端已启动；同时检查 LDAP 地址与本地网络。';
        }
    }
  }

  // Keep container-related / CA errors visible by opening the advanced panel.
  if (focus && (focus === 'tlsCaPem' || CONTAINER_FIELDS.includes(focus))) expandAdvanced = true;

  return {
    message,
    hint,
    fields,
    expandAdvanced,
    focus,
  };
}

/* ------------------------------------------------------------------ */
/*  Target helpers                                                     */
/* ------------------------------------------------------------------ */

/** True when the form still targets the default URL *and* Base DN. */
function matchesDefaultTarget(
  form: Pick<LoginForm, 'url' | 'baseDn'>,
  defaultsForm: Pick<LoginForm, 'url' | 'baseDn'>,
): boolean {
  const urlNorm = normalizeLdapUrl(trimmed(form.url));
  const defaultNorm = normalizeLdapUrl(trimmed(defaultsForm.url));
  if (!urlNorm || urlNorm !== defaultNorm) return false;
  return trimmed(form.baseDn).toLowerCase() === trimmed(defaultsForm.baseDn).toLowerCase();
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export function LoginPage() {
  useDocumentTitle('登录');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, server, defaults, refreshSession } = useAuth();
  const health = useHealth(15000);
  const toast = useToast();

  const [profiles, setProfiles] = useState<SavedConnection[]>(() => readSavedConnections());
  const [selectedId, setSelectedId] = useState<string | null>(
    () => readSavedConnections()[0]?.id ?? null,
  );
  const [form, setForm] = useState<LoginForm>(() => {
    const saved = readSavedConnections();
    return saved.length > 0 ? formFromProfile(saved[0]) : buildDefaultForm(defaults, server);
  });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  // Top-level prefill of the default connection (used for comparisons and 恢复默认).
  const defaultForm = buildDefaultForm(defaults, server);

  const target = safeFromPath(searchParams.get('from'));
  const defaultUrl = trimmed(defaults?.url ?? server?.ldapUrl ?? '');
  const defaultNorm = normalizeLdapUrl(defaultUrl);
  const currentNorm = normalizeLdapUrl(form.url);
  const isDefaultTarget = Boolean(currentNorm) && currentNorm === defaultNorm;
  const online = health.status === 'online';
  const isLdaps = isLdapsUrl(form.url);
  const baseLabel = trimmed(form.baseDn) || '自动探测 Base DN';
  const visualState: VisualState = !isDefaultTarget
    ? 'manual'
    : health.status === 'online'
      ? 'online'
      : health.status === 'loading'
        ? 'loading'
        : 'offline';
  const pillMode: 'health' | 'manual' = isDefaultTarget ? 'health' : 'manual';

  // If the console was unreachable when the page loaded, refresh public server info once it is back.
  useEffect(() => {
    if (online && !server) void refreshSession();
  }, [online, server, refreshSession]);

  const focusField = (field: LoginField, delay = 30) => {
    window.setTimeout(() => {
      const el = document.getElementById(FIELD_IDS[field]);
      if (el instanceof HTMLElement) {
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }, delay);
  };

  const clearError = () => {
    if (error) setError(null);
    if (errorHint) setErrorHint(null);
  };

  const updateField = <K extends keyof LoginForm>(key: K, value: LoginForm[K]) => {
    setForm((prev) => {
      const next: LoginForm = { ...prev, [key]: value };
      if (key === 'url' || key === 'baseDn') {
        if (!matchesDefaultTarget(next, defaultForm)) {
          // The default connection's display name and containers belong to the
          // default target only — never leak them onto another directory / Base DN.
          if (trimmed(next.connectionName) === trimmed(defaultForm.connectionName)) {
            next.connectionName = '';
          }
          if (trimmed(next.usersBaseDn) === trimmed(defaultForm.usersBaseDn)) next.usersBaseDn = '';
          if (trimmed(next.groupsBaseDn) === trimmed(defaultForm.groupsBaseDn)) next.groupsBaseDn = '';
          if (trimmed(next.servicesBaseDn) === trimmed(defaultForm.servicesBaseDn)) {
            next.servicesBaseDn = '';
          }
        }
      }
      return next;
    });
    if (fieldErrors[key as LoginField]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key as LoginField];
        return next;
      });
    }
    clearError();
    if (CONNECTION_ONLY_FIELDS.includes(key as LoginField)) setSelectedId(null);
  };

  const handleSelectProfile = (profile: SavedConnection) => {
    setSelectedId(profile.id);
    setForm(formFromProfile(profile));
    setFieldErrors({});
    clearError();
    focusField('password', 40);
  };

  /** New connection / restore defaults: prefill from the default connection, clear password & errors. */
  const restoreDefaults = (focus: LoginField | null) => {
    setSelectedId(null);
    setForm(buildDefaultForm(defaults, server));
    setFieldErrors({});
    clearError();
    if (focus) focusField(focus, 40);
  };

  const handleNewConnection = () => {
    setAdvancedOpen(false);
    restoreDefaults('url');
  };

  const handleRestoreDefaults = () => {
    setAdvancedOpen(false);
    restoreDefaults('url');
  };

  const handleDeleteProfile = (profile: SavedConnection) => {
    const next = removeSavedConnection(profiles, profile.id);
    setProfiles(next);
    writeSavedConnections(next);
    if (selectedId === profile.id) {
      if (next.length > 0) {
        // Fall back to the next most recent saved connection.
        const fallback = next[0];
        setSelectedId(fallback.id);
        setForm(formFromProfile(fallback));
      } else {
        restoreDefaults(null);
      }
      setFieldErrors({});
      clearError();
    }
    toast.success('已删除保存的连接', `「${profile.name}」仅从本机浏览器移除；不影响目录服务`);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const nextErrors: FieldErrors = {};
    if (!trimmed(form.url)) nextErrors.url = '请输入 LDAP 服务器地址';
    if (!trimmed(form.dn)) nextErrors.dn = '请输入管理员 DN 或短名';
    if (!form.password) nextErrors.password = '请输入密码';
    if (form.tlsCaPem.trim().length > 16384) {
      nextErrors.tlsCaPem = 'CA 证书 PEM 文本不能超过 16KB';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const first = (Object.keys(nextErrors)[0] as LoginField) ?? 'url';
      if (first === 'tlsCaPem') setAdvancedOpen(true);
      focusField(first, first === 'tlsCaPem' ? 90 : 30);
      return;
    }

    setSubmitting(true);
    setError(null);
    setErrorHint(null);
    setFieldErrors({});

    const sameTarget = matchesDefaultTarget(form, defaultForm);
    // Default-prefilled name/containers are sent only while still targeting the
    // default URL + Base DN; on another target they are omitted so the server
    // derives them from that directory / Base DN.
    const shouldSend = (value: string, defaultPrefill: string) =>
      Boolean(value) && (value !== defaultPrefill || sameTarget);

    const connection: LoginConnectionInput = {
      url: trimmed(form.url),
      autoProvision: form.autoProvision,
    };
    if (
      shouldSend(trimmed(form.connectionName), trimmed(defaultForm.connectionName))
    ) {
      connection.name = trimmed(form.connectionName);
    }
    if (trimmed(form.baseDn)) connection.baseDn = trimmed(form.baseDn);
    if (shouldSend(trimmed(form.usersBaseDn), trimmed(defaultForm.usersBaseDn))) {
      connection.usersBaseDn = trimmed(form.usersBaseDn);
    }
    if (shouldSend(trimmed(form.groupsBaseDn), trimmed(defaultForm.groupsBaseDn))) {
      connection.groupsBaseDn = trimmed(form.groupsBaseDn);
    }
    if (shouldSend(trimmed(form.servicesBaseDn), trimmed(defaultForm.servicesBaseDn))) {
      connection.servicesBaseDn = trimmed(form.servicesBaseDn);
    }
    if (trimmed(form.tlsCaPem)) connection.tlsCaPem = trimmed(form.tlsCaPem);

    try {
      const srv = await login({ dn: trimmed(form.dn), password: form.password, connection });

      // Persist the normalized connection (never the password) for the next visit.
      const savedUrl = trimmed(srv.ldapUrl || trimmed(form.url));
      const savedBase = trimmed(srv.baseDn || '');
      const savedAdmin = trimmed(srv.adminDn || trimmed(form.dn));
      const profileName =
        trimmed(srv.connectionName || '') ||
        trimmed(form.connectionName) ||
        hostFromUrl(savedUrl) ||
        'LDAP 连接';
      const { list } = upsertSavedConnection(profiles, {
        name: profileName,
        url: savedUrl,
        baseDn: savedBase,
        adminDn: savedAdmin,
        usersBaseDn: trimmed(srv.usersBaseDn ?? '') || undefined,
        groupsBaseDn: trimmed(srv.groupsBaseDn ?? '') || undefined,
        servicesBaseDn: trimmed(srv.servicesBaseDn ?? '') || undefined,
        tlsCaPem: trimmed(form.tlsCaPem) || undefined,
        autoProvision: form.autoProvision,
      });
      setProfiles(list);
      setSelectedId(list[0]?.id ?? null);
      setForm((prev) => ({ ...prev, password: '' }));

      toast.success(
        `已连接 ${profileName}`,
        savedBase ? `${savedUrl} · ${savedBase}` : savedUrl,
      );
      navigate(target, { replace: true });
    } catch (err) {
      const mapped = mapLoginError(err);
      setError(mapped.message);
      setErrorHint(mapped.hint ?? null);
      setFieldErrors(mapped.fields);
      if (mapped.expandAdvanced) setAdvancedOpen(true);
      const focusTarget =
        mapped.focus ?? (Object.keys(mapped.fields)[0] as LoginField | undefined);
      if (focusTarget) {
        focusField(focusTarget, mapped.expandAdvanced ? 100 : 40);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const basePlaceholder = trimmed(form.baseDn) || '<Base DN>';
  const advancedCustomized =
    trimmed(form.connectionName) !== trimmed(defaultForm.connectionName) ||
    trimmed(form.usersBaseDn) !== trimmed(defaultForm.usersBaseDn) ||
    trimmed(form.groupsBaseDn) !== trimmed(defaultForm.groupsBaseDn) ||
    trimmed(form.servicesBaseDn) !== trimmed(defaultForm.servicesBaseDn) ||
    trimmed(form.tlsCaPem) !== trimmed(defaultForm.tlsCaPem) ||
    form.autoProvision !== defaultForm.autoProvision;
  const caInvalid = Boolean(fieldErrors.tlsCaPem);
  const containerGroupInvalid = CONTAINER_FIELDS.some((field) => Boolean(fieldErrors[field]));

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* ------------------------------ Form panel ------------------------------ */}
      <div className="login-panel relative flex min-h-dvh flex-col overflow-hidden lg:w-[46%] lg:shrink-0">
        {/* warm paper glows */}
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full opacity-70"
          style={{ background: 'radial-gradient(closest-side, rgba(99,102,241,0.1), transparent 72%)' }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-24 h-[380px] w-[380px] rounded-full opacity-60"
          style={{ background: 'radial-gradient(closest-side, rgba(14,165,233,0.08), transparent 72%)' }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.5]"
          style={{
            backgroundImage: 'radial-gradient(var(--line-strong) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
            maskImage: 'radial-gradient(ellipse 70% 55% at 80% 0%, black, transparent 72%)',
            WebkitMaskImage: 'radial-gradient(ellipse 70% 55% at 80% 0%, black, transparent 72%)',
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex min-h-dvh flex-col px-6 pb-4 pt-4 sm:px-10 sm:pb-5 sm:pt-5 lg:px-14 xl:px-20">
          <header className="flex items-center justify-between gap-3">
            <BrandLockup size="md" />
            <div className="lg:hidden">
              <ServiceStatusPill health={health} mode={pillMode} />
            </div>
          </header>

          <div className="mx-auto flex w-full max-w-[456px] flex-1 flex-col justify-center py-6 sm:py-7 lg:py-1">
            {/* Hero — desktop only; mobile keeps the form focused */}
            <div className="hidden lg:block">
              <h1 className="font-display text-[40px] font-extrabold leading-[1.08] tracking-[-0.045em] text-ink xl:text-[46px]">
                让目录管理，
                <br />
                清晰而优雅<span className="text-primary">。</span>
                <Sparkle size={20} className="ml-1.5 inline-block align-[0.16em]" />
              </h1>
              <p className="mt-3 max-w-[460px] text-[13px] leading-relaxed text-ink-2/80">
                连接任意 LDAP 目录，集中管理用户、用户组、服务账号与组织架构。
              </p>
            </div>

            <div className="mt-6 lg:mt-5">
              <div className="flex items-center justify-between gap-3">
                <div className="eyebrow">LDAP ACCESS</div>
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 rounded-[7px] px-1.5 py-0.5 text-[11.5px] font-medium text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  恢复默认
                </button>
              </div>
              <h2 className="mt-2.5 font-display text-[25px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[27px]">
                连接目录
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2/80">
                填写 LDAP 目录地址与管理凭据，登录后仅作用于该目录。
              </p>

              {profiles.length > 0 ? (
                <div className="mt-4" role="group" aria-label="已保存的连接">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {profiles.map((profile) => {
                      const active = selectedId === profile.id;
                      const host = hostFromUrl(profile.url) || profile.url;
                      return (
                        <span
                          key={profile.id}
                          className={cx(
                            'inline-flex min-w-0 items-center rounded-[10px] border transition-colors',
                            active
                              ? 'border-primary/45 bg-primary/[0.07]'
                              : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectProfile(profile)}
                            aria-pressed={active}
                            aria-label={`使用已保存连接：${profile.name}`}
                            title={`${profile.name} · ${profile.url}`}
                            className="inline-flex min-w-0 items-center gap-1.5 rounded-[9px] px-2 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          >
                            <Server
                              className={cx(
                                'h-3.5 w-3.5 shrink-0',
                                active ? 'text-primary' : 'text-muted',
                              )}
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="flex min-w-0 flex-col">
                              <span
                                className={cx(
                                  'max-w-[112px] truncate text-[11.5px] font-medium leading-tight',
                                  active ? 'text-ink' : 'text-ink-2',
                                )}
                              >
                                {profile.name}
                              </span>
                              <span className="mt-0.5 max-w-[112px] truncate font-mono text-[9px] leading-none text-muted">
                                {host}
                              </span>
                            </span>
                          </button>
                          {active ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteProfile(profile)}
                              aria-label={`删除已保存连接：${profile.name}`}
                              title="删除已保存连接（仅本机记录）"
                              className="mr-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-danger/10 hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                            </button>
                          ) : null}
                        </span>
                      );
                    })}
                    <button
                      type="button"
                      onClick={handleNewConnection}
                      className="inline-flex h-[38px] items-center gap-1 rounded-[10px] border border-dashed border-line-strong px-2.5 text-[11.5px] font-medium text-muted transition-colors hover:border-primary/45 hover:bg-primary/[0.04] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      新建连接
                    </button>
                  </div>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="mt-4">
                <div className="space-y-2">
                  <Field
                    label="服务器地址"
                    htmlFor="login-url"
                    required
                    error={fieldErrors.url}
                    hint="支持 ldap:// 与 ldaps://；省略协议时按 ldap:// 处理"
                  >
                    <TextInput
                      id="login-url"
                      name="url"
                      value={form.url}
                      onChange={(event) => updateField('url', event.target.value)}
                      placeholder="ldap://host:389 或 ldaps://host:636"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      invalid={Boolean(fieldErrors.url)}
                      className="font-mono text-[12.5px]"
                    />
                  </Field>

                  <Field
                    label="Base DN"
                    htmlFor="login-baseDn"
                    error={fieldErrors.baseDn}
                    hint="留空则在登录时自动探测；有多个 namingContext 时需手动填写"
                  >
                    <TextInput
                      id="login-baseDn"
                      name="baseDn"
                      value={form.baseDn}
                      onChange={(event) => updateField('baseDn', event.target.value)}
                      placeholder="dc=example,dc=com"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      invalid={Boolean(fieldErrors.baseDn)}
                      className="font-mono text-[12.5px]"
                    />
                  </Field>

                  <Field
                    label="管理员 DN"
                    htmlFor="login-dn"
                    required
                    error={fieldErrors.dn}
                    hint="支持完整 DN 或短名（如 admin，映射为 cn=admin,<Base DN>）"
                  >
                    <TextInput
                      id="login-dn"
                      name="dn"
                      value={form.dn}
                      onChange={(event) => updateField('dn', event.target.value)}
                      placeholder="cn=admin,dc=example,dc=com"
                      autoComplete="username"
                      autoCapitalize="off"
                      spellCheck={false}
                      invalid={Boolean(fieldErrors.dn)}
                      className="font-mono text-[12.5px]"
                    />
                  </Field>

                  <Field label="密码" htmlFor="login-password" required error={fieldErrors.password}>
                    <PasswordInput
                      id="login-password"
                      name="password"
                      value={form.password}
                      onChange={(event) => updateField('password', event.target.value)}
                      placeholder="输入管理员密码"
                      autoComplete="current-password"
                      invalid={Boolean(fieldErrors.password)}
                    />
                  </Field>
                </div>

                {/* Advanced connection options */}
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((open) => !open)}
                    aria-expanded={advancedOpen}
                    aria-controls="login-advanced"
                    className="inline-flex items-center gap-1.5 rounded-[7px] py-1 text-[12px] font-medium text-ink-2 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <ChevronDown
                      className={cx(
                        'h-3.5 w-3.5 transition-transform duration-200',
                        advancedOpen && 'rotate-180',
                      )}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    高级连接选项
                    {!advancedOpen && advancedCustomized ? (
                      <span className="ml-0.5 rounded-full bg-primary/[0.09] px-1.5 py-0.5 text-[9.5px] font-semibold leading-none text-primary">
                        已自定义
                      </span>
                    ) : null}
                  </button>

                  {advancedOpen ? (
                    <div
                      id="login-advanced"
                      className="mt-2 space-y-3 rounded-[13px] border border-line bg-surface/70 p-3.5 animate-fade-in"
                    >
                      <Field
                        label="连接名称"
                        htmlFor="login-connectionName"
                        error={fieldErrors.connectionName}
                        hint="留空则使用目录组织名或主机名；仅用于界面显示与保存连接"
                      >
                        <TextInput
                          id="login-connectionName"
                          name="connectionName"
                          value={form.connectionName}
                          onChange={(event) => updateField('connectionName', event.target.value)}
                          placeholder="例如 测试目录"
                          autoComplete="off"
                          invalid={Boolean(fieldErrors.connectionName)}
                        />
                      </Field>

                      <div className="space-y-2.5">
                        <Field
                          label="用户容器"
                          htmlFor="login-usersBaseDn"
                          error={fieldErrors.usersBaseDn}
                          hint={`留空自动使用 ou=users,${basePlaceholder}`}
                        >
                          <TextInput
                            id="login-usersBaseDn"
                            name="usersBaseDn"
                            value={form.usersBaseDn}
                            onChange={(event) => updateField('usersBaseDn', event.target.value)}
                            placeholder={`ou=users,${basePlaceholder}`}
                            autoComplete="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            invalid={Boolean(fieldErrors.usersBaseDn)}
                            className="font-mono text-[12px]"
                          />
                        </Field>
                        <Field
                          label="用户组容器"
                          htmlFor="login-groupsBaseDn"
                          error={fieldErrors.groupsBaseDn}
                          hint={`留空自动使用 ou=groups,${basePlaceholder}`}
                        >
                          <TextInput
                            id="login-groupsBaseDn"
                            name="groupsBaseDn"
                            value={form.groupsBaseDn}
                            onChange={(event) => updateField('groupsBaseDn', event.target.value)}
                            placeholder={`ou=groups,${basePlaceholder}`}
                            autoComplete="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            invalid={Boolean(fieldErrors.groupsBaseDn)}
                            className="font-mono text-[12px]"
                          />
                        </Field>
                        <Field
                          label="服务账号容器"
                          htmlFor="login-servicesBaseDn"
                          error={fieldErrors.servicesBaseDn}
                          hint={`留空自动使用 ou=services,${basePlaceholder}`}
                        >
                          <TextInput
                            id="login-servicesBaseDn"
                            name="servicesBaseDn"
                            value={form.servicesBaseDn}
                            onChange={(event) => updateField('servicesBaseDn', event.target.value)}
                            placeholder={`ou=services,${basePlaceholder}`}
                            autoComplete="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            invalid={Boolean(fieldErrors.servicesBaseDn)}
                            className="font-mono text-[12px]"
                          />
                        </Field>
                        {containerGroupInvalid ? (
                          <p className="flex items-start gap-1.5 rounded-[9px] border border-danger/25 bg-danger/[0.05] px-2.5 py-2 text-[11px] leading-relaxed text-danger-ink">
                            <Info className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                            必须位于 Base DN 子树内；组/服务容器不可等于 Base DN；留空使用默认容器。
                          </p>
                        ) : (
                          <p className="text-[10.5px] leading-relaxed text-muted">
                            必须位于 Base DN 子树内；组/服务容器不可等于 Base DN；留空使用默认容器。
                          </p>
                        )}
                      </div>

                      <Field
                        label="TLS CA 证书"
                        htmlFor="login-tlsCaPem"
                        error={fieldErrors.tlsCaPem}
                        hint="仅使用 ldaps:// 且为自签证书时填写；PEM 文本 ≤16KB；不填写则按系统信任链校验"
                      >
                        <TextArea
                          id="login-tlsCaPem"
                          name="tlsCaPem"
                          value={form.tlsCaPem}
                          onChange={(event) => updateField('tlsCaPem', event.target.value)}
                          placeholder="-----BEGIN CERTIFICATE-----…"
                          rows={4}
                          autoComplete="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          invalid={caInvalid}
                          className="min-h-[86px] font-mono text-[11px] leading-relaxed"
                        />
                      </Field>

                      <div>
                        <label className="flex cursor-pointer items-start gap-2.5">
                          <input
                            id="login-autoProvision"
                            name="autoProvision"
                            type="checkbox"
                            checked={form.autoProvision}
                            onChange={(event) => updateField('autoProvision', event.target.checked)}
                            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded-[4px] border-line accent-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          />
                          <span className="flex flex-col gap-0.5">
                            <span className="text-[12.5px] font-medium leading-none text-ink-2">
                              自动创建缺失的容器
                            </span>
                            <span className="text-[11px] leading-relaxed text-muted">
                              登录时若用户/组/服务容器不存在，将以当前账号权限创建为
                              organizationalUnit；关闭后缺失将报错并拒绝登录
                            </span>
                          </span>
                        </label>
                      </div>
                    </div>
                  ) : null}
                </div>

                {error ? (
                  <InlineAlert tone="error" className="mt-3 animate-fade-in">
                    <p className="font-medium">{error}</p>
                    {errorHint ? (
                      <p className="mt-1 text-[11.5px] leading-relaxed opacity-85">{errorHint}</p>
                    ) : null}
                  </InlineAlert>
                ) : null}

                <div className="mt-3">
                  <Button
                    type="submit"
                    size="lg"
                    loading={submitting}
                    className="h-[46px] w-full rounded-[13px] text-[14px] shadow-[0_1px_0_rgba(255,255,255,0.2)_inset,0_14px_28px_-14px_rgba(79,70,229,0.7)]"
                  >
                    {submitting ? '正在连接目录…' : '连接并进入控制台'}
                    {!submitting ? <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" /> : null}
                  </Button>
                </div>

                <div className="mt-4 text-center text-[11.5px] leading-relaxed text-muted">
                  普通用户 / 首次登录 / 密码已过期？
                  <Link to="/account" className="ml-1 font-medium text-primary underline-offset-2 hover:underline">
                    前往修改密码（无需登录）→
                  </Link>
                </div>

                <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                  <ShieldCheck
                    className="mt-[1px] h-3.5 w-3.5 shrink-0 text-success-ink/80"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>
                    凭据仅用于本次 LDAP 绑定校验，不写入磁盘；会话 Cookie 为 HttpOnly，8 小时滑动过期。连接配置（不含密码）仅保存在本机浏览器。
                  </span>
                </p>
              </form>
            </div>
          </div>

          <footer className="flex items-center justify-between gap-3 text-[11px] text-muted">
            <span>Lumen v1.2.4 · LDAP 目录管理台</span>
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <span className="inline-block h-1 w-1 rounded-full bg-muted/60" aria-hidden="true" />
              需具备目录写权限的管理员账号 · 凭据不落盘
            </span>
          </footer>
        </div>
      </div>

      {/* ------------------------------ Visual panel ------------------------------ */}
      <div className="login-visual relative hidden min-h-dvh flex-1 overflow-hidden lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {STARS.map((star, index) => (
            <span
              key={index}
              className="animate-twinkle absolute rounded-full bg-white"
              style={{
                left: star.left,
                top: star.top,
                width: star.width,
                height: star.height,
                opacity: star.opacity,
                animationDelay: star.animationDelay,
              }}
            />
          ))}
        </div>
        <div
          className="dot-grid pointer-events-none absolute inset-0 opacity-40"
          style={{
            maskImage: 'radial-gradient(ellipse 62% 58% at 50% 48%, black, transparent 78%)',
            WebkitMaskImage: 'radial-gradient(ellipse 62% 58% at 50% 48%, black, transparent 78%)',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -left-24 top-1/3 h-[420px] w-[420px] rounded-full"
          style={{ background: 'radial-gradient(closest-side, rgba(34,211,238,0.12), transparent 72%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex min-h-dvh flex-col px-10 pb-9 pt-8 xl:px-14 xl:pb-10 xl:pt-9">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.26em] text-white/30">
              Directory Constellation
            </span>
            <ServiceStatusPill health={health} onDark mode={pillMode} />
          </div>

          <div className="relative flex flex-1 items-center justify-center py-6">
            <Constellation baseLabel={baseLabel} state={visualState} />
          </div>

          <div className="flex items-end justify-between gap-6">
            <div className="min-w-0">
              <div className="mb-3 h-px w-8 bg-gradient-to-r from-indigo-300/80 to-cyan-300/30" aria-hidden="true" />
              <p className="max-w-[420px] font-display text-[20px] font-semibold leading-[1.45] tracking-[-0.01em] text-white/85 xl:text-[22px]">
                一个目录，连接每一个人与每一项服务。
              </p>
              <p className="mt-2.5 text-[11.5px] text-white/32">
                Lumen · 为 LDAP 目录设计的控制台
              </p>
            </div>
            <div className="hidden shrink-0 text-right font-mono text-[10px] leading-relaxed text-white/30 xl:block">
              <div>{isLdaps ? 'LDAPS' : 'LDAPv3'} · 手动连接</div>
              <div className="max-w-[220px] truncate" title={baseLabel}>
                {baseLabel}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
