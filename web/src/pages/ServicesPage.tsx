import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserRound,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { connectionDisplayName } from '../lib/connections';
import { fetchAllUsers } from '../lib/data';
import { cx, formatFullDateTime, formatRelative } from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import type { Service, SystemData, User } from '../lib/types';
import { Button } from '../components/Button';
import { Menu, MenuItem, MenuSeparator } from '../components/Menu';
import {
  Avatar,
  CopyButton,
  EmptyState,
  ErrorState,
  IconTile,
  InlineAlert,
  Pill,
  Skeleton,
} from '../components/Misc';
import { ConfirmDialog } from '../components/Modal';
import { PageHeader } from '../components/PageHeader';
import { ResetPasswordDialog, type ResetTarget } from '../components/ResetPasswordDialog';
import { ServiceFormModal } from '../components/services/ServiceFormModal';

function ServiceCardSkeleton() {
  return (
    <div className="rounded-[20px] border border-line bg-surface p-6">
      <div className="flex items-start gap-3">
        <Skeleton className="h-10 w-10 rounded-[12px]" />
        <div className="flex-1 space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-3 w-40" />
        </div>
        <Skeleton className="h-8 w-8 rounded-[9px]" />
      </div>
      <div className="mt-4 space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-2/3" />
      </div>
      <Skeleton className="mt-4 h-[68px] rounded-[12px]" />
      <div className="mt-4 flex items-center gap-2.5">
        <Skeleton className="h-7 w-7 rounded-full" />
        <Skeleton className="h-3.5 w-28" />
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-line/80 pt-3.5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-9 w-24 rounded-[10px]" />
      </div>
    </div>
  );
}

