import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Activity,
  CalendarRange,
  Clock,
  Download,
  Globe,
  LogIn,
  RotateCcw,
  Server,
  ShieldAlert,
  UserRound,
} from 'lucide-react';
import { api, errorMessage, downloadFile } from '../lib/api';
import { cx, fileStamp, formatFullDateTime, formatShortDateTime } from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import type { AuditData, AuditEvent } from '../lib/types';
import {
  auditActionLabel,
  auditCategoryMeta,
  toneDot,
  toneTile,
  type Tone,
} from '../lib/visuals';
import { Button } from '../components/Button';
import { SearchInput } from '../components/Inputs';
import {
  EmptyState,
  ErrorState,
  IconTile,
  InlineAlert,
  Pagination,
  Pill,
  Segmented,
  Skeleton,
} from '../components/Misc';
import { PageHeader } from '../components/PageHeader';

const PAGE_SIZE = 12;
const BASE_CATEGORY_KEYS = ['auth', 'user', 'group', 'service', 'ou', 'system'];

const STAT_META: { key: 'today' | 'week' | 'logins' | 'failures'; label: string; icon: typeof Activity; tone: Tone }[] = [
  { key: 'today', label: '今日操作', icon: Activity, tone: 'iris' },
  { key: 'week', label: '近 7 天', icon: CalendarRange, tone: 'sky' },
  { key: 'logins', label: '成功登录', icon: LogIn, tone: 'emerald' },
  { key: 'failures', label: '失败操作', icon: ShieldAlert, tone: 'rose' },
];

function ResultPill({ result }: { result: string }) {
  const success = result === 'success';
  return (
    <Pill tone={success ? 'emerald' : 'rose'} dot={success ? 'bg-success' : 'bg-danger'}>
      {success ? '成功' : '失败'}
    </Pill>
  );
}

function TableSkeleton() {
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <tr key={index} className="border-b border-line/70 last:border-0">
          <td className="px-5 py-4">
            <Skeleton className="h-3.5 w-[96px]" />
          </td>
          <td className="px-3 py-4">
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-8 w-8 rounded-[10px]" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-2.5 w-16" />
              </div>
            </div>
          </td>
          <td className="px-3 py-4">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-48" />
            </div>
          </td>
          <td className="px-3 py-4">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-2.5 w-24" />
            </div>
          </td>
          <td className="px-3 py-4">
            <Skeleton className="h-3.5 w-20" />
          </td>
          <td className="px-5 py-4">
            <Skeleton className="h-5 w-14 rounded-full" />
          </td>
        </tr>
      ))}
    </>
  );
}

function CardsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden" role="status" aria-label="正在加载审计记录">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="rounded-[16px] border border-line bg-surface p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-8 w-8 rounded-[10px]" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-3/4" />
              <div className="flex gap-3">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AuditPage() {
  useDocumentTitle('操作审计');
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const qParam = searchParams.get('q') ?? '';
  const categoryParam = searchParams.get('category') ?? 'all';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);

  const [searchInput, setSearchInput] = useState(qParam);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    if (searchInput === qParam) return;
    const timer = window.setTimeout(() => {
      updateParams({ q: searchInput.trim() || null, page: null });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, qParam, updateParams]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (qParam) p.set('q', qParam);
    if (categoryParam && categoryParam !== 'all') p.set('category', categoryParam);
    p.set('page', String(page));
    p.set('pageSize', String(PAGE_SIZE));
    return p.toString();
  }, [qParam, categoryParam, page]);

  const auditState = useAsyncData<AuditData>(
    (signal) => api.get<AuditData>(`/audit?${query}`, { signal }),
    `audit:${query}`,
  );

  const data = auditState.data;
  const loading = auditState.loading;
  const error = auditState.error;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const stats = data?.stats;

  const categories = data?.categories ?? [];
  const categoryCountMap = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    for (const category of categories) map.set(category.key, category);
    return map;
  }, [categories]);

  const categoryKeys = useMemo(() => {
    const extras = categories.map((category) => category.key).filter((key) => !BASE_CATEGORY_KEYS.includes(key));
    return [...BASE_CATEGORY_KEYS, ...extras];
  }, [categories]);

  const activeCategory =
    categoryParam === 'all' || categoryKeys.includes(categoryParam) ? categoryParam : 'all';

  const allCount = useMemo(
    () => categories.reduce((sum, category) => sum + (category.count ?? 0), 0),
    [categories],
  );

  // Normalize unknown category params once data is available.
  useEffect(() => {
    if (!data) return;
    if (categoryParam !== 'all' && !categoryKeys.includes(categoryParam)) {
      updateParams({ category: null, page: null });
    }
  }, [data, categoryParam, categoryKeys, updateParams]);

  const segmentOptions = useMemo(() => {
    const options: { value: string; label: React.ReactNode; count: number }[] = [
      { value: 'all', label: '全部', count: allCount },
    ];
    for (const key of categoryKeys) {
      const meta = auditCategoryMeta(key);
      const label = categoryCountMap.get(key)?.label ?? meta.label;
      options.push({
        value: key,
        label: (
          <span className="inline-flex items-center gap-1.5">
            <span className={cx('h-1.5 w-1.5 rounded-full', toneDot[meta.tone])} aria-hidden="true" />
            {label}
          </span>
        ),
        count: categoryCountMap.get(key)?.count ?? 0,
      });
    }
    return options;
  }, [allCount, categoryKeys, categoryCountMap]);

  // Keep page params valid after filters change / records removed.
  useEffect(() => {
    if (loading || !data) return;
    if (data.total === 0) {
      if (page > 1) updateParams({ page: null });
    } else if (page > Math.max(1, data.totalPages)) {
      updateParams({ page: data.totalPages <= 1 ? null : String(data.totalPages) });
    }
  }, [data, loading, page, updateParams]);

  const hasFilters = Boolean(qParam) || activeCategory !== 'all';

  const resetFilters = () => {
    setSearchInput('');
    updateParams({ q: null, category: null, page: null });
  };

  const handleCategoryChange = (value: string) => {
    updateParams({ category: value === 'all' ? null : value, page: null });
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage === page) return;
    updateParams({ page: nextPage <= 1 ? null : String(nextPage) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const filename = await downloadFile('/audit/export', `lumen-audit-${fileStamp()}.csv`);
      toast.success('审计日志已导出', `文件已开始下载：${filename}`);
      auditState.reload();
    } catch (err) {
      const message = errorMessage(err);
      setExportError(message);
      toast.error('导出审计日志失败', message);
    } finally {
      setExporting(false);
    }
  };

  const statHint: Record<string, string> = {
    today: '按 Asia/Shanghai 自然日',
    week: '含今日在内的近 7 天',
    logins: '管理员成功登录次数',
    failures: '登录失败与操作失败',
  };

  const emptyState = hasFilters ? (
    <EmptyState
      title="没有找到匹配的审计记录"
      description="尝试更换关键词或类别；审计计数为全量统计，不受筛选影响。"
      action={
        <Button
          variant="secondary"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />}
          onClick={resetFilters}
        >
          重置筛选
        </Button>
      }
    />
  ) : (
    <EmptyState
      title="暂无操作记录"
      description="登录、成员变更、用户组与目录结构操作都会自动记录在这里，便于追溯与合规检查。"
    />
  );

  const renderRows = () => {
    if (loading) return <TableSkeleton />;
    if (error) {
      return (
        <tr>
          <td colSpan={6}>
            <ErrorState title="加载审计记录失败" message={error.message} onRetry={auditState.reload} compact />
          </td>
        </tr>
      );
    }
    if (items.length === 0) {
      return (
        <tr>
          <td colSpan={6}>{emptyState}</td>
        </tr>
      );
    }
    return items.map((event: AuditEvent) => {
      const meta = auditCategoryMeta(event.category);
      const CatIcon = meta.icon;
      return (
        <tr key={event.id} className="border-b border-line/70 transition-colors last:border-0 hover:bg-ink/[0.025]">
          <td className="px-5 py-3.5 align-top">
            <span
              className="inline-block whitespace-nowrap font-mono text-[11.5px] tabular-nums leading-relaxed text-ink-2"
              title={formatFullDateTime(event.ts)}
            >
              {formatShortDateTime(event.ts)}
            </span>
          </td>
          <td className="px-3 py-3.5 align-top">
            <div className="flex items-center gap-2.5">
              <span className={cx('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]', toneTile[meta.tone])}>
                <CatIcon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <span className="block max-w-[128px] truncate text-[12.5px] font-medium leading-snug text-ink" title={auditActionLabel(event)}>
                  {auditActionLabel(event)}
                </span>
                <span className="mt-0.5 block max-w-[128px] truncate font-mono text-[9.5px] leading-snug text-muted/80" title={event.action}>
                  {event.action}
                </span>
              </div>
            </div>
          </td>
          <td className="px-3 py-3.5 align-top">
            <p
              className="max-w-[300px] truncate text-[12.5px] font-medium leading-snug text-ink"
              title={event.targetDn ? `${event.target ?? ''} · ${event.targetDn}` : event.target ?? undefined}
            >
              {event.target || '—'}
            </p>
            <p className="mt-0.5 max-w-[320px] truncate text-[11.5px] leading-relaxed text-muted" title={event.detail || undefined}>
              {event.detail || '—'}
            </p>
            {event.connection ? (
              <p
                className="mt-1 flex max-w-[320px] items-center gap-1 font-mono text-[9.5px] leading-snug text-muted/75"
                title={`连接：${event.connection}`}
              >
                <Server className="h-2.5 w-2.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="truncate">{event.connection}</span>
              </p>
            ) : null}
          </td>
          <td className="px-3 py-3.5 align-top">
            <p className="max-w-[112px] truncate text-[12px] leading-snug text-ink-2" title={event.actor || undefined}>
              {event.actorName || '系统'}
            </p>
            <p className="mt-0.5 max-w-[112px] truncate font-mono text-[9.5px] leading-snug text-muted/80" title={event.actor || undefined}>
              {event.actor || '—'}
            </p>
          </td>
          <td className="px-3 py-3.5 align-top">
            <span className="whitespace-nowrap font-mono text-[11px] leading-relaxed text-ink-2">
              {event.ip || '—'}
            </span>
          </td>
          <td className="px-5 py-3.5 align-top">
            <ResultPill result={event.result} />
          </td>
        </tr>
      );
    });
  };

  const renderCards = () => {
    if (loading) return <CardsSkeleton />;
    if (error) {
      return (
        <div className="rounded-[18px] border border-line bg-surface shadow-[var(--shadow-sm)] xl:hidden">
          <ErrorState title="加载审计记录失败" message={error.message} onRetry={auditState.reload} compact />
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <div className="rounded-[18px] border border-line bg-surface shadow-[var(--shadow-sm)] xl:hidden">
          {emptyState}
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
        {items.map((event) => {
          const meta = auditCategoryMeta(event.category);
          const CatIcon = meta.icon;
          return (
            <article key={event.id} className="rounded-[16px] border border-line bg-surface p-4 shadow-[var(--shadow-sm)]">
              <div className="flex items-start gap-3">
                <span className={cx('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]', toneTile[meta.tone])}>
                  <CatIcon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[13px] font-medium leading-snug text-ink">
                      {auditActionLabel(event)}
                    </span>
                    <span className="hidden truncate font-mono text-[9.5px] text-muted/80 sm:inline">
                      {event.action}
                    </span>
                    <span className="ml-auto">
                      <ResultPill result={event.result} />
                    </span>
                  </div>
                  <p
                    className="mt-1.5 truncate text-[12.5px] font-medium leading-snug text-ink-2"
                    title={event.targetDn ? `${event.target ?? ''} · ${event.targetDn}` : event.target ?? undefined}
                  >
                    {event.target || '—'}
                  </p>
                  {event.detail ? (
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-muted" title={event.detail}>
                      {event.detail}
                    </p>
                  ) : null}
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted">
                    <span className="inline-flex items-center gap-1" title={event.actor || undefined}>
                      <UserRound className="h-3 w-3" strokeWidth={1.9} aria-hidden="true" />
                      {event.actorName || '系统'}
                    </span>
                    <span className="inline-flex items-center gap-1" title={formatFullDateTime(event.ts)}>
                      <Clock className="h-3 w-3" strokeWidth={1.9} aria-hidden="true" />
                      {formatShortDateTime(event.ts)}
                    </span>
                    {event.ip ? (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Globe className="h-3 w-3" strokeWidth={1.9} aria-hidden="true" />
                        {event.ip}
                      </span>
                    ) : null}
                    {event.connection ? (
                      <span
                        className="inline-flex w-full min-w-0 items-center gap-1 font-mono text-[9.5px] text-muted/80"
                        title={`连接：${event.connection}`}
                      >
                        <Server className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                        <span className="truncate">{event.connection}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  };

  const initialLoading = loading && !data;

  return (
    <div>
      <PageHeader
        eyebrow="Security / Audit Trail"
        title="操作审计"
        description="记录每一次登录与目录变更，便于追溯与合规检查。"
        actions={
          <Button
            variant="secondary"
            loading={exporting}
            icon={<Download className="h-4 w-4" strokeWidth={1.9} />}
            onClick={() => void handleExport()}
          >
            {exporting ? '正在导出…' : '导出 CSV'}
          </Button>
        }
      />

      {exportError ? (
        <InlineAlert
          tone="error"
          className="mt-4"
          action={
            <button
              type="button"
              onClick={() => void handleExport()}
              className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
            >
              重试导出
            </button>
          }
        >
          导出失败：{exportError}
        </InlineAlert>
      ) : null}

      {/* Stats */}
      <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {initialLoading
          ? [0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-[104px] rounded-[18px]" />)
          : STAT_META.map((stat) => {
              const Icon = stat.icon;
              const value = stats ? stats[stat.key] ?? 0 : 0;
              return (
                <div
                  key={stat.key}
                  className="relative overflow-hidden rounded-[18px] border border-line bg-surface p-4 shadow-[var(--shadow-sm)] sm:p-5"
                >
                  <div className="flex items-center gap-2.5">
                    <IconTile icon={Icon} tone={stat.tone} size="sm" />
                    <span className="text-[12px] font-medium text-ink-2">{stat.label}</span>
                  </div>
                  <div className="num mt-3 text-[28px] font-bold leading-none tracking-[-0.03em] text-ink">
                    {value}
                  </div>
                  <p className="mt-2 truncate text-[10.5px] leading-snug text-muted" title={statHint[stat.key]}>
                    {statHint[stat.key]}
                  </p>
                </div>
              );
            })}
      </div>

      {initialLoading ? (
        <div className="mt-6 space-y-4" role="status" aria-label="正在加载操作审计">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Skeleton className="h-10 w-full max-w-[520px] rounded-[12px]" />
            <Skeleton className="h-10 w-full max-w-[280px] rounded-[12px]" />
          </div>
          <div className="hidden overflow-hidden rounded-[20px] border border-line bg-surface xl:block">
            <table className="w-full">
              <tbody>
                <TableSkeleton />
              </tbody>
            </table>
          </div>
          <CardsSkeleton />
        </div>
      ) : error && !data ? (
        <div className="mt-6 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState title="加载操作审计失败" message={error.message} onRetry={auditState.reload} />
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="mt-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Segmented
              options={segmentOptions}
              value={activeCategory}
              onChange={handleCategoryChange}
              ariaLabel="按类别筛选审计记录"
            />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <SearchInput
                value={searchInput}
                onChange={setSearchInput}
                placeholder="搜索操作人、对象、动作或详情…"
                ariaLabel="搜索审计记录"
                className="w-full sm:w-[280px]"
              />
              <div className="flex shrink-0 items-center justify-between gap-2.5 text-[12px] text-muted sm:justify-start">
                <span className="whitespace-nowrap">
                  共 <span className="num font-semibold text-ink">{loading ? '…' : total}</span> 条记录
                </span>
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 rounded-[8px] text-[11.5px] font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                    重置
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Desktop table */}
          <div className="mt-5 hidden overflow-hidden rounded-[20px] border border-line bg-surface shadow-[var(--shadow-sm)] xl:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left" aria-busy={loading || undefined}>
                <thead>
                  <tr className="border-b border-line bg-surface-2/80 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                    <th scope="col" className="w-[124px] px-5 py-3.5 font-semibold">
                      时间
                    </th>
                    <th scope="col" className="w-[184px] px-3 py-3.5 font-semibold">
                      动作
                    </th>
                    <th scope="col" className="px-3 py-3.5 font-semibold">
                      对象
                    </th>
                    <th scope="col" className="w-[136px] px-3 py-3.5 font-semibold">
                      操作人
                    </th>
                    <th scope="col" className="w-[112px] px-3 py-3.5 font-semibold">
                      IP
                    </th>
                    <th scope="col" className="w-[88px] px-5 py-3.5 font-semibold">
                      结果
                    </th>
                  </tr>
                </thead>
                <tbody>{renderRows()}</tbody>
              </table>
            </div>
          </div>

          {/* Mobile / tablet cards */}
          <div className="mt-5 xl:hidden">{renderCards()}</div>

          {data && total > 0 && !error ? (
            <Pagination
              className="mt-5"
              page={page}
              totalPages={totalPages}
              total={total}
              pageSize={PAGE_SIZE}
              onPageChange={handlePageChange}
              unit="条"
            />
          ) : null}

          <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-line bg-surface text-[9px] font-semibold" aria-hidden="true">
              i
            </span>
            审计时间以 Asia/Shanghai 展示；每条记录标注事件发生时的 LDAP 连接；类别计数与统计为全量数据，不受搜索与类别筛选影响。
          </p>
        </>
      )}
    </div>
  );
}
