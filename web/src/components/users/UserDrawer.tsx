import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  FileText,
  Fingerprint,
  Hash,
  History,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cx, formatDateTime, formatFullDateTime, formatRelative } from '../../lib/format';
import { useAsyncData } from '../../lib/hooks';
import type { User } from '../../lib/types';
import { groupCategoryMeta, userStatusMeta } from '../../lib/visuals';
import { Button } from '../Button';
import { Drawer } from '../Modal';
import {
  Avatar,
  CopyButton,
  ErrorState,
  InlineAlert,
  Pill,
  Skeleton,
} from '../Misc';

interface UserDrawerProps {
  dn: string;
  /** Bump to re-fetch after edits / password resets. */
  rev: number;
  /** Latest user returned by PATCH — applied immediately, before the re-fetch resolves. */
  overrideUser?: User | null;
  onClose: () => void;
  onEdit: (user: User) => void;
  onReset: (user: User) => void;
  onDelete: (user: User) => void;
  /** Called after an in-drawer change (delegated LDAP admin toggle). */
  onUserUpdated?: (user: User) => void;
}

function InfoItem({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Mail;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">
        <Icon className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-1.5 break-words text-[12.5px] leading-relaxed text-ink">{children}</dd>
    </div>
  );
}

function DrawerSkeleton() {
  return (
    <div className="flex h-full flex-col" aria-label="正在加载用户详情" role="status">
      <div className="border-b border-line px-5 pb-5 pt-6 sm:px-6">
        <div className="flex items-start gap-4">
          <Skeleton className="h-16 w-16 rounded-full" />
          <div className="flex-1 space-y-2.5 pt-1">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-3.5 w-48" />
            <Skeleton className="h-3.5 w-36" />
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <Skeleton className="h-9 flex-1 rounded-[10px]" />
          <Skeleton className="h-9 flex-1 rounded-[10px]" />
          <Skeleton className="h-9 w-20 rounded-[10px]" />
        </div>
      </div>
      <div className="space-y-5 px-5 py-5 sm:px-6">
        <div className="grid grid-cols-2 gap-x-5 gap-y-4">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="space-y-2">
              <Skeleton className="h-2.5 w-14" />
              <Skeleton className="h-3.5 w-28" />
            </div>
          ))}
        </div>
        <Skeleton className="h-[62px] rounded-[12px]" />
        <div className="space-y-2.5">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-8 w-36 rounded-full" />
        </div>
        <Skeleton className="h-[64px] rounded-[12px]" />
      </div>
    </div>
  );
}