export function ServicesPage() {
  useDocumentTitle('服务账号');
  const toast = useToast();
  const { server } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const serviceParam = searchParams.get('service');
  const createOpen = searchParams.get('new') === '1';

  const [rev, setRev] = useState(0);
  const [editService, setEditService] = useState<Service | null>(null);
  const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Service | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const createdRef = useRef<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());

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

  const servicesState = useAsyncData<Service[]>(
    (signal) =>
      api
        .get<{ items: Service[]; total: number }>('/services', { signal })
        .then((response) => response.items ?? []),
    `services:${rev}`,
  );
  const usersState = useAsyncData<User[]>((signal) => fetchAllUsers(signal), 'services-users');
  // `/api/system` supplies the directory policies for the current session connection.
  const systemState = useAsyncData<SystemData>(
    (signal) => api.get<SystemData>('/system', { signal }),
    'services-system',
  );

  const services = servicesState.data ?? [];
  const users = usersState.data ?? [];
  const loading = servicesState.loading;
  const error = servicesState.error;
  const system = systemState.data;

  const refresh = useCallback(() => setRev((value) => value + 1), []);

  const baseDn = (server?.baseDn || system?.server?.baseDn || '').trim();
  const servicesBaseDn =
    (server?.servicesBaseDn || system?.directory?.servicesBaseDn || '').trim() ||
    (baseDn ? `ou=services,${baseDn}` : 'ou=services,<Base DN>');
  const serviceObjectType =
    (system?.directory?.policies?.serviceType || '').trim() ||
    'organizationalRole + simpleSecurityObject';
  const connectionName = connectionDisplayName(server, '当前目录');

  const missingHighlight =
    Boolean(serviceParam) && !loading && Boolean(servicesState.data) && !services.some((item) => item.dn === serviceParam);

  // Scroll the highlighted card into view once the list is ready.
  useEffect(() => {
    if (!serviceParam || servicesState.loading) return;
    const node = cardRefs.current.get(serviceParam);
    if (!node) return;
    const timer = window.setTimeout(() => {
      node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [serviceParam, servicesState.loading, servicesState.data]);

  const closeCreate = () => {
    const createdDn = createdRef.current;
    createdRef.current = null;
    updateParams({ new: null, ...(createdDn ? { service: createdDn } : {}) });
  };

  const handleCreated = (service: Service) => {
    createdRef.current = service.dn;
    refresh();
    toast.success('服务账号已创建', `「${service.cn}」已创建并可用于 LDAP simple bind`);
  };

  const handleUpdated = (service: Service) => {
    setEditService(null);
    refresh();
    toast.success('服务账号已更新', `「${service.cn}」的描述与负责人已更新`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) return;
    const target = deleteTarget;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await api.delete<{ ok: boolean }>(`/services/${encodeURIComponent(target.dn)}`);
      setDeleteTarget(null);
      if (serviceParam === target.dn) updateParams({ service: null });
      refresh();
      toast.success('服务账号已删除', `「${target.cn}」的 Bind DN 与凭据已立即失效`);
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Directory / Services"
        title="服务账号"
        description="供应用与自动化任务绑定的非人类账号。"
        actions={
          <Button
            icon={<Plus className="h-4 w-4" strokeWidth={2.2} />}
            onClick={() => updateParams({ new: '1' })}
          >
            新建服务账号
          </Button>
        }
      />

      <InlineAlert
        tone="info"
        className="mt-6"
        action={
          <Link
            to="/settings"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] text-[11.5px] font-medium text-accent-ink transition-colors hover:text-accent-ink/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            查看系统设置
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
          </Link>
        }
      >
        <span className="font-medium text-ink">当前连接「{connectionName}」</span>的服务账号位于{' '}
        <code className="break-all rounded-[5px] bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-ink">
          {servicesBaseDn}
        </code>
        ，使用{' '}
        <code className="break-all rounded-[5px] bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-ink">
          {serviceObjectType}
        </code>{' '}
        结构，可通过{' '}
        <code className="break-all rounded-[5px] bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-ink">
          cn=&lt;名称&gt;,{servicesBaseDn}
        </code>{' '}
        进行 LDAP simple bind。建议遵循最小权限并定期轮换凭据。
      </InlineAlert>

      {missingHighlight ? (
        <InlineAlert
          tone="warning"
          className="mt-4"
          action={
            <button
              type="button"
              onClick={() => updateParams({ service: null })}
              className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
            >
              清除定位
            </button>
          }
        >
          未找到指定的服务账号（可能已被删除），当前展示全部服务账号。
        </InlineAlert>
      ) : null}

      {loading && !servicesState.data ? (
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2" role="status" aria-label="正在加载服务账号">
          {[0, 1, 2, 3].map((index) => (
            <ServiceCardSkeleton key={index} />
          ))}
        </div>
      ) : error && !servicesState.data ? (
        <div className="mt-5 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState title="加载服务账号失败" message={error.message} onRetry={servicesState.reload} />
        </div>
      ) : services.length === 0 ? (
        <div className="mt-5 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <EmptyState
            title="还没有服务账号"
            description="为应用、CI 或自动化任务创建独立的绑定账号，便于追溯用途与轮换凭据。"
            action={
              <Button
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.2} />}
                onClick={() => updateParams({ new: '1' })}
              >
                新建服务账号
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {error ? (
            <InlineAlert
              tone="error"
              className="mt-4"
              action={
                <button
                  type="button"
                  onClick={servicesState.reload}
                  className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
                >
                  重试
                </button>
              }
            >
              刷新服务账号失败：{error.message}
            </InlineAlert>
          ) : null}

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {services.map((service) => {
              const hasPassword = service.hasPassword !== false;
              const owner = service.owner ?? null;
              const highlighted = serviceParam === service.dn;
              return (
                <article
                  key={service.dn}
                  ref={(node) => {
                    if (node) cardRefs.current.set(service.dn, node);
                    else cardRefs.current.delete(service.dn);
                  }}
                  className={cx(
                    'group relative flex flex-col overflow-hidden rounded-[20px] border bg-surface p-5 shadow-[var(--shadow-sm)] transition-[border-color,box-shadow,background-color] duration-200 hover:border-line-strong hover:shadow-[var(--shadow-md)] sm:p-6',
                    highlighted
                      ? 'border-primary/45 bg-primary/[0.025] shadow-[0_0_0_3px_rgba(99,102,241,0.10)]'
                      : 'border-line',
                  )}
                >
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,transparent,var(--warning),var(--primary),transparent)] opacity-0 transition-opacity duration-300 group-hover:opacity-60"
                    aria-hidden="true"
                  />

                  <div className="flex items-start gap-3">
                    <IconTile icon={KeyRound} tone="amber" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <h3 className="truncate font-display text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink">
                          {service.cn}
                        </h3>
                        <Pill
                          tone={hasPassword ? 'emerald' : 'amber'}
                          dot={hasPassword ? 'bg-success' : 'bg-warning'}
                        >
                          {hasPassword ? '凭据已配置' : '未配置凭据'}
                        </Pill>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        LDAP simple bind · {service.createdAt ? `创建于 ${formatRelative(service.createdAt)}` : '可用于绑定'}
                      </p>
                    </div>
                    <div className="-mr-1 -mt-1 shrink-0">
                      <Menu
                        align="end"
                        width={184}
                        ariaLabel={`服务账号 ${service.cn} 的操作`}
                        trigger={
                          <button
                            type="button"
                            aria-label={`更多操作：${service.cn}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          >
                            <MoreHorizontal className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                          </button>
                        }
                      >
                        <MenuItem icon={Pencil} onSelect={() => setEditService(service)}>
                          编辑信息
                        </MenuItem>
                        <MenuItem
                          icon={RotateCcw}
                          onSelect={() => setResetTarget({ dn: service.dn, name: service.cn, kind: 'service' })}
                        >
                          重置凭据
                        </MenuItem>
                        <MenuSeparator />
                        <MenuItem icon={Trash2} danger onSelect={() => setDeleteTarget(service)}>
                          删除服务账号
                        </MenuItem>
                      </Menu>
                    </div>
                  </div>

                  <p className="mt-3.5 line-clamp-2 min-h-[40px] text-[12.5px] leading-relaxed text-ink-2/85">
                    {service.description || '暂无描述'}
                  </p>

                  {/* Bind DN */}
                  <div className="mt-4 rounded-[12px] border border-line bg-surface-2 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                        Bind DN
                      </span>
                      <CopyButton value={service.dn} label="复制 Bind DN" />
                    </div>
                    <code className="mt-1 block select-all break-all font-mono text-[11.5px] leading-relaxed text-ink-2">
                      {service.dn}
                    </code>
                  </div>

                  {/* Owner */}
                  <div className="mt-4 flex items-center gap-2.5">
                    <span className="w-[42px] shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                      负责人
                    </span>
                    {owner ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <Avatar name={owner.cn} seed={owner.uid || owner.dn} size="sm" />
                        <span className="truncate text-[12px] font-medium text-ink">{owner.cn}</span>
                        <span className="hidden truncate text-[11.5px] text-muted sm:inline">
                          {owner.department || owner.title || ''}
                        </span>
                      </span>
                    ) : service.ownerDn ? (
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink/[0.05]">
                          <UserRound className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                        </span>
                        已指定负责人（信息暂不可用）
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink/[0.05]">
                          <UserRound className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                        </span>
                        未指定负责人
                      </span>
                    )}
                  </div>

                  <div className="mt-auto pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/80 pt-3.5">
                      <span
                        className="text-[10.5px] text-muted"
                        title={formatFullDateTime(service.updatedAt ?? service.createdAt)}
                      >
                        更新于 {formatRelative(service.updatedAt ?? service.createdAt)}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={1.9} />}
                        onClick={() => setResetTarget({ dn: service.dn, name: service.cn, kind: 'service' })}
                      >
                        重置凭据
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Overlays */}
      <ServiceFormModal
        open={createOpen}
        mode="create"
        service={null}
        users={users}
        usersLoading={usersState.loading}
        usersError={usersState.error?.message ?? null}
        onRetryUsers={usersState.reload}
        onClose={closeCreate}
        onCreated={handleCreated}
        onUpdated={handleUpdated}
      />

      <ServiceFormModal
        open={Boolean(editService)}
        mode="edit"
        service={editService}
        users={users}
        usersLoading={usersState.loading}
        usersError={usersState.error?.message ?? null}
        onRetryUsers={usersState.reload}
        onClose={() => setEditService(null)}
        onCreated={handleCreated}
        onUpdated={handleUpdated}
      />

      <ResetPasswordDialog
        open={Boolean(resetTarget)}
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onDone={refresh}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={`删除服务账号 ${deleteTarget?.cn ?? ''}？`}
        description="删除后，使用该 Bind DN 与凭据的应用与自动化任务将立即无法绑定 LDAP，且无法恢复。此操作不可撤销。"
        confirmLabel="删除服务账号"
        loading={deleteLoading}
        error={deleteError}
      >
        {deleteTarget ? (
          <div className="space-y-2.5">
            <div className="rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Bind DN</div>
              <code className="mt-1 block break-all font-mono text-[11.5px] leading-relaxed text-ink-2">
                {deleteTarget.dn}
              </code>
            </div>
            <p className="text-[11.5px] leading-relaxed text-muted">
              建议先确认没有应用仍在使用该凭据；若只是需要轮换，请使用「重置凭据」而非删除。
            </p>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
