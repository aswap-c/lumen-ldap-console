import { useState, type ReactNode } from 'react';
import {
  Check,
  Clock,
  Cookie,
  Database,
  Download,
  FileDown,
  Fingerprint,
  HardDrive,
  Info,
  LockKeyhole,
  Moon,
  Network,
  Palette,
  RefreshCw,
  ScrollText,
  Server,
  ShieldCheck,
  Sun,
  Unplug,
  type LucideIcon,
} from 'lucide-react';
import { api, errorMessage, downloadFile } from '../lib/api';
import {
  connectionDisplayName,
  productLabel,
  protocolLabel,
} from '../lib/connections';
import { cx, fileStamp, formatClock, formatDateTime, formatLatency, formatRelative } from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import { useTheme, type Theme } from '../lib/theme';
import { useToast } from '../lib/toast';
import { useSwitchConnection } from '../lib/useSwitchConnection';
import type { SystemData } from '../lib/types';
import { toneTile, type Tone } from '../lib/visuals';
import { Button } from '../components/Button';
import { LogoMark } from '../components/Logo';
import {
  CopyButton,
  ErrorState,
  IconTile,
  InlineAlert,
  Skeleton,
} from '../components/Misc';
import { PageHeader } from '../components/PageHeader';

/* ------------------------------------------------------------------ */
/*  Building blocks                                                    */
/* ------------------------------------------------------------------ */

function SettingRow({
  label,
  value,
  mono = true,
  copy = true,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copy?: boolean;
}) {
  return (
    <div className="flex items-start gap-2 py-2.5 first:pt-0 last:pb-0">
      <span className="w-[92px] shrink-0 text-[12px] leading-relaxed text-muted">{label}</span>
      <span
        className={cx(
          'min-w-0 flex-1 break-all text-[12px] leading-relaxed',
          mono ? 'font-mono text-[11.5px] text-ink-2' : 'text-ink',
        )}
      >
        {value || '—'}
      </span>
      {copy && value ? (
        <CopyButton value={value} label={`复制${label}`} className="-my-1 -mr-1 shrink-0" />
      ) : null}
    </div>
  );
}