export function UserDrawer({
  dn,
  rev,
  overrideUser,
  onClose,
  onEdit,
  onReset,
  onDelete,
  onUserUpdated,
}: UserDrawerProps) {
  const { user: authUser, server } = useAuth();
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const {
    data: fetched,
    loading,
    error,
    reload,
  } = useAsyncData<User>(
    (signal) =>
      api
        .get<{ user: User }>(`/users/${encodeURIComponent(dn)}`, { signal })
        .then((response) => response.user),
    `user:${dn}:${rev}`,
  );

  // Local copy keeps the drawer responsive: the PATCH response is applied immediately,
  // then replaced by fresh server data for the same DN. Data for a previous DN is never shown.
  const [localUser, setLocalUser] = useState<User | null>(null);
  useEffect(() => {
    if (fetched && fetched.dn === dn) setLocalUser(fetched);
  }, [fetched, dn]);
  useEffect(() => {
    setLocalUser((prev) => (prev && prev.dn === dn ? prev : null));
  }, [dn]);
  useEffect(() => {
    if (overrideUser && overrideUser.dn === dn) setLocalUser(overrideUser);
  }, [overrideUser, dn]);
  const user = localUser;

  const toggleLdapAdmin = async (enabled: boolean) => {
    if (!user || adminBusy) return;
    setAdminBusy(true);
    setAdminError(null);
    try {
      const result = await api.post<{ user: User; enabled: boolean }>(
        `/users/${encodeURIComponent(user.dn)}/ldap-admin`,
        { enabled },
      );
      setLocalUser(result.user);
      onUserUpdated?.(result.user);
    } catch (error) {
      setAdminError(errorMessage(error));
    } finally {
      setAdminBusy(false);
    }
  };

  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      aria-label="关闭用户详情"
      className="absolute right-4 top-4 z-20 inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-line/70 bg-surface/80 text-muted backdrop-blur transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
    </button>
  );

  if (!user && loading) {
    return (
      <Drawer open onClose={onClose} ariaLabel="用户详情" widthClass="max-w-[500px]">
        {closeButton}
        <DrawerSkeleton />
      </Drawer>
    );
  }

  if (!user && error) {
    const notFound = error.status === 404;
    return (
      <Drawer open onClose={onClose} ariaLabel="用户详情" widthClass="max-w-[500px]">
        {closeButton}
        <div className="flex h-full flex-col items-center justify-center px-6">
          <ErrorState
            title={notFound ? '用户不存在' : '加载用户信息失败'}
            message={notFound ? '该用户可能已被删除，或链接已失效。' : error.message}
            onRetry={notFound ? undefined : reload}
          />
          <Button variant="secondary" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      </Drawer>
    );
  }

  if (!user) return null;

  const status = userStatusMeta(user);
  const groups = user.groups ?? [];
  const deptIsUngrouped = !user.department || user.department === '未分组';

  return (
    <Drawer open onClose={onClose} ariaLabel={`用户详情：${user.cn}`} widthClass="max-w-[500px]">
      {closeButton}
      <div className="flex h-full min-h-0 flex-col">
        {/* Header */}
        <div className="relative shrink-0 overflow-hidden border-b border-line px-5 pb-5 pt-6 sm:px-6">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(90% 130% at 100% 0%, var(--primary-soft), transparent 68%)',
            }}
            aria-hidden="true"
          />
          <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />

          <div className="relative flex items-start gap-4 pr-9">
            <Avatar name={user.cn} seed={user.uid || user.dn} size="xl" />
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[22px] font-bold leading-tight tracking-[-0.025em] text-ink">
                  {user.cn}
                </h2>
                <Pill tone={status.tone} dot={status.dot}>
                  {status.label}
                </Pill>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-muted">
                <span className="font-mono text-[11.5px] text-ink-2/85">@{user.uid}</span>
                {user.title ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3 w-px bg-line-strong" aria-hidden="true" />
                    {user.title}
                  </span>
                ) : null}
                {!deptIsUngrouped ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3 w-px bg-line-strong" aria-hidden="true" />
                    {user.department}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="relative mt-5 flex items-center gap-2">
            <Button
              size="sm"
              icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
              onClick={() => onEdit(user)}
              className="flex-1 sm:flex-none"
            >
              编辑资料
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<KeyRound className="h-3.5 w-3.5" strokeWidth={1.9} />}
              onClick={() => onReset(user)}
              className="flex-1 sm:flex-none"
            >
              重置密码
            </Button>
            <Button
              size="sm"
              variant="danger-soft"
              icon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />}
              onClick={() => onDelete(user)}
              aria-label={`删除用户 ${user.cn}`}
              className="ml-auto"
            >
              删除
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {error ? (
            <InlineAlert
              tone="error"
              className="mb-4"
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
              刷新用户信息失败：{error.message}
            </InlineAlert>
          ) : null}

          <dl className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            <InfoItem icon={Building2} label="部门">
              {deptIsUngrouped || !user.departmentDn ? (
                <span className="text-muted">未分组</span>
              ) : (
                <Link
                  to={`/users?departmentDn=${encodeURIComponent(user.departmentDn)}`}
                  className="inline-flex items-center gap-1 font-medium text-ink transition-colors hover:text-primary"
                >
                  {user.department}
                  <ArrowUpRight className="h-3.5 w-3.5 text-muted" strokeWidth={1.9} aria-hidden="true" />
                </Link>
              )}
            </InfoItem>
            <InfoItem icon={Mail} label="邮箱">
              {user.mail ? (
                <a
                  href={`mailto:${user.mail}`}
                  className="break-all font-medium text-primary transition-colors hover:text-primary/80 hover:underline"
                >
                  {user.mail}
                </a>
              ) : (
                <span className="text-muted">未填写</span>
              )}
            </InfoItem>
            <InfoItem icon={Phone} label="电话">
              {user.telephoneNumber ? (
                <span className="tabular-nums">{user.telephoneNumber}</span>
              ) : (
                <span className="text-muted">未填写</span>
              )}
            </InfoItem>
            <InfoItem icon={Hash} label="工号">
              {user.employeeNumber ? (
                <span className="font-mono text-[12px]">{user.employeeNumber}</span>
              ) : (
                <span className="text-muted">未填写</span>
              )}
            </InfoItem>
            <InfoItem icon={CalendarDays} label="创建时间">
              <span title={formatFullDateTime(user.createdAt)}>
                {user.createdAt ? formatDateTime(user.createdAt) : '—'}
              </span>
            </InfoItem>
            <InfoItem icon={History} label="最近更新">
              <span title={formatFullDateTime(user.updatedAt)}>
                {user.updatedAt ? `${formatDateTime(user.updatedAt)}（${formatRelative(user.updatedAt)}）` : '—'}
              </span>
            </InfoItem>
          </dl>

          <div className="mt-4 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">
              <Fingerprint className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              完整 DN
            </div>
            <div className="mt-1.5 flex items-start gap-2">
              <code className="min-w-0 flex-1 break-all font-mono text-[11px] leading-relaxed text-ink-2">
                {user.dn}
              </code>
              <CopyButton value={user.dn} label="复制 DN" className="shrink-0" />
            </div>
          </div>

          {/* Groups */}
          <section className="mt-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
                <UsersRound className="h-4 w-4 text-success-ink" strokeWidth={1.9} aria-hidden="true" />
                所属用户组
                <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
                  {groups.length}
                </span>
              </h3>
            </div>
            {groups.length === 0 ? (
              <div className="mt-3 rounded-[12px] border border-dashed border-line-strong/80 px-3.5 py-3 text-[12px] text-muted">
                尚未加入任何用户组
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {groups.map((group) => {
                  const meta = groupCategoryMeta(group.category);
                  const Icon = meta.icon;
                  return (
                    <Link
                      key={group.dn}
                      to={`/groups?group=${encodeURIComponent(group.dn)}`}
                      className="group inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1.5 text-[11.5px] font-medium text-ink-2 transition-colors hover:border-primary/35 hover:bg-primary/[0.06] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      title={`查看用户组「${group.cn}」`}
                    >
                      <Icon
                        className={cx(
                          'h-3.5 w-3.5',
                          meta.tone === 'iris'
                            ? 'text-primary'
                            : meta.tone === 'amber'
                              ? 'text-warning-ink'
                              : meta.tone === 'sky'
                                ? 'text-accent-ink'
                                : 'text-muted',
                        )}
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                      {group.cn}
                      <ArrowUpRight className="h-3 w-3 opacity-40 transition-opacity group-hover:opacity-80" strokeWidth={2} aria-hidden="true" />
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* Delegated LDAP administration */}
          <section className="mt-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
                <ShieldCheck className="h-4 w-4 text-primary" strokeWidth={1.9} aria-hidden="true" />
                LDAP 管理员权限
              </h3>
              <Pill tone={user.ldapAdmin ? 'iris' : 'slate'}>{user.ldapAdmin ? '已授权' : '普通用户'}</Pill>
            </div>
            <div className="mt-3 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3 text-[11.5px] leading-relaxed text-ink-2">
              {user.ldapAdmin
                ? '该用户可登录 Lumen 管理台，并按目录 ACL 管理用户、用户组、部门与服务账号。'
                : '该用户仅能通过「用户自助服务」修改本人密码，不能进入 Lumen 管理台。'}
              {server?.ldapAdminGroup ? (
                <span className="mt-1 block text-[11px] text-muted">
                  授权方式：将用户加入目录用户组{' '}
                  <span className="font-mono text-[10.5px] text-ink-2">{server.ldapAdminGroup}</span>
                  ；授权或移除在下次登录生效，并使现有登录会话失效。
                </span>
              ) : (
                <span className="mt-1 block text-[11px] text-warning-ink">
                  当前连接未启用委托管理员功能（未配置 LDAP_ADMIN_GROUP）。
                </span>
              )}
            </div>
            {adminError ? (
              <div className="mt-2">
                <InlineAlert tone="error">操作失败：{adminError}</InlineAlert>
              </div>
            ) : null}
            {server?.ldapAdminGroup ? (
              <div className="mt-3 flex items-center gap-2">
                <Button
                  size="sm"
                  variant={user.ldapAdmin ? 'danger-soft' : 'secondary'}
                  loading={adminBusy}
                  disabled={Boolean(user.ldapAdmin && authUser?.dn === user.dn)}
                  icon={<ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => void toggleLdapAdmin(!user.ldapAdmin)}
                >
                  {user.ldapAdmin ? '移除 LDAP 管理员' : '授予 LDAP 管理员'}
                </Button>
                {user.ldapAdmin && authUser?.dn === user.dn ? (
                  <span className="text-[11px] text-muted">不能移除当前登录账号自身的权限</span>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Password policy */}
          <section className="mt-6">
            <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-muted" strokeWidth={1.9} aria-hidden="true" />
              密码策略
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3 text-[11.5px]">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.07em] text-muted">当前状态</p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 font-medium text-ink">
                  {user.mustChangePassword ? (
                    <>
                      <Pill tone="amber">{user.passwordExpired ? '密码已过期' : '需首次改密'}</Pill>
                    </>
                  ) : (
                    <Pill tone="emerald">正常</Pill>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-[0.07em] text-muted">最近改密</p>
                <p className="mt-1 text-ink-2">
                  {user.passwordChangedAt ? formatDateTime(user.passwordChangedAt) : '未记录（策略启用前）'}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[10px] font-medium uppercase tracking-[0.07em] text-muted">密码有效期至</p>
                <p className="mt-1 text-ink-2">
                  {user.passwordExpiresAt ? formatDateTime(user.passwordExpiresAt) : '未设置（策略启用前创建的账号）'}
                </p>
              </div>
            </div>
            {user.mustChangePassword ? (
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                该用户下次登录 Lumen 或 Jenkins 前需要先到「用户自助服务」修改密码；管理员重置密码后会自动进入此状态。
              </p>
            ) : null}
          </section>

          {/* Notes */}
          <section className="mt-6">
            <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <FileText className="h-4 w-4 text-muted" strokeWidth={1.9} aria-hidden="true" />
              备注
            </h3>
            {user.description ? (
              <p className="mt-3 whitespace-pre-wrap break-words rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-2">
                {user.description}
              </p>
            ) : (
              <div className="mt-3 rounded-[12px] border border-dashed border-line-strong/80 px-3.5 py-3 text-[12px] text-muted">
                暂无备注
              </div>
            )}
          </section>
        </div>
      </div>
    </Drawer>
  );
}
