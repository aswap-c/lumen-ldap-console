import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  KeyRound,
  Users,
  UsersRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { fetchAllGroups, fetchAllServices } from '../../lib/data';
import { useAsyncData } from '../../lib/hooks';
import type { Group, Service, User, UsersPage } from '../../lib/types';
import { groupCategoryMeta } from '../../lib/visuals';
import { buttonClassName } from '../Button';
import {
  Avatar,
  EmptyState,
  ErrorState,
  IconTile,
  Pill,
  Skeleton,
} from '../Misc';

function PreviewSkeleton() {
  return (
    <div className="mt-3 overflow-hidden rounded-[14px] border border-line bg-surface">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex items-center gap-3 border-b border-line/70 px-3.5 py-3 last:border-0">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PreviewFooterLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <Link
        to={to}
        className="group inline-flex items-center gap-1 rounded-[8px] text-[12px] font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {children}
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Department members preview                                         */
/* ------------------------------------------------------------------ */

export function DepartmentPreview({ dn, name }: { dn: string; name: string }) {
  const { data, loading, error, reload } = useAsyncData<UsersPage>(
    (signal) =>
      api.get<UsersPage>(
        `/users?departmentDn=${encodeURIComponent(dn)}&pageSize=6&sort=name`,
        { signal },
      ),
    `org-dept:${dn}`,
  );

  const users: User[] = data?.items ?? [];
  const total = data?.total ?? 0;

  return (
    <section aria-label={`${name} 的部门成员`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Users className="h-4 w-4 text-primary" strokeWidth={1.9} aria-hidden="true" />
          部门成员
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
            {loading && !data ? '…' : total}
          </span>
        </h3>
        <span className="text-[11px] text-muted">最多预览 6 位成员</span>
      </div>

      {loading && !data ? (
        <PreviewSkeleton />
      ) : error && !data ? (
        <ErrorState compact title="加载部门成员失败" message={error.message} onRetry={reload} />
      ) : users.length === 0 ? (
        <EmptyState
          compact
          title="该部门暂无成员"
          description="添加成员并归属到这个部门，或调整现有用户的部门设置。"
          action={
            <Link
              to={`/users?new=1&departmentDn=${encodeURIComponent(dn)}`}
              className={buttonClassName('primary', 'sm')}
            >
              添加成员
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-3 overflow-hidden rounded-[14px] border border-line bg-surface">
            <div className="divide-y divide-line/70">
              {users.map((user) => (
                <Link
                  key={user.dn}
                  to={`/users?user=${encodeURIComponent(user.dn)}`}
                  className="group flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                >
                  <Avatar name={user.cn} seed={user.uid || user.dn} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                        {user.cn}
                      </span>
                      <span className="truncate font-mono text-[10px] text-muted">@{user.uid}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] text-muted">
                      {[user.title, user.mail].filter(Boolean).join(' · ') || '未填写职位与邮箱'}
                    </p>
                  </div>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-muted/40 transition-colors group-hover:text-primary"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </div>
          <PreviewFooterLink to={`/users?departmentDn=${encodeURIComponent(dn)}`}>
            查看全部 {total} 人
          </PreviewFooterLink>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Groups preview                                                     */
/* ------------------------------------------------------------------ */

export function GroupsPreview() {
  const { data, loading, error, reload } = useAsyncData<Group[]>(
    (signal) => fetchAllGroups(signal),
    'org-groups',
  );
  const groups = data ?? [];
  const shown = groups.slice(0, 6);

  return (
    <section aria-label="用户组预览">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <UsersRound className="h-4 w-4 text-success-ink" strokeWidth={1.9} aria-hidden="true" />
          用户组预览
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
            {loading && !data ? '…' : groups.length}
          </span>
        </h3>
        <span className="text-[11px] text-muted">最多预览 6 个用户组</span>
      </div>

      {loading && !data ? (
        <PreviewSkeleton />
      ) : error && !data ? (
        <ErrorState compact title="加载用户组失败" message={error.message} onRetry={reload} />
      ) : groups.length === 0 ? (
        <EmptyState
          compact
          title="还没有用户组"
          description="用用户组来组织团队与访问权限；可先创建空组，再分配成员。"
          action={
            <Link to="/groups?new=1" className={buttonClassName('primary', 'sm')}>
              新建用户组
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-3 overflow-hidden rounded-[14px] border border-line bg-surface">
            <div className="divide-y divide-line/70">
              {shown.map((group) => {
                const meta = groupCategoryMeta(group.category);
                const categoryLabel = (group.category ?? '').trim() || '未分类';
                return (
                  <Link
                    key={group.dn}
                    to={`/groups?group=${encodeURIComponent(group.dn)}`}
                    className="group flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                  >
                    <IconTile icon={meta.icon} tone={meta.tone} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                          {group.cn}
                        </span>
                        <Pill tone={meta.tone} className="!px-2 !py-[2px] !text-[10px]">
                          {categoryLabel}
                        </Pill>
                      </div>
                      <p className="mt-0.5 truncate text-[11.5px] text-muted">
                        {group.description || '暂无描述'}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11.5px] text-muted">
                      <span className="num font-semibold text-ink-2">
                        {group.memberCount ?? group.members?.length ?? 0}
                      </span>{' '}
                      人
                    </span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 shrink-0 text-muted/40 transition-colors group-hover:text-primary"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
          <PreviewFooterLink to="/groups">查看全部 {groups.length} 个用户组</PreviewFooterLink>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Services preview                                                   */
/* ------------------------------------------------------------------ */

export function ServicesPreview() {
  const { data, loading, error, reload } = useAsyncData<Service[]>(
    (signal) => fetchAllServices(signal),
    'org-services',
  );
  const services = data ?? [];
  const shown = services.slice(0, 6);

  return (
    <section aria-label="服务账号预览">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <KeyRound className="h-4 w-4 text-warning-ink" strokeWidth={1.9} aria-hidden="true" />
          服务账号预览
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
            {loading && !data ? '…' : services.length}
          </span>
        </h3>
        <span className="text-[11px] text-muted">最多预览 6 个服务账号</span>
      </div>

      {loading && !data ? (
        <PreviewSkeleton />
      ) : error && !data ? (
        <ErrorState compact title="加载服务账号失败" message={error.message} onRetry={reload} />
      ) : services.length === 0 ? (
        <EmptyState
          compact
          title="还没有服务账号"
          description="为应用与自动化任务创建独立的绑定账号，便于追溯用途与轮换凭据。"
          action={
            <Link to="/services?new=1" className={buttonClassName('primary', 'sm')}>
              新建服务账号
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-3 overflow-hidden rounded-[14px] border border-line bg-surface">
            <div className="divide-y divide-line/70">
              {shown.map((service) => (
                <Link
                  key={service.dn}
                  to={`/services?service=${encodeURIComponent(service.dn)}`}
                  className="group flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                >
                  <IconTile icon={KeyRound} tone="amber" size="sm" />
                  <div className="min-w-0 flex-1">
                    <span className="truncate text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                      {service.cn}
                    </span>
                    <p className="mt-0.5 truncate text-[11.5px] text-muted">
                      {service.description || '暂无描述'}
                    </p>
                  </div>
                  <span className="hidden shrink-0 font-mono text-[10px] text-muted sm:inline">
                    Bind DN
                  </span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 text-muted/40 transition-colors group-hover:text-primary"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </div>
          <PreviewFooterLink to="/services">查看全部 {services.length} 个服务账号</PreviewFooterLink>
        </>
      )}
    </section>
  );
}
