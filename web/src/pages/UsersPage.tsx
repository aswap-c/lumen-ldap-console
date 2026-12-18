import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  Eye,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import { api } from '../lib/api';
import { cx } from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import type { GroupsPage, OUData, User, UsersPage as UsersPageData } from '../lib/types';
import { userStatusMeta } from '../lib/visuals';
import { Button } from '../components/Button';
import { SearchInput, SelectInput } from '../components/Inputs';
import { Menu, MenuItem, MenuSeparator } from '../components/Menu';
import {
  Avatar,
  EmptyState,
  ErrorState,
  InlineAlert,
  Pagination,
  Pill,
  Skeleton,
} from '../components/Misc';
import { PageHeader } from '../components/PageHeader';
import { ResetPasswordDialog, type ResetTarget } from '../components/ResetPasswordDialog';
import { DeleteUserDialog } from '../components/users/DeleteUserDialog';
import { UserDrawer } from '../components/users/UserDrawer';
import { UserFormModal } from '../components/users/UserFormModal';

const PAGE_SIZE = 10;

function UserRowMenu({
  user,
  onView,
  onEdit,
  onReset,
  onDelete,
}: {
  user: User;
  onView: () => void;
  onEdit: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  return (
    <Menu
      align="end"
      width={190}
      ariaLabel={`用户 ${user.cn} 的操作`}
      trigger={
        <button
          type="button"
          aria-label={`更多操作：${user.cn}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <MoreHorizontal className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        </button>
      }
    >
      <MenuItem icon={Eye} onSelect={onView}>
        查看详情
      </MenuItem>
      <MenuItem icon={Pencil} onSelect={onEdit}>
        编辑资料
      </MenuItem>
      <MenuItem icon={KeyRound} onSelect={onReset}>
        重置密码
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={Trash2} danger onSelect={onDelete}>
        删除用户
      </MenuItem>
    </Menu>
  );
}

function GroupChips({ user, max = 2 }: { user: User; max?: number }) {
  const groups = user.groups ?? [];
  if (groups.length === 0) return <span className="text-[12px] text-muted">—</span>;
  const shown = groups.slice(0, max);
  const rest = groups.length - shown.length;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {shown.map((group) => (
        <span
          key={group.dn}
          title={group.cn}
          className="inline-flex max-w-[126px] items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-[3px] text-[10.5px] font-medium leading-none text-ink-2"
        >
          <UsersRound className="h-2.5 w-2.5 shrink-0 text-success-ink" strokeWidth={2} aria-hidden="true" />
          <span className="truncate">{group.cn}</span>
        </span>
      ))}
      {rest > 0 ? (
        <span
          title={groups.slice(max).map((group) => group.cn).join('、')}
          className="inline-flex items-center rounded-full bg-ink/[0.06] px-1.5 py-[3px] text-[10.5px] font-semibold leading-none text-ink-2"
        >
          +{rest}
        </span>
      ) : null}
    </span>
  );
}

function DeptChip({ user }: { user: User }) {
  const ungrouped = !user.department || user.department === '未分组';
  return (
    <span
      title={user.department || '未分组'}
      className={cx(
        'inline-flex max-w-[124px] items-center gap-1.5 rounded-full px-2 py-[3px] text-[11px] font-medium leading-none',
        ungrouped ? 'bg-ink/[0.045] text-muted' : 'bg-ink/[0.045] text-ink-2',
      )}
    >
      <Building2 className="h-3 w-3 shrink-0 opacity-70" strokeWidth={1.9} aria-hidden="true" />
      <span className="truncate">{ungrouped ? '未分组' : user.department}</span>
    </span>
  );
}

function TableSkeleton() {
  return (
    <>
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <tr key={index} className="border-b border-line/70 last:border-0">
          <td className="px-5 py-4">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-36" />
              </div>
            </div>
          </td>
          <td className="px-3 py-4">
            <Skeleton className="h-5 w-20 rounded-full" />
          </td>
          <td className="px-3 py-4">
            <Skeleton className="h-3.5 w-16" />
          </td>
          <td className="px-3 py-4">
            <Skeleton className="h-5 w-24 rounded-full" />
          </td>
          <td className="px-3 py-4">
            <Skeleton className="h-5 w-14 rounded-full" />
          </td>
          <td className="px-4 py-4">
            <Skeleton className="ml-auto h-8 w-8 rounded-[9px]" />
          </td>
        </tr>
      ))}
    </>
  );
}

function MobileCardsSkeleton() {
  return (
    <div className="space-y-2.5" role="status" aria-label="正在加载用户列表">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="rounded-[16px] border border-line bg-surface p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-9 w-9 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-16" />
                <Skeleton className="ml-auto h-5 w-14 rounded-full" />
              </div>
              <Skeleton className="h-3 w-40" />
              <div className="flex gap-1.5">
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function UsersPage() {
  useDocumentTitle('用户');
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const qParam = searchParams.get('q') ?? '';
  const deptParam = searchParams.get('departmentDn') ?? '';
  const groupParam = searchParams.get('groupDn') ?? '';
  const statusParam = searchParams.get('status') ?? 'all';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const userParam = searchParams.get('user');
  const createOpen = searchParams.get('new') === '1';

  const [searchInput, setSearchInput] = useState(qParam);
  const [rev, setRev] = useState(0);
  const [sortCreated, setSortCreated] = useState(false);
  const [highlightDn, setHighlightDn] = useState<string | null>(null);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [drawerOverride, setDrawerOverride] = useState<User | null>(null);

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

  // Sync the input when the URL changes (e.g. reset or back/forward).
  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  // Debounced search -> URL.
  useEffect(() => {
    if (searchInput === qParam) return;
    const timer = window.setTimeout(() => {
      setSortCreated(false);
      setHighlightDn(null);
      updateParams({ q: searchInput.trim() || null, page: null });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, qParam, updateParams]);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (qParam) p.set('q', qParam);
    if (deptParam) p.set('departmentDn', deptParam);
    if (groupParam) p.set('groupDn', groupParam);
    if (statusParam && statusParam !== 'all') p.set('status', statusParam);
    p.set('page', String(page));
    p.set('pageSize', String(PAGE_SIZE));
    if (sortCreated) p.set('sort', 'created');
    return p.toString();
  }, [qParam, deptParam, groupParam, statusParam, page, sortCreated]);

  const usersState = useAsyncData<UsersPageData>(
    (signal) => api.get<UsersPageData>(`/users?${query}`, { signal }),
    `users:${query}:${rev}`,
  );
  const ousState = useAsyncData<OUData>(
    (signal) => api.get<OUData>('/ous', { signal }),
    'users-ous',
  );
  const groupsState = useAsyncData<GroupsPage>(
    (signal) => api.get<GroupsPage>('/groups', { signal }),
    'users-groups',
  );

  const data = usersState.data;
  const loading = usersState.loading;
  const error = usersState.error;
  const users = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  const usersBaseDn = ousState.data?.usersBaseDn ?? '';
  const departments = useMemo(() => ousState.data?.departments ?? [], [ousState.data]);
  const groups = useMemo(() => groupsState.data?.items ?? [], [groupsState.data]);

  const refresh = useCallback(() => setRev((value) => value + 1), []);

  // Clear "sort by created" highlight after a few seconds.
  useEffect(() => {
    if (!highlightDn) return;
    const timer = window.setTimeout(() => setHighlightDn(null), 4200);
    return () => window.clearTimeout(timer);
  }, [highlightDn]);

  // Keep the page param valid when the last item on a page is removed.
  useEffect(() => {
    if (loading || !data) return;
    if (data.total === 0) {
      if (page > 1) updateParams({ page: null });
    } else if (page > Math.max(1, data.totalPages)) {
      updateParams({ page: data.totalPages <= 1 ? null : String(data.totalPages) });
    }
  }, [data, loading, page, updateParams]);

  const hasFilters = Boolean(qParam || deptParam || groupParam || (statusParam && statusParam !== 'all'));

  const handleFilterChange = (key: 'departmentDn' | 'groupDn' | 'status', value: string) => {
    setSortCreated(false);
    setHighlightDn(null);
    updateParams({ [key]: value === 'all' || value === '' ? null : value, page: null });
  };

  const resetFilters = () => {
    setSearchInput('');
    setSortCreated(false);
    setHighlightDn(null);
    updateParams({ q: null, departmentDn: null, groupDn: null, status: null, page: null });
  };

  const openCreate = () => {
    setHighlightDn(null);
    updateParams({ new: '1' });
  };

  const openUser = (dn: string) => {
    setDrawerOverride(null);
    updateParams({ user: dn });
  };

  const closeUserDrawer = () => {
    setDrawerOverride(null);
    updateParams({ user: null });
  };

  // Drop a stale override if the URL points somewhere else (e.g. deep link / browser back).
  useEffect(() => {
    if (drawerOverride && drawerOverride.dn !== userParam) setDrawerOverride(null);
  }, [userParam, drawerOverride]);

  const defaultDepartmentDn =
    deptParam &&
    (deptParam === usersBaseDn || departments.some((department) => department.dn === deptParam))
      ? deptParam
      : usersBaseDn;

  const handleSaved = (saved: User, mode: 'create' | 'edit') => {
    if (mode === 'create') {
      setEditUser(null);
      setSearchInput('');
      setSortCreated(true);
      setHighlightDn(saved.dn);
      updateParams({ new: null, page: null, q: null, departmentDn: null, groupDn: null, status: null });
      refresh();
      toast.success('用户已创建', `${saved.cn}（@${saved.uid}）已加入 ${saved.department || '未分组'}`);
    } else {
      // Moving a user changes its DN: keep the open drawer's deep link pointing at the new entry.
      const previousDn = editUser?.dn;
      if (previousDn && saved.dn && saved.dn !== previousDn && userParam === previousDn) {
        updateParams({ user: saved.dn });
      }
      setDrawerOverride(saved);
      setEditUser(null);
      refresh();
      toast.success('用户资料已更新', `${saved.cn} 的信息已同步到目录`);
    }
  };

  const handleDeleted = (user: User) => {
    setDeleteTarget(null);
    setDrawerOverride(null);
    if (userParam === user.dn) updateParams({ user: null });
    refresh();
    toast.success('用户已删除', `${user.cn}（@${user.uid}）已从目录中移除`);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage === page) return;
    setSortCreated(false);
    setHighlightDn(null);
    updateParams({ page: nextPage <= 1 ? null : String(nextPage) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deptOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [{ value: '', label: '全部部门' }];
    if (usersBaseDn) options.push({ value: usersBaseDn, label: '未分组' });
    for (const dept of departments) {
      if (dept.dn && dept.dn !== usersBaseDn) options.push({ value: dept.dn, label: dept.name });
    }
    if (deptParam && !options.some((option) => option.value === deptParam)) {
      options.push({ value: deptParam, label: '当前部门' });
    }
    return options;
  }, [departments, usersBaseDn, deptParam]);

  const groupOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [{ value: '', label: '全部用户组' }];
    for (const group of groups) options.push({ value: group.dn, label: group.cn });
    if (groupParam && !options.some((option) => option.value === groupParam)) {
      options.push({ value: groupParam, label: '当前用户组' });
    }
    return options;
  }, [groups, groupParam]);

  const emptyState = hasFilters ? (
    <EmptyState
      title="没有找到匹配的用户"
      description="尝试调整搜索关键词或筛选条件；也可以重置筛选查看全部成员。"
      action={
        <>
          <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />} onClick={resetFilters}>
            重置筛选
          </Button>
          <Button size="sm" icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.2} />} onClick={openCreate}>
            新建用户
          </Button>
        </>
      }
    />
  ) : (
    <EmptyState
      title="还没有用户"
      description="创建第一位成员，开始搭建你的目录；成员可以归属部门并加入用户组。"
      action={
        <Button size="sm" icon={<UserPlus className="h-3.5 w-3.5" strokeWidth={2} />} onClick={openCreate}>
          新建用户
        </Button>
      }
    />
  );

  const renderTableBody = () => {
    if (loading) return <TableSkeleton />;
    if (error) {
      return (
        <tr>
          <td colSpan={6}>
            <ErrorState title="加载用户列表失败" message={error.message} onRetry={usersState.reload} compact />
          </td>
        </tr>
      );
    }
    if (users.length === 0) {
      return (
        <tr>
          <td colSpan={6}>{emptyState}</td>
        </tr>
      );
    }
    return users.map((user) => {
      const status = userStatusMeta(user);
      const highlighted = highlightDn === user.dn;
      return (
        <tr
          key={user.dn}
          onClick={() => openUser(user.dn)}
          className={cx(
            'group cursor-pointer border-b border-line/70 transition-colors last:border-0',
            highlighted ? 'bg-primary/[0.05] hover:bg-primary/[0.07]' : 'hover:bg-ink/[0.025]',
          )}
        >
          <td className="px-5 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={user.cn} seed={user.uid || user.dn} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="max-w-[150px] truncate text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                    {user.cn}
                  </span>
                  <span className="truncate font-mono text-[10.5px] text-muted">@{user.uid}</span>
                </div>
                <p className="mt-0.5 max-w-[240px] truncate text-[11.5px] text-muted" title={user.mail || undefined}>
                  {user.mail || '未填写邮箱'}
                </p>
              </div>
            </div>
          </td>
          <td className="px-3 py-3.5">
            <DeptChip user={user} />
          </td>
          <td className="px-3 py-3.5">
            <span className="block max-w-[116px] truncate text-[12.5px] text-ink-2" title={user.title || undefined}>
              {user.title || '—'}
            </span>
          </td>
          <td className="px-3 py-3.5">
            <GroupChips user={user} />
          </td>
          <td className="px-3 py-3.5">
            <div className="flex flex-col items-start gap-1">
              <Pill tone={status.tone} dot={status.dot}>
                {status.label}
              </Pill>
              {user.ldapAdmin ? <Pill tone="iris">LDAP 管理员</Pill> : null}
              {user.mustChangePassword ? <Pill tone="amber">需改密</Pill> : null}
            </div>
          </td>
          <td className="px-3 py-3.5 text-right" onClick={(event) => event.stopPropagation()}>
            <UserRowMenu
              user={user}
              onView={() => openUser(user.dn)}
              onEdit={() => setEditUser(user)}
              onReset={() => setResetTarget({ dn: user.dn, name: user.cn, kind: 'user' })}
              onDelete={() => setDeleteTarget(user)}
            />
          </td>
        </tr>
      );
    });
  };

  const renderMobileList = () => {
    if (loading) return <MobileCardsSkeleton />;
    if (error) {
      return (
        <div className="rounded-[18px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState title="加载用户列表失败" message={error.message} onRetry={usersState.reload} compact />
        </div>
      );
    }
    if (users.length === 0) {
      return <div className="rounded-[18px] border border-line bg-surface shadow-[var(--shadow-sm)]">{emptyState}</div>;
    }
    return (
      <div className="space-y-2.5">
        {users.map((user) => {
          const status = userStatusMeta(user);
          const highlighted = highlightDn === user.dn;
          const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openUser(user.dn);
            }
          };
          return (
            <div
              key={user.dn}
              role="button"
              tabIndex={0}
              onClick={() => openUser(user.dn)}
              onKeyDown={onKeyDown}
              className={cx(
                'group cursor-pointer rounded-[16px] border bg-surface p-4 shadow-[var(--shadow-sm)] transition-[border-color,background-color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                highlighted ? 'border-primary/40 bg-primary/[0.035]' : 'border-line hover:border-line-strong',
              )}
            >
              <div className="flex items-start gap-3">
                <Avatar name={user.cn} seed={user.uid || user.dn} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate text-[13.5px] font-medium text-ink transition-colors group-hover:text-primary">
                      {user.cn}
                    </span>
                    <span className="font-mono text-[10.5px] text-muted">@{user.uid}</span>
                    {user.ldapAdmin ? <Pill tone="iris">LDAP 管理员</Pill> : null}
                    {user.mustChangePassword ? <Pill tone="amber">需改密</Pill> : null}
                    <Pill tone={status.tone} dot={status.dot} className="ml-auto">
                      {status.label}
                    </Pill>
                  </div>
                  <p className="mt-1 truncate text-[11.5px] text-muted">{user.mail || '未填写邮箱'}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <DeptChip user={user} />
                    {user.title ? (
                      <span className="max-w-[120px] truncate text-[11.5px] text-ink-2">{user.title}</span>
                    ) : null}
                    <GroupChips user={user} max={2} />
                  </div>
                </div>
                <div className="-mr-1 -mt-1 shrink-0" onClick={(event) => event.stopPropagation()}>
                  <UserRowMenu
                    user={user}
                    onView={() => openUser(user.dn)}
                    onEdit={() => setEditUser(user)}
                    onReset={() => setResetTarget({ dn: user.dn, name: user.cn, kind: 'user' })}
                    onDelete={() => setDeleteTarget(user)}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        eyebrow="Directory / Users"
        title="用户"
        description="管理目录成员、部门归属与访问组。"
        actions={
          <Button icon={<Plus className="h-4 w-4" strokeWidth={2.2} />} onClick={openCreate}>
            新建用户
          </Button>
        }
      />

      {/* Toolbar */}
      <div className="mt-6 space-y-2.5">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder="搜索姓名、用户名、邮箱或职位…"
            ariaLabel="搜索用户"
            className="w-full lg:max-w-[360px] [&_input]:h-[42px]"
          />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <SelectInput
              aria-label="按部门筛选"
              value={deptParam}
              onChange={(event) => handleFilterChange('departmentDn', event.target.value)}
              wrapperClassName="w-full sm:w-[148px]"
              className="h-[42px] text-[12.5px]"
            >
              {deptOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectInput>
            <SelectInput
              aria-label="按用户组筛选"
              value={groupParam}
              onChange={(event) => handleFilterChange('groupDn', event.target.value)}
              wrapperClassName="w-full sm:w-[150px]"
              className="h-[42px] text-[12.5px]"
            >
              {groupOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectInput>
            <SelectInput
              aria-label="按状态筛选"
              value={statusParam}
              onChange={(event) => handleFilterChange('status', event.target.value)}
              wrapperClassName="col-span-2 w-full sm:col-span-1 sm:w-[124px]"
              className="h-[42px] text-[12.5px]"
            >
              <option value="all">全部状态</option>
              <option value="active">正常</option>
              <option value="no-password">未设密码</option>
              <option value="locked">已锁定</option>
            </SelectInput>
            {hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="col-span-2 inline-flex h-[42px] items-center justify-center gap-1.5 rounded-[12px] px-3 text-[12px] font-medium text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:col-span-1"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                重置
              </button>
            ) : null}
          </div>
          <div className="hidden items-center gap-1.5 whitespace-nowrap text-[12px] text-muted lg:ml-auto lg:flex">
            共
            <span className="num font-semibold text-ink">{loading ? '…' : total}</span>
            位用户
          </div>
        </div>
        <div className="flex items-center text-[12px] text-muted lg:hidden">
          共
          <span className="num mx-1 font-semibold text-ink">{loading ? '…' : total}</span>
          位用户
          {hasFilters ? <span className="ml-2 text-muted/80">· 已应用筛选</span> : null}
        </div>
      </div>

      {ousState.error || groupsState.error ? (
        <InlineAlert
          tone="warning"
          className="mt-3"
          action={
            <button
              type="button"
              onClick={() => {
                if (ousState.error) ousState.reload();
                if (groupsState.error) groupsState.reload();
              }}
              className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
            >
              重试
            </button>
          }
        >
          部分筛选项（部门或用户组）加载失败，筛选结果可能不完整。
        </InlineAlert>
      ) : null}

      {error && data ? (
        <InlineAlert
          tone="error"
          className="mt-3"
          action={
            <button
              type="button"
              onClick={usersState.reload}
              className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
            >
              重试
            </button>
          }
        >
          刷新用户列表失败：{error.message}
        </InlineAlert>
      ) : null}

      {/* Desktop table */}
      <div className="mt-5 hidden overflow-hidden rounded-[20px] border border-line bg-surface shadow-[var(--shadow-sm)] xl:block">
        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-left" aria-busy={loading || undefined}>
            <thead>
              <tr className="border-b border-line bg-surface-2/80 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                <th scope="col" className="w-[30%] px-5 py-3.5 font-semibold">
                  成员
                </th>
                <th scope="col" className="w-[13%] px-3 py-3.5 font-semibold">
                  部门
                </th>
                <th scope="col" className="w-[14%] px-3 py-3.5 font-semibold">
                  职位
                </th>
                <th scope="col" className="w-[23%] px-3 py-3.5 font-semibold">
                  用户组
                </th>
                <th scope="col" className="w-[14%] px-3 py-3.5 font-semibold">
                  状态
                </th>
                <th scope="col" className="w-[6%] px-3 py-3.5 text-right font-semibold">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>{renderTableBody()}</tbody>
          </table>
        </div>
      </div>

      {/* Mobile / tablet cards */}
      <div className="mt-5 xl:hidden">{renderMobileList()}</div>

      {data && total > 0 && !error ? (
        <Pagination
          className="mt-5"
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={PAGE_SIZE}
          onPageChange={handlePageChange}
          unit="位"
        />
      ) : null}

      {/* Overlays */}
      {userParam ? (
        <UserDrawer
          dn={userParam}
          rev={rev}
          overrideUser={drawerOverride}
          onClose={closeUserDrawer}
          onEdit={(user) => setEditUser(user)}
          onReset={(user) => setResetTarget({ dn: user.dn, name: user.cn, kind: 'user' })}
          onDelete={(user) => setDeleteTarget(user)}
          onUserUpdated={(user) => {
            setDrawerOverride(user);
            refresh();
          }}
        />
      ) : null}

      <UserFormModal
        open={createOpen}
        mode="create"
        user={null}
        departments={departments}
        usersBaseDn={usersBaseDn}
        departmentsLoading={ousState.loading}
        defaultDepartmentDn={defaultDepartmentDn}
        onClose={() => updateParams({ new: null })}
        onSaved={handleSaved}
      />

      <UserFormModal
        open={Boolean(editUser)}
        mode="edit"
        user={editUser}
        departments={departments}
        usersBaseDn={usersBaseDn}
        departmentsLoading={ousState.loading}
        onClose={() => setEditUser(null)}
        onSaved={handleSaved}
      />

      <ResetPasswordDialog
        open={Boolean(resetTarget)}
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onDone={refresh}
      />

      <DeleteUserDialog
        open={Boolean(deleteTarget)}
        user={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={handleDeleted}
      />
    </div>
  );
}