function SettingsCard({
  icon: Icon,
  tone,
  title,
  description,
  children,
  action,
}: {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-[20px] border border-line bg-surface p-5 shadow-[var(--shadow-sm)] sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <IconTile icon={Icon} tone={tone} size="sm" />
          <h2 className="font-display text-[15.5px] font-bold tracking-[-0.015em] text-ink">{title}</h2>
        </div>
        {action}
      </div>
      {description ? (
        <p className="mt-3 text-[12px] leading-relaxed text-muted">{description}</p>
      ) : null}
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Appearance preview                                                 */
/* ------------------------------------------------------------------ */

const THEME_OPTIONS: { value: Theme; label: string; hint: string; icon: LucideIcon }[] = [
  { value: 'light', label: '浅色', hint: '暖纸质感，适合白天与明亮环境', icon: Sun },
  { value: 'dark', label: '深色', hint: '低亮度界面，适合夜间与专注工作', icon: Moon },
];

function ThemePreview({ theme }: { theme: Theme }) {
  const dark = theme === 'dark';
  return (
    <div
      className={cx(
        'relative h-[92px] overflow-hidden rounded-[10px] border',
        dark ? 'border-[#222834] bg-[#0A0C11]' : 'border-[#E8E8E3] bg-[#F6F6F3]',
      )}
      aria-hidden="true"
    >
      {/* mini sidebar */}
      <div className="absolute inset-y-0 left-0 w-[27%] bg-[#0B0E14]">
        <div className="mx-2 mt-2.5 flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[linear-gradient(135deg,#818CF8,#22D3EE)]" />
          <span className="h-1 w-6 rounded-full bg-white/35" />
        </div>
        <div className="mx-1.5 mt-3 space-y-1.5">
          <span className="block h-1.5 w-full rounded-full bg-white/20" />
          <span className="block h-1.5 w-[88%] rounded-full bg-indigo-400/80" />
          <span className="block h-1.5 w-[70%] rounded-full bg-white/10" />
          <span className="block h-1.5 w-[80%] rounded-full bg-white/10" />
        </div>
      </div>
      {/* mini content */}
      <div className="absolute inset-y-0 left-[27%] right-0 p-2.5">
        <div className="flex items-center justify-between">
          <span className={cx('h-2 w-1/3 rounded-full', dark ? 'bg-white/25' : 'bg-black/25')} />
          <span className={cx('h-2 w-2 rounded-full', dark ? 'bg-indigo-400/80' : 'bg-indigo-500/70')} />
        </div>
        <div
          className={cx(
            'mt-2 flex h-[30px] items-center gap-1.5 rounded-[5px] border px-1.5',
            dark ? 'border-white/[0.07] bg-[#11151D]' : 'border-black/[0.06] bg-white',
          )}
        >
          <span className="h-3 w-3 rounded-[3px] bg-[#6366F1]/70" />
          <span className={cx('h-1.5 w-10 rounded-full', dark ? 'bg-white/20' : 'bg-black/15')} />
          <span className={cx('ml-auto h-1.5 w-5 rounded-full', dark ? 'bg-white/10' : 'bg-black/10')} />
        </div>
        <div className="mt-1.5 flex gap-1.5">
          <span
            className={cx(
              'h-[26px] flex-1 rounded-[5px] border',
              dark ? 'border-white/[0.07] bg-[#11151D]' : 'border-black/[0.06] bg-white',
            )}
          >
            <span className={cx('mx-1.5 mt-1.5 block h-1.5 w-2/3 rounded-full', dark ? 'bg-white/20' : 'bg-black/15')} />
            <span className={cx('mx-1.5 mt-1 block h-1 w-1/3 rounded-full', dark ? 'bg-white/10' : 'bg-black/10')} />
          </span>
          <span
            className={cx(
              'h-[26px] flex-1 rounded-[5px] border',
              dark ? 'border-white/[0.07] bg-[#11151D]' : 'border-black/[0.06] bg-white',
            )}
          >
            <span className={cx('mx-1.5 mt-1.5 block h-1.5 w-1/2 rounded-full', dark ? 'bg-white/20' : 'bg-black/15')} />
            <span className={cx('mx-1.5 mt-1 block h-1 w-2/3 rounded-full', dark ? 'bg-indigo-400/60' : 'bg-indigo-500/50')} />
          </span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export function SettingsPage() {
  useDocumentTitle('系统设置');
  const toast = useToast();
  const { theme, setTheme } = useTheme();
  const { switchConnection, switching } = useSwitchConnection();
  const { data, loading, error, reload } = useAsyncData<SystemData>(
    (signal) => api.get<SystemData>('/system', { signal }),
    'system',
  );

  const [exportingLdif, setExportingLdif] = useState(false);
  const [exportingAudit, setExportingAudit] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<{ kind: 'ldif' | 'audit'; at: string; filename: string } | null>(null);

  const handleExportLdif = async () => {
    if (exportingLdif) return;
    setExportingLdif(true);
    setExportError(null);
    try {
      const filename = await downloadFile('/export/ldif', `ldap-export-${fileStamp()}.ldif`);
      setLastExport({ kind: 'ldif', at: new Date().toISOString(), filename });
      toast.success('LDIF 已导出', `文件已开始下载：${filename}（包含密码哈希，请妥善保管）`);
    } catch (err) {
      const message = errorMessage(err);
      setExportError(message);
      toast.error('导出 LDIF 失败', message);
    } finally {
      setExportingLdif(false);
    }
  };

  const handleExportAudit = async () => {
    if (exportingAudit) return;
    setExportingAudit(true);
    setExportError(null);
    try {
      const filename = await downloadFile('/audit/export', `lumen-audit-${fileStamp()}.csv`);
      setLastExport({ kind: 'audit', at: new Date().toISOString(), filename });
      toast.success('审计 CSV 已导出', `文件已开始下载：${filename}`);
    } catch (err) {
      const message = errorMessage(err);
      setExportError(message);
      toast.error('导出审计 CSV 失败', message);
    } finally {
      setExportingAudit(false);
    }
  };

  const server = data?.server;
  const directory = data?.directory;
  const consoleInfo = data?.console;
  const online = server?.online !== false;
  const policies = directory?.policies;
  const baseDn = (server?.baseDn ?? '').trim();
  const counts = directory?.counts;
  const serverName = (server?.name ?? '').trim() || (server?.product ?? '').trim() || 'LDAP';
  const connectionName = connectionDisplayName(server, '未命名连接');
  const consoleOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const transportSummary = server
    ? `${server.tls ? 'LDAPS · 已启用 TLS' : 'LDAP · 明文传输'}${
        server.tlsCaConfigured
          ? ' · 已配置自定义 CA'
          : server.tls
            ? ' · 系统信任链'
            : ''
      }`
    : '—';

  return (
    <div>
      <PageHeader
        eyebrow="System / Settings"
        title="系统设置"
        description="查看当前 LDAP 连接、目录结构与控制台运行信息。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              loading={switching}
              icon={<Unplug className="h-4 w-4" strokeWidth={1.9} />}
              onClick={() => void switchConnection()}
              disabled={switching}
            >
              {switching ? '正在断开…' : '切换 / 新建连接'}
            </Button>
            <Button
              variant="secondary"
              loading={loading}
              icon={<RefreshCw className={cx('h-4 w-4', loading && 'animate-spin')} strokeWidth={2} />}
              onClick={reload}
              disabled={loading}
            >
              {loading ? '正在刷新…' : '刷新状态'}
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <div className="mt-6 space-y-5" role="status" aria-label="正在加载系统信息">
          <Skeleton className="h-[172px] rounded-[24px]" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <Skeleton key={index} className={cx('rounded-[20px]', index === 2 || index === 4 ? 'h-[292px]' : 'h-[248px]')} />
            ))}
          </div>
        </div>
      ) : error && !data ? (
        <div className="mt-6 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState title="加载系统信息失败" message={error.message} onRetry={reload} />
        </div>
      ) : data && server && directory && consoleInfo ? (
        <>
          {error ? (
            <InlineAlert
              tone="error"
              className="mt-4"
              action={
                <button
                  type="button"
                  onClick={reload}
                  className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
                >
                  重试
                </button>
              }
            >
              刷新系统信息失败：{error.message}
            </InlineAlert>
          ) : null}

          {/* Service status hero */}
          <section
            className={cx(
              'relative isolate mt-6 overflow-hidden rounded-[24px] border p-6 text-white shadow-[0_24px_60px_-32px_rgba(16,24,40,0.6)] sm:p-7',
              online ? 'border-white/[0.06] bg-[#0D1118]' : 'border-rose-400/20 bg-[#120D11]',
            )}
          >
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: online
                  ? 'radial-gradient(58% 100% at 100% 100%, rgba(34,211,238,0.15), transparent 62%), radial-gradient(52% 90% at 0% 0%, rgba(99,102,241,0.25), transparent 66%)'
                  : 'radial-gradient(58% 100% at 100% 100%, rgba(248,113,113,0.12), transparent 62%), radial-gradient(52% 90% at 0% 0%, rgba(220,38,38,0.2), transparent 66%)',
              }}
              aria-hidden="true"
            />
            <div
              className="dot-grid pointer-events-none absolute inset-0 opacity-25"
              style={{
                maskImage: 'radial-gradient(ellipse 55% 100% at 88% 50%, black, transparent 76%)',
                WebkitMaskImage: 'radial-gradient(ellipse 55% 100% at 88% 50%, black, transparent 76%)',
              }}
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="relative flex h-2 w-2" aria-hidden="true">
                    {online ? (
                      <span className="absolute inline-flex h-full w-full animate-pulse-soft rounded-full bg-emerald-400 opacity-70" />
                    ) : null}
                    <span
                      className={cx(
                        'relative inline-flex h-2 w-2 rounded-full',
                        online
                          ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                          : 'bg-rose-400 shadow-[0_0_10px_rgba(248,113,113,0.9)]',
                      )}
                    />
                  </span>
                  <span className="eyebrow on-dark">Service Status</span>
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-[3px] text-[9.5px] font-medium tracking-wide text-white/50">
                    {online ? '实时' : '异常'}
                  </span>
                  {server.checkedAt ? (
                    <span className="text-[10.5px] text-white/35" title={formatDateTime(server.checkedAt)}>
                      最后检测 {formatRelative(server.checkedAt)}
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-3.5 font-display text-[24px] font-bold leading-tight tracking-[-0.02em] text-white sm:text-[27px]">
                  {online ? `${serverName} 运行正常` : '目录服务不可达'}
                </h2>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-white/50">
                  {baseDn ? (
                    <>
                      <span className="font-mono text-[11.5px] text-white/65">{baseDn}</span>
                      <span className="text-white/20" aria-hidden="true">
                        ·
                      </span>
                    </>
                  ) : null}
                  <span>{productLabel(server)}</span>
                  <span className="text-white/20" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    {protocolLabel(server)} · {server.tls ? 'LDAPS' : '未启用 TLS'}
                    {server.tlsCaConfigured ? ' · 自定义 CA' : ''}
                  </span>
                </p>
                {!online ? (
                  <p className="mt-3 max-w-[460px] rounded-[12px] border border-rose-400/20 bg-rose-500/[0.08] px-3.5 py-2.5 text-[12px] leading-relaxed text-rose-100/80">
                    无法连接 LDAP 目录服务，连接信息与统计可能不是最新数据。请检查目录服务器状态后重试。
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-x-7 gap-y-4 sm:gap-x-9">
                <div>
                  <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/38">响应延迟</div>
                  <div className="num mt-1.5 text-[22px] font-bold leading-none tracking-[-0.02em] text-white">
                    {online ? formatLatency(server.latencyMs) : '—'}
                  </div>
                </div>
                <span className="hidden h-9 w-px bg-white/10 sm:block" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/38">Base DN</div>
                  <div className="mt-2 truncate font-mono text-[12px] font-medium leading-none text-white/85" title={baseDn}>
                    {baseDn || '未设置'}
                  </div>
                </div>
                <span className="hidden h-9 w-px bg-white/10 sm:block" aria-hidden="true" />
                <div>
                  <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/38">控制台版本</div>
                  <div className="num mt-1.5 text-[16px] font-bold leading-none tracking-[-0.01em] text-white">
                    v{consoleInfo.version}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Settings grid */}
          <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Current connection */}
            <SettingsCard icon={Server} tone="iris" title="当前连接">
              <div className="divide-y divide-line/70">
                <SettingRow label="连接名称" value={connectionName} mono={false} copy={false} />
                <SettingRow
                  label="连接类型"
                  value={server.default ? '默认连接（登录页预填）' : '登录时手动连接'}
                  mono={false}
                  copy={false}
                />
                <SettingRow label="服务器地址" value={server.ldapUrl} />
                <SettingRow label="传输安全" value={transportSummary} mono={false} copy={false} />
                <SettingRow label="管理员 DN" value={server.adminDn} />
                <SettingRow label="Base DN" value={baseDn} />
                <SettingRow label="目录产品" value={productLabel(server)} mono={false} copy={false} />
              </div>
              <p className="mt-3.5 flex items-start gap-1.5 rounded-[10px] border border-line bg-surface-2/70 px-3 py-2 text-[11px] leading-relaxed text-muted">
                <Info className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                连接信息来自本次登录填写，仅保存在当前会话；切换目录请使用「切换 / 新建连接」。管理员密码不落盘、不回显。
              </p>
            </SettingsCard>

            {/* Directory structure */}
            <SettingsCard icon={Network} tone="sky" title="目录结构">
              <div className="divide-y divide-line/70">
                <SettingRow label="用户容器" value={directory.usersBaseDn} />
                <SettingRow label="用户组容器" value={directory.groupsBaseDn} />
                <SettingRow label="服务账号容器" value={directory.servicesBaseDn} />
                <SettingRow label="Base DN" value={baseDn} />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  { label: '用户', value: counts?.users ?? 0 },
                  { label: '用户组', value: counts?.groups ?? 0 },
                  { label: '服务账号', value: counts?.services ?? 0 },
                  { label: '部门', value: counts?.departments ?? 0 },
                  { label: '目录单元', value: counts?.ous ?? 0 },
                ].map((item) => (
                  <span
                    key={item.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-ink-2"
                  >
                    {item.label}
                    <span className="num font-semibold tabular-nums text-ink">{item.value}</span>
                  </span>
                ))}
              </div>
              <div className="mt-4 border-t border-line/70 pt-3.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">目录策略</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[
                    { label: '用户类型', value: policies?.userType ?? 'inetOrgPerson' },
                    { label: '组类型', value: policies?.groupType ?? 'groupOfNames' },
                    {
                      label: '服务账号结构',
                      value: policies?.serviceType ?? 'organizationalRole + simpleSecurityObject',
                    },
                    { label: '密码哈希', value: policies?.passwordHashing ?? 'SSHA' },
                  ].map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1.5 rounded-[8px] border border-line bg-surface-2/70 px-2 py-1 text-[10.5px] leading-relaxed"
                    >
                      <span className="text-muted">{item.label}</span>
                      <code className="font-mono text-[10px] text-ink-2">{item.value}</code>
                    </span>
                  ))}
                </div>
              </div>
            </SettingsCard>

            {/* Data & backup */}
            <SettingsCard
              icon={Database}
              tone="amber"
              title="数据与备份"
              description="导出完整目录 LDIF（包含密码哈希，请妥善保管），或导出操作审计 CSV。每次导出都会记录到操作审计。"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  loading={exportingLdif}
                  icon={<FileDown className="h-4 w-4" strokeWidth={1.9} />}
                  onClick={() => void handleExportLdif()}
                >
                  {exportingLdif ? '正在导出…' : '导出 LDIF'}
                </Button>
                <Button
                  variant="secondary"
                  loading={exportingAudit}
                  icon={<Download className="h-4 w-4" strokeWidth={1.9} />}
                  onClick={() => void handleExportAudit()}
                >
                  {exportingAudit ? '正在导出…' : '导出审计 CSV'}
                </Button>
              </div>
              <div className="mt-3.5">
                <InlineAlert tone="warning">
                  LDIF 包含完整目录条目与密码哈希，请仅在受控环境保存与传输；审计 CSV 含操作人、对象与 IP 信息。
                </InlineAlert>
              </div>
              {exportError ? (
                <div className="mt-3">
                  <InlineAlert tone="error">{exportError}</InlineAlert>
                </div>
              ) : null}
              {lastExport ? (
                <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                  <Check className="h-3.5 w-3.5 text-success-ink" strokeWidth={2.2} aria-hidden="true" />
                  本次会话最近导出：{lastExport.kind === 'ldif' ? 'LDIF' : '审计 CSV'} · {formatClock(lastExport.at)}
                  <span className="break-all font-mono text-[10.5px] text-ink-2">{lastExport.filename}</span>
                </p>
              ) : (
                <p className="mt-3 text-[11px] text-muted">本次会话尚未导出；导出时间仅在本页会话内显示。</p>
              )}
            </SettingsCard>

            {/* Appearance */}
            <SettingsCard
              icon={Palette}
              tone="violet"
              title="外观"
              description="选择你偏好的界面主题。设置仅保存在本机浏览器（localStorage），不会写入服务端。"
            >
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="界面主题">
                {THEME_OPTIONS.map((option) => {
                  const active = theme === option.value;
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setTheme(option.value)}
                      className={cx(
                        'rounded-[14px] border p-2.5 text-left transition-[border-color,box-shadow,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                        active
                          ? 'border-primary/60 bg-primary/[0.04] ring-2 ring-primary/10'
                          : 'border-line hover:border-line-strong hover:bg-surface-2',
                      )}
                    >
                      <ThemePreview theme={option.value} />
                      <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                            <Icon
                              className={cx('h-3.5 w-3.5', active ? 'text-primary' : 'text-muted')}
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            {option.label}
                          </span>
                          <span className="mt-1 block text-[10.5px] leading-snug text-muted">{option.hint}</span>
                        </span>
                        <span
                          className={cx(
                            'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                            active ? 'border-primary bg-primary text-white' : 'border-line-strong bg-surface',
                          )}
                          aria-hidden="true"
                        >
                          {active ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                <Palette className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                当前主题：{theme === 'dark' ? '深色' : '浅色（默认）'}；切换后立即生效并记住在本机浏览器中，顶栏的主题按钮也可快速切换。
              </p>
            </SettingsCard>

            {/* Console & security */}
            <SettingsCard icon={ShieldCheck} tone="emerald" title="控制台与安全">
              <div className="divide-y divide-line/70">
                {[
                  {
                    icon: Clock,
                    label: '会话有效期',
                    value: `${consoleInfo.sessionTtlHours ?? 8} 小时（滑动过期）`,
                  },
                  {
                    icon: Cookie,
                    label: '会话 Cookie',
                    value: 'HttpOnly · SameSite=Lax · Path=/',
                  },
                  {
                    icon: ShieldCheck,
                    label: 'CSRF 防护',
                    value: '写请求需携带 X-CSRF-Token',
                  },
                  {
                    icon: LockKeyhole,
                    label: '凭据存储',
                    value: 'LDAP 密码仅保存在内存会话，不落盘',
                  },
                  {
                    icon: Fingerprint,
                    label: '密码哈希',
                    value: `${policies?.passwordHashing ?? 'SSHA'} 哈希写入目录`,
                  },
                  {
                    icon: ScrollText,
                    label: '审计日志',
                    value: `${consoleInfo.auditEvents ?? 0} 条事件 · JSONL 持久化，超 4MB 轮转`,
                  },
                  {
                    icon: HardDrive,
                    label: '备份导出',
                    value: consoleInfo.ldifExport === false ? '已关闭' : '支持完整 LDIF 导出',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0">
                      <span className={cx('mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px]', toneTile.emerald)}>
                        <Icon className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                      </span>
                      <span className="w-[84px] shrink-0 text-[12px] leading-relaxed text-muted">{item.label}</span>
                      <span className="min-w-0 flex-1 break-words text-right text-[11.5px] leading-relaxed text-ink-2">
                        {item.value}
                      </span>
                    </div>
                  );
                })}
              </div>
            </SettingsCard>

            {/* About */}
            <SettingsCard icon={Info} tone="iris" title="关于 Lumen">
              <div className="flex items-center gap-3.5 rounded-[16px] border border-line bg-[linear-gradient(135deg,var(--primary-soft),transparent_68%)] p-4">
                <LogoMark size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-[20px] font-bold leading-none tracking-[-0.04em] text-ink">
                      Lumen
                    </span>
                    <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
                      v{consoleInfo.version}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                    为 LDAP 目录设计的控制台 —— 让目录管理清晰而优雅。
                  </p>
                </div>
              </div>
              <div className="mt-3 divide-y divide-line/70">
                <SettingRow label="控制台版本" value={`${consoleInfo.name || 'Lumen'} v${consoleInfo.version}`} mono={false} copy={false} />
                <SettingRow label="服务端口" value={String(consoleInfo.port)} mono={false} copy={false} />
                <SettingRow label="服务地址" value={consoleOrigin} copy />
                <SettingRow
                  label="启动时间"
                  value={consoleInfo.startedAt ? formatDateTime(consoleInfo.startedAt) : '—'}
                  mono={false}
                  copy={false}
                />
                <SettingRow
                  label="数据来源"
                  value={[productLabel(server), baseDn].filter(Boolean).join(' · ')}
                  mono={false}
                  copy={false}
                />
              </div>
              <p className="mt-3.5 text-center text-[10.5px] leading-relaxed text-muted">
                Lumen · 为 LDAP 目录设计的控制台 · 配置只读展示
              </p>
            </SettingsCard>
          </div>
        </>
      ) : null}
    </div>
  );
}
