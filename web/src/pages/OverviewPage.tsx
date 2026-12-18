import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  UsersRound,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { organizationDisplayName, productLabel } from '../lib/connections';
import {
  cx,
  formatFullDateTime,
  formatLatency,
  formatRelative,
  greeting,
  todayLabel,
} from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import type { OverviewData } from '../lib/types';
import {
  auditActionLabel,
  auditCategoryMeta,
  CHART_COLOR,
  toneTile,
  type Tone,
} from '../lib/visuals';
import { Button } from '../components/Button';
import { PageHeader } from '../components/PageHeader';
import {
  Avatar,
  EmptyState,
  ErrorState,
  IconTile,
  Skeleton,
} from '../components/Misc';

/* ------------------------------------------------------------------ */
/*  Decorative orbit for the pulse card                                */
/* ------------------------------------------------------------------ */

function PulseOrbit({ online }: { online: boolean }) {
  const core = online ? '#A5B4FC' : '#FCA5A5';
  const core2 = online ? '#6366F1' : '#DC2626';
  const ring = online ? '#818CF8' : '#F87171';
  return (
    <svg viewBox="0 0 200 200" className="h-[168px] w-[168px] xl:h-[184px] xl:w-[184px]" aria-hidden="true">
      <defs>
        <radialGradient id="pulse-core" cx="0.35" cy="0.3" r="0.8">
          <stop stopColor={core} />
          <stop offset="1" stopColor={core2} />
        </radialGradient>
        <radialGradient id="pulse-glow" cx="0.5" cy="0.5" r="0.5">
          <stop stopColor={online ? '#6366F1' : '#EF4444'} stopOpacity="0.35" />
          <stop offset="1" stopColor={online ? '#6366F1' : '#EF4444'} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pulse-arc" x1="20" y1="20" x2="180" y2="180" gradientUnits="userSpaceOnUse">
          <stop stopColor={ring} />
          <stop offset="0.6" stopColor="#22D3EE" />
          <stop offset="1" stopColor={ring} stopOpacity="0.15" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="96" fill="url(#pulse-glow)" />
      <circle cx="100" cy="100" r="86" fill="none" stroke="rgba(255,255,255,0.05)" />
      <circle cx="100" cy="100" r="58" fill="none" stroke="rgba(255,255,255,0.055)" strokeDasharray="2 6" />
      <g className="animate-spin-slow" style={{ transformBox: 'view-box', transformOrigin: '100px 100px' }}>
        <circle
          cx="100"
          cy="100"
          r="74"
          fill="none"
          stroke="url(#pulse-arc)"
          strokeWidth="1.2"
          strokeDasharray="2 8"
          strokeLinecap="round"
        />
        <circle
          cx="100"
          cy="100"
          r="74"
          fill="none"
          stroke="url(#pulse-arc)"
          strokeWidth="1.9"
          strokeDasharray="44 421"
          strokeLinecap="round"
        />
        <circle cx="174" cy="100" r="3.4" fill={core} />
        <circle cx="26" cy="100" r="2.4" fill="#67E8F9" />
      </g>
      <g className="animate-spin-slower" style={{ transformBox: 'view-box', transformOrigin: '100px 100px' }}>
        <circle cx="100" cy="100" r="90" fill="none" stroke="rgba(165,180,252,0.22)" strokeWidth="1" strokeDasharray="4 120" strokeLinecap="round" />
        <circle cx="100" cy="10" r="2.6" fill={core} />
      </g>
      {/* satellite nodes */}
      {[
        [151, 49],
        [49, 49],
        [151, 151],
        [49, 151],
      ].map(([x, y], index) => (
        <g key={index}>
          <line x1="100" y1="100" x2={x} y2={y} stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
          <circle cx={x} cy={y} r={index === 0 ? 4 : 3} fill={index % 2 === 0 ? '#A5B4FC' : '#67E8F9'} opacity="0.85" />
          <circle cx={x} cy={y} r={index === 0 ? 8 : 6.5} fill="none" stroke="rgba(165,180,252,0.22)" />
        </g>
      ))}
      {/* core */}
      <circle
        cx="100"
        cy="100"
        r="34"
        fill="none"
        stroke={online ? 'rgba(165,180,252,0.5)' : 'rgba(248,113,113,0.5)'}
        className="animate-orbit-pulse"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
      />
      <circle
        cx="100"
        cy="100"
        r="34"
        fill="none"
        stroke="rgba(103,232,249,0.4)"
        className="animate-orbit-pulse"
        style={{ transformBox: 'fill-box', transformOrigin: 'center', animationDelay: '1.7s' }}
      />
      <circle cx="100" cy="100" r="26" fill="url(#pulse-glow)" />
      <circle cx="100" cy="100" r="17" fill="url(#pulse-core)" />
      <circle cx="100" cy="100" r="17" fill="none" stroke="rgba(255,255,255,0.3)" />
      <circle cx="100" cy="100" r="4.2" fill="#FFFFFF" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/*  Pulse hero card                                                    */
/* ------------------------------------------------------------------ */

function PulseCard({ data, onRetry }: { data: OverviewData; onRetry: () => void }) {
  const server = data.server;
  const online = server.online !== false;
  const baseDn = (server.baseDn || '').trim() || '未连接';
  const productLine = productLabel(server);
  return (
    <section
      className={cx(
        'relative isolate flex flex-col overflow-hidden rounded-[24px] border p-6 text-white shadow-[0_24px_60px_-32px_rgba(16,24,40,0.6)] sm:p-7 xl:col-span-8',
        online ? 'border-white/[0.06] bg-[#0D1118]' : 'border-rose-400/20 bg-[#120D11]',
      )}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: online
            ? 'radial-gradient(58% 90% at 100% 100%, rgba(34,211,238,0.16), transparent 62%), radial-gradient(52% 85% at 0% 0%, rgba(99,102,241,0.26), transparent 65%)'
            : 'radial-gradient(58% 90% at 100% 100%, rgba(248,113,113,0.12), transparent 62%), radial-gradient(52% 85% at 0% 0%, rgba(220,38,38,0.2), transparent 65%)',
        }}
        aria-hidden="true"
      />
      <div
        className="dot-grid pointer-events-none absolute inset-0 opacity-25"
        style={{
          maskImage: 'radial-gradient(ellipse 62% 90% at 84% 46%, black, transparent 76%)',
          WebkitMaskImage: 'radial-gradient(ellipse 62% 90% at 84% 46%, black, transparent 76%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-1 flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              {online ? (
                <span className="absolute inline-flex h-full w-full animate-pulse-soft rounded-full bg-emerald-400 opacity-70" />
              ) : null}
              <span
                className={cx(
                  'relative inline-flex h-2 w-2 rounded-full',
                  online ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]' : 'bg-rose-400 shadow-[0_0_10px_rgba(248,113,113,0.9)]',
                )}
              />
            </span>
            <span className="eyebrow on-dark">Directory Pulse</span>
            <span className="ml-0.5 rounded-full border border-white/10 bg-white/[0.05] px-2 py-[3px] text-[9.5px] font-medium tracking-wide text-white/50">
              {online ? '实时' : '异常'}
            </span>
          </div>

          <h2 className="mt-3.5 font-display text-[24px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-[27px]">
            {online ? '目录服务运行正常' : '目录服务不可达'}
          </h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-white/50">
            <span className="font-mono text-[11.5px] text-white/65">{baseDn}</span>
            <span className="text-white/20" aria-hidden="true">
              ·
            </span>
            <span>
              {productLine}
            </span>
            {data.generatedAt ? (
              <>
                <span className="text-white/20" aria-hidden="true">
                  ·
                </span>
                <span>更新于 {formatRelative(data.generatedAt)}</span>
              </>
            ) : null}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3.5">
            <div>
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/38">响应延迟</div>
              <div className="num mt-1.5 flex items-baseline gap-1 text-[16px] font-semibold leading-none text-white">
                {online ? formatLatency(server.latencyMs) : '—'}
              </div>
            </div>
            <span className="hidden h-8 w-px bg-white/10 sm:block" aria-hidden="true" />
            <div>
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/38">在线状态</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold leading-none text-white">
                <span
                  className={cx('h-1.5 w-1.5 rounded-full', online ? 'bg-emerald-400' : 'bg-rose-400')}
                  aria-hidden="true"
                />
                {online ? '在线' : '离线'}
              </div>
            </div>
            <span className="hidden h-8 w-px bg-white/10 sm:block" aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/38">Base DN</div>
              <div className="mt-1.5 truncate font-mono text-[12.5px] font-medium leading-none text-white/85" title={baseDn}>
                {baseDn}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {online ? (
              <Link
                to="/settings"
                className="group inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-2 text-[11.5px] font-medium text-white/75 backdrop-blur transition-colors hover:bg-white/[0.11] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/60"
              >
                查看系统设置
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-2 text-[11.5px] font-medium text-white/85 backdrop-blur transition-colors hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300/60"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  重新检测
                </button>
                <Link
                  to="/settings"
                  className="inline-flex items-center gap-1 text-[11.5px] text-white/45 transition-colors hover:text-white"
                >
                  查看系统设置
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="hidden shrink-0 items-center justify-center sm:flex">
          <PulseOrbit online={online} />
        </div>
      </div>

      {!online ? (
        <p className="relative z-10 mt-5 rounded-[12px] border border-rose-400/20 bg-rose-500/[0.08] px-3.5 py-2.5 text-[12px] leading-relaxed text-rose-100/80">
          无法连接 LDAP 目录服务，当前展示的统计与动态可能不是最新数据。请检查目录服务器状态后重试。
        </p>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Credential coverage card                                           */
/* ------------------------------------------------------------------ */

function CoverageCard({
  coverage,
  offline,
}: {
  coverage: { withPassword: number; total: number };
  offline: boolean;
}) {
  const total = Math.max(0, coverage.total ?? 0);
  const withPassword = Math.min(total, Math.max(0, coverage.withPassword ?? 0));
  const pct = total > 0 ? Math.round((withPassword / total) * 100) : 0;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * (pct / 100);
  const description = offline
    ? '目录服务离线，暂无法统计'
    : total === 0
      ? '目录中暂无用户'
      : withPassword >= total
        ? '全部用户均已设置密码'
        : `还有 ${total - withPassword} 位用户未设密码`;

  return (
    <section className="flex flex-col rounded-[24px] border border-line bg-surface p-6 shadow-[var(--shadow-sm)] xl:col-span-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Account Security</div>
          <h2 className="mt-2.5 font-display text-[17px] font-bold tracking-[-0.02em] text-ink">凭据覆盖率</h2>
        </div>
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-success/10 text-success-ink">
          <ShieldCheck className="h-[19px] w-[19px]" strokeWidth={1.9} aria-hidden="true" />
        </span>
      </div>

      <div className="mt-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className="num text-[38px] font-bold leading-none tracking-[-0.04em] text-ink">
              {withPassword}
            </span>
            <span className="num text-[20px] font-semibold leading-none text-muted">/ {total}</span>
          </div>
          <p className="mt-2 text-[12.5px] font-medium text-ink-2">已设置密码的用户</p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{description}</p>
        </div>
        <div className="relative h-[68px] w-[68px] shrink-0">
          <svg viewBox="0 0 68 68" className="h-full w-full -rotate-90" aria-hidden="true">
            <defs>
              <linearGradient id="coverage-ring" x1="0" y1="0" x2="68" y2="68" gradientUnits="userSpaceOnUse">
                <stop stopColor="var(--primary)" />
                <stop offset="1" stopColor="var(--accent)" />
              </linearGradient>
            </defs>
            <circle cx="34" cy="34" r={radius} fill="none" stroke="var(--chart-track)" strokeWidth="7" />
            {pct > 0 ? (
              <circle
                cx="34"
                cy="34"
                r={radius}
                fill="none"
                stroke="url(#coverage-ring)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${dash} ${circumference}`}
              />
            ) : null}
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[12.5px] font-semibold tabular-nums text-ink">
            {pct}%
          </span>
        </div>
      </div>

      <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-ink/[0.06]" aria-hidden="true">
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,var(--primary),var(--accent))] transition-[width] duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-6 border-t border-line pt-4">
        <div className="flex items-center gap-2">
          <Link
            to="/groups?new=1"
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-line bg-surface-2 px-3 text-[12px] font-medium text-ink-2 transition-colors hover:border-line-strong hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <UsersRound className="h-3.5 w-3.5 text-success-ink" strokeWidth={1.9} aria-hidden="true" />
            创建用户组
          </Link>
          <Link
            to="/services?new=1"
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border border-line bg-surface-2 px-3 text-[12px] font-medium text-ink-2 transition-colors hover:border-line-strong hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <KeyRound className="h-3.5 w-3.5 text-warning-ink" strokeWidth={1.9} aria-hidden="true" />
            新建服务账号
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Stats                                                              */
/* ------------------------------------------------------------------ */

function StatCards({ data }: { data: OverviewData }) {
  const offline = data.server.online === false;
  const { counts, groupSizes, usersByDepartment } = data;
  const ungrouped = (usersByDepartment ?? []).some((item) => item.name === '未分组');

  const groupsContext = (() => {
    if (offline) return '目录服务离线，暂无法统计';
    if (counts.groups === 0) return '尚未创建用户组';
    if (groupSizes.length >= counts.groups) {
      const totalMembers = groupSizes.reduce((sum, item) => sum + item.count, 0);
      const avg = totalMembers / counts.groups;
      return `平均 ${Number.isInteger(avg) ? avg : avg.toFixed(1)} 人/组`;
    }
    const top = groupSizes[0];
    return top ? `最大组「${top.cn}」· ${top.count} 人` : '尚未创建用户组';
  })();

  const cards: {
    key: string;
    label: string;
    value: number;
    icon: typeof Users;
    tone: Tone;
    to: string;
    context: string;
  }[] = [
    {
      key: 'users',
      label: '用户账户',
      value: counts.users,
      icon: Users,
      tone: 'iris',
      to: '/users',
      context: offline
        ? '目录服务离线，暂无法统计'
        : counts.users === 0
          ? '还没有成员加入目录'
          : counts.departments > 0
            ? `分布在 ${counts.departments} 个部门${ungrouped ? '（含未分组）' : ''}`
            : '暂未划分部门',
    },
    {
      key: 'groups',
      label: '用户组',
      value: counts.groups,
      icon: UsersRound,
      tone: 'emerald',
      to: '/groups',
      context: groupsContext,
    },
    {
      key: 'departments',
      label: '组织部门',
      value: counts.departments,
      icon: Building2,
      tone: 'sky',
      to: '/organization',
      context: offline
        ? '目录服务离线，暂无法统计'
        : counts.ous > 0
          ? `目录共 ${counts.ous} 个组织单元`
          : '尚未创建组织单元',
    },
    {
      key: 'services',
      label: '服务账号',
      value: counts.services,
      icon: KeyRound,
      tone: 'amber',
      to: '/services',
      context: offline
        ? '目录服务离线，暂无法统计'
        : counts.services > 0
          ? '可用于应用与自动化绑定'
          : '尚未创建服务账号',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card, index) => {
        const Icon = card.icon;
        return (
          <Link
            key={card.key}
            to={card.to}
            style={{ animationDelay: `${80 + index * 40}ms` }}
            className="animate-fade-up group relative overflow-hidden rounded-[20px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span
              className={cx(
                'pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full opacity-50 blur-2xl transition-opacity duration-300 group-hover:opacity-80',
                card.tone === 'iris'
                  ? 'bg-primary/20'
                  : card.tone === 'emerald'
                    ? 'bg-success/20'
                    : card.tone === 'sky'
                      ? 'bg-accent/20'
                      : 'bg-warning/20',
              )}
              aria-hidden="true"
            />
            <div className="relative flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <IconTile icon={Icon} tone={card.tone} size="md" />
                <span className="text-[12.5px] font-medium text-ink-2">{card.label}</span>
              </div>
              <ArrowUpRight
                className="h-4 w-4 text-muted/60 opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </div>
            <div className="relative mt-4 flex items-baseline gap-1.5">
              <span className="num text-[34px] font-bold leading-none tracking-[-0.035em] text-ink">
                {card.value}
              </span>
            </div>
            <p className="relative mt-2.5 truncate text-[11.5px] leading-snug text-muted" title={card.context}>
              {card.context}
            </p>
          </Link>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Department distribution                                            */
/* ------------------------------------------------------------------ */

function DepartmentBars({ data }: { data: OverviewData }) {
  const departments = data.usersByDepartment ?? [];
  const offline = data.server.online === false;
  const totalUsers = data.counts.users;
  const maxCount = Math.max(1, ...departments.map((item) => item.count));
  return (
    <section className="flex flex-col rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] sm:p-6 lg:col-span-7 xl:col-span-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="eyebrow">By Department</div>
          <h3 className="mt-2 font-display text-[17px] font-bold tracking-[-0.02em] text-ink">部门分布</h3>
        </div>
        <span className="mt-1 shrink-0 text-[11.5px] text-muted">按用户数排序</span>
      </div>

      {departments.length === 0 ? (
        <EmptyState
          compact
          className="flex-1"
          title={offline ? '目录服务离线' : '暂未划分部门'}
          description={
            offline
              ? '当前无法读取目录统计，请在服务恢复后重试。'
              : '用户尚未归属到任何部门，可以先在组织架构中创建部门。'
          }
          action={
            <Link
              to="/organization"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3.5 text-[12.5px] font-medium text-ink shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              查看组织架构
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-6 space-y-4">
            {departments.map((dept) => {
              const share = totalUsers > 0 ? Math.round((dept.count / totalUsers) * 100) : 0;
              const width = Math.max(5, Math.round((dept.count / maxCount) * 100));
              const isUngrouped = dept.name === '未分组';
              return (
                <Link
                  key={dept.dn || dept.name}
                  to={`/users?departmentDn=${encodeURIComponent(dept.dn)}`}
                  className="group block rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  title={`查看「${dept.name}」的用户`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                      <span className="truncate">{dept.name}</span>
                    </span>
                    <span className="shrink-0 text-[11.5px] text-muted">
                      <span className="num text-[12.5px] font-semibold text-ink">{dept.count}</span> 人
                      <span className="ml-2 tabular-nums text-muted/80">{share}%</span>
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[0.05]">
                    <div
                      className="h-full rounded-full transition-[width,filter] duration-700 group-hover:brightness-110"
                      style={{
                        width: `${width}%`,
                        backgroundImage: isUngrouped
                          ? 'linear-gradient(90deg, #94A3B8, #CBD5E1)'
                          : 'linear-gradient(90deg, var(--primary), var(--primary-2))',
                      }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-[11.5px] text-muted">
            <span>
              共 <span className="num font-semibold text-ink-2">{totalUsers}</span> 位用户
              {departments.length > 0 ? `，分布在 ${departments.length} 个分组` : ''}
            </span>
            <Link
              to="/organization"
              className="group inline-flex items-center gap-1 font-medium text-primary transition-colors hover:text-primary/80"
            >
              查看组织架构
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Directory composition (donut + group sizes)                        */
/* ------------------------------------------------------------------ */

function CompositionCard({ data }: { data: OverviewData }) {
  const { counts } = data;
  const slices = [
    { key: 'users', label: '用户', value: counts.users, color: CHART_COLOR.users },
    { key: 'groups', label: '用户组', value: counts.groups, color: CHART_COLOR.groups },
    { key: 'services', label: '服务账号', value: counts.services, color: CHART_COLOR.services },
    { key: 'departments', label: '组织部门', value: counts.departments, color: CHART_COLOR.departments },
  ];
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = 62;
  const stroke = 17;
  const circumference = 2 * Math.PI * radius;
  const gap = 7;
  let offset = 0;

  return (
    <section className="flex flex-col rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] sm:p-6 lg:col-span-5 xl:col-span-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Directory Mix</div>
          <h3 className="mt-2 font-display text-[17px] font-bold tracking-[-0.02em] text-ink">目录构成</h3>
        </div>
        <span className="mt-1 shrink-0 text-[11.5px] text-muted">实时计数</span>
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-center lg:flex-col xl:flex-row">
        <div className="relative h-[168px] w-[168px] shrink-0">
          <svg viewBox="0 0 168 168" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="84" cy="84" r={radius} fill="none" stroke="var(--chart-track)" strokeWidth={stroke} />
            {total > 0
              ? slices.map((slice) => {
                  if (slice.value <= 0) return null;
                  const length = (slice.value / total) * circumference;
                  const visible = Math.max(length - gap, 1.5);
                  const dashOffset = -offset;
                  offset += length;
                  return (
                    <circle
                      key={slice.key}
                      cx="84"
                      cy="84"
                      r={radius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth={stroke}
                      strokeLinecap="round"
                      strokeDasharray={`${visible} ${circumference - visible}`}
                      strokeDashoffset={dashOffset}
                      className="transition-[stroke-dasharray] duration-700"
                    />
                  );
                })
              : null}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="num text-[30px] font-bold leading-none tracking-[-0.035em] text-ink">{total}</span>
            <span className="mt-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted">目录条目</span>
          </div>
        </div>

        <div className="grid w-full grid-cols-2 gap-x-5 gap-y-1.5 xl:grid-cols-1 xl:gap-y-2">
          {slices.map((slice) => {
            const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
            return (
              <div
                key={slice.key}
                className="flex items-center justify-between gap-2 rounded-[9px] px-2 py-1.5"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} aria-hidden="true" />
                  <span className="truncate text-[12px] text-ink-2">{slice.label}</span>
                </span>
                <span className="shrink-0 text-[11.5px] text-muted">
                  <span className="num text-[12.5px] font-semibold text-ink">{slice.value}</span>
                  <span className="ml-1.5 tabular-nums text-[10.5px] text-muted/80">{pct}%</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Group sizes                                                        */
/* ------------------------------------------------------------------ */

function GroupSizesCard({ data }: { data: OverviewData }) {
  const offline = data.server.online === false;
  const topGroups = (data.groupSizes ?? []).slice(0, 3);
  const maxGroupCount = Math.max(1, ...topGroups.map((item) => item.count));

  return (
    <section className="flex flex-col rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] sm:p-6 lg:col-span-12 xl:col-span-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="eyebrow">Group Sizes</div>
          <h3 className="mt-2 font-display text-[17px] font-bold tracking-[-0.02em] text-ink">用户组规模</h3>
        </div>
        <span className="mt-1 shrink-0 text-[11.5px] text-muted">Top 3</span>
      </div>

      {topGroups.length === 0 ? (
        <EmptyState
          compact
          className="flex-1"
          title={offline ? '目录服务离线' : '尚未创建用户组'}
          description={
            offline
              ? '当前无法读取用户组，请在服务恢复后重试。'
              : '创建第一个用户组，把成员按团队或权限组织起来。'
          }
          action={
            <Link
              to="/groups?new=1"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3.5 text-[12.5px] font-medium text-ink shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
              创建用户组
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-1">
            {topGroups.map((group) => {
              const pct = Math.max(8, Math.round((group.count / maxGroupCount) * 100));
              return (
                <Link
                  key={group.dn}
                  to={`/groups?group=${encodeURIComponent(group.dn)}`}
                  className="group block rounded-[9px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  title={`查看用户组「${group.cn}」`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[12.5px] font-medium text-ink-2 transition-colors group-hover:text-primary">
                      {group.cn}
                    </span>
                    <span className="shrink-0 text-[11.5px] text-muted">
                      <span className="num font-semibold text-ink">{group.count}</span> 人
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[0.05]">
                    <div
                      className="h-full rounded-full transition-[width,filter] duration-700 group-hover:brightness-110"
                      style={{
                        width: `${pct}%`,
                        backgroundImage: 'linear-gradient(90deg, var(--success), color-mix(in srgb, var(--success) 55%, var(--accent)))',
                      }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-line pt-4 text-[11.5px] text-muted">
            <span>
              共 <span className="num font-semibold text-ink-2">{data.counts.groups}</span> 个用户组
            </span>
            <Link
              to="/groups"
              className="group inline-flex items-center gap-1 font-medium text-primary transition-colors hover:text-primary/80"
            >
              查看全部
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Recent users                                                       */
/* ------------------------------------------------------------------ */

function RecentUsersCard({ data }: { data: OverviewData }) {
  const offline = data.server.online === false;
  const users = (data.recentUsers ?? []).slice(0, 5);
  return (
    <section className="flex h-full flex-col rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] sm:p-6 lg:col-span-6 xl:col-span-7">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="eyebrow">New Members</div>
          <h3 className="mt-2 font-display text-[17px] font-bold tracking-[-0.02em] text-ink">最近加入</h3>
        </div>
        <Link
          to="/users"
          className="group inline-flex items-center gap-1 pb-0.5 text-[12px] font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          全部用户
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>

      {users.length === 0 ? (
        <EmptyState
          compact
          className="flex-1"
          title={offline ? '目录服务离线' : '还没有成员'}
          description={
            offline
              ? '当前无法读取目录成员，请在服务恢复后重试。'
              : '创建第一位用户，开始搭建你的目录。'
          }
          action={
            <Link
              to="/users?new=1"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[linear-gradient(135deg,var(--btn-from),var(--btn-to))] px-3.5 text-[12.5px] font-medium text-white shadow-[var(--shadow-btn)] transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
              新建用户
            </Link>
          }
        />
      ) : (
        <div className="-mx-2 mt-3 divide-y divide-line/70">
          {users.map((user) => (
            <Link
              key={user.dn}
              to={`/users?user=${encodeURIComponent(user.dn)}`}
              className="group flex items-center gap-3 rounded-[12px] px-2 py-3 transition-colors hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Avatar name={user.cn} seed={user.uid || user.dn} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                    {user.cn}
                  </span>
                  <span className="truncate font-mono text-[10.5px] text-muted">@{user.uid}</span>
                </div>
                <p className="mt-1 truncate text-[11.5px] text-muted">
                  {[user.title, user.department].filter(Boolean).join(' · ') || '尚未填写职位与部门'}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span
                  className="whitespace-nowrap text-[11px] text-muted"
                  title={formatFullDateTime(user.createdAt)}
                >
                  {formatRelative(user.createdAt)}
                </span>
                {user.status === 'locked' ? (
                  <span className="text-[10px] font-medium text-danger-ink">已锁定</span>
                ) : null}
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Recent audit + 7-day activity                                      */
/* ------------------------------------------------------------------ */

function RecentAuditCard({ data }: { data: OverviewData }) {
  const offline = data.server.online === false;
  const events = (data.recentAudit ?? []).slice(0, 6);
  const activity = data.activity ?? [];
  const activityTotal = activity.reduce((sum, item) => sum + item.count, 0);
  const maxActivity = Math.max(1, ...activity.map((item) => item.count));

  return (
    <section className="flex h-full flex-col rounded-[22px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] sm:p-6 lg:col-span-6 xl:col-span-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="eyebrow">Recent Activity</div>
          <h3 className="mt-2 font-display text-[17px] font-bold tracking-[-0.02em] text-ink">最近操作</h3>
        </div>
        <Link
          to="/audit"
          className="group inline-flex items-center gap-1 pb-0.5 text-[12px] font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          全部审计
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>

      {events.length === 0 ? (
        <EmptyState
          compact
          className="flex-1"
          title={offline ? '目录服务离线' : '暂无操作记录'}
          description={
            offline
              ? '当前无法读取审计动态，请在服务恢复后重试。'
              : '登录、创建与修改等操作都会记录在这里，便于追溯。'
          }
          action={
            <Link
              to="/audit"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-line-strong bg-surface px-3.5 text-[12.5px] font-medium text-ink shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              查看操作审计
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          }
        />
      ) : (
        <div className="-mx-2 mt-3 divide-y divide-line/70">
          {events.map((event) => {
            const meta = auditCategoryMeta(event.category);
            const Icon = meta.icon;
            const success = event.result === 'success';
            const target = event.target || event.detail || '—';
            return (
              <Link
                key={event.id}
                to={`/audit?q=${encodeURIComponent(event.target || event.actionLabel || event.action)}`}
                className="group flex items-center gap-3 rounded-[12px] px-2 py-2.5 transition-colors hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                title={event.detail ? `${target} · ${event.detail}` : target}
              >
                <span className={cx('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]', toneTile[meta.tone])}>
                  <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[12.5px] font-medium text-ink transition-colors group-hover:text-primary">
                      {auditActionLabel(event)}
                    </span>
                    <span
                      className={cx(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        success ? 'bg-success' : 'bg-danger',
                      )}
                      title={success ? '操作成功' : '操作失败'}
                      aria-label={success ? '操作成功' : '操作失败'}
                    />
                  </div>
                  <p className="mt-0.5 truncate text-[11.5px] text-muted">
                    <span className="text-ink-2/85">{event.actorName || '系统'}</span>
                    <span className="mx-1 text-muted/55" aria-hidden="true">
                      →
                    </span>
                    {target}
                  </p>
                </div>
                <span
                  className="shrink-0 whitespace-nowrap text-[11px] text-muted"
                  title={formatFullDateTime(event.ts)}
                >
                  {formatRelative(event.ts)}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {activity.length > 0 ? (
        <div className="mt-auto pt-5">
          <div className="rounded-[14px] border border-line bg-surface-2/60 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">近 7 天操作</span>
              <span className="text-[11px] text-muted">
                {activityTotal > 0 ? (
                  <>
                    共 <span className="num font-semibold text-ink-2">{activityTotal}</span> 次
                  </>
                ) : (
                  '暂无操作'
                )}
              </span>
            </div>
            {activityTotal > 0 ? (
              <div className="mt-3 flex items-end gap-1.5" role="img" aria-label={`近 7 天共 ${activityTotal} 次操作`}>
                {activity.map((item) => {
                  const height = Math.max(4, Math.round((item.count / maxActivity) * 38));
                  return (
                    <div key={item.date} className="flex min-w-0 flex-1 flex-col items-center gap-1.5" title={`${item.date} · ${item.count} 次`}>
                      <div className="flex h-[38px] w-full items-end justify-center">
                        <div
                          className="w-full max-w-[22px] rounded-[4px] bg-[linear-gradient(180deg,var(--primary-2),var(--primary))] transition-[height] duration-500"
                          style={{ height: `${height}px`, opacity: item.count === 0 ? 0.25 : 1 }}
                        />
                      </div>
                      <span className="truncate text-[9px] leading-none text-muted">{item.label || item.date.slice(5).replace('-', '/')}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 text-[11.5px] text-muted">近 7 天还没有审计操作记录。</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Skeletons                                                          */
/* ------------------------------------------------------------------ */

function OverviewSkeleton() {
  return (
    <div className="mt-7 space-y-5" aria-label="正在加载概览" role="status">
      <div className="grid gap-5 xl:grid-cols-12">
        <Skeleton className="h-[260px] rounded-[24px] xl:col-span-8" />
        <Skeleton className="h-[260px] rounded-[24px] xl:col-span-4" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-[148px] rounded-[20px]" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <Skeleton className="h-[340px] rounded-[22px] lg:col-span-7 xl:col-span-4" />
        <Skeleton className="h-[340px] rounded-[22px] lg:col-span-5 xl:col-span-5" />
        <Skeleton className="h-[300px] rounded-[22px] lg:col-span-12 xl:col-span-3" />
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <Skeleton className="h-[360px] rounded-[22px] lg:col-span-6 xl:col-span-7" />
        <Skeleton className="h-[360px] rounded-[22px] lg:col-span-6 xl:col-span-5" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export function OverviewPage() {
  useDocumentTitle('概览');
  const navigate = useNavigate();
  const { user, server: authServer } = useAuth();
  const { data, loading, error, reload } = useAsyncData<OverviewData>(
    (signal) => api.get<OverviewData>('/overview', { signal }),
    'overview',
  );

  const adminName = user?.name ?? '目录管理员';
  const orgName = organizationDisplayName(data?.server ?? authServer, '当前目录');

  return (
    <div>
      <PageHeader
        eyebrow="Directory Overview"
        title={`${greeting()}，${adminName}`}
        description={`这里是 ${orgName} 目录的实时概览。`}
        actions={
          <>
            <span className="inline-flex h-10 items-center gap-2 rounded-[12px] border border-line bg-surface px-3.5 text-[12.5px] font-medium text-ink-2 shadow-[var(--shadow-sm)]">
              <CalendarDays className="h-4 w-4 text-muted" strokeWidth={1.9} aria-hidden="true" />
              {todayLabel()}
            </span>
            <Button icon={<Plus className="h-4 w-4" strokeWidth={2.2} />} onClick={() => navigate('/users?new=1')}>
              新建用户
            </Button>
          </>
        }
      />

      {loading && !data ? (
        <OverviewSkeleton />
      ) : error && !data ? (
        <div className="mt-7 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState
            title="暂时无法读取概览数据"
            message={error.message}
            onRetry={reload}
          />
        </div>
      ) : data ? (
        <div className="mt-7 space-y-5">
          <div className="grid gap-5 xl:grid-cols-12">
            <PulseCard data={data} onRetry={reload} />
            <CoverageCard coverage={data.passwordCoverage ?? { withPassword: 0, total: 0 }} offline={data.server.online === false} />
          </div>

          <StatCards data={data} />

          <div className="grid gap-5 lg:grid-cols-12">
            <DepartmentBars data={data} />
            <CompositionCard data={data} />
            <GroupSizesCard data={data} />
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            <RecentUsersCard data={data} />
            <RecentAuditCard data={data} />
          </div>

          {error ? (
            <p className="flex items-center justify-center gap-2 text-[11.5px] text-muted">
              刷新失败：{error.message}
              <button
                type="button"
                onClick={reload}
                className="font-medium text-primary underline-offset-2 hover:underline"
              >
                重试
              </button>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
