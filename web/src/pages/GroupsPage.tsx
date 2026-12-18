import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UsersRound,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { fetchAllUsers } from '../lib/data';
import { cx, formatDate } from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import type { Group, User } from '../lib/types';
import { GROUP_CATEGORIES, groupCategoryMeta } from '../lib/visuals';
import { Button } from '../components/Button';
import { GroupDrawer } from '../components/groups/GroupDrawer';
import { GroupFormModal } from '../components/groups/GroupFormModal';
import { SearchInput } from '../components/Inputs';
import { Menu, MenuItem, MenuSeparator } from '../components/Menu';
import {
  Avatar,
  EmptyState,
  ErrorState,
  IconTile,
  InlineAlert,
  Pill,
  Segmented,
  Skeleton,
} from '../components/Misc';
import { ConfirmDialog } from '../components/Modal';
import { PageHeader } from '../components/PageHeader';

const BASE_CATEGORIES = [...GROUP_CATEGORIES] as string[];

function normalizeCategory(category?: string | null): string {
  return (category ?? '').trim() || '未分类';
}

function GroupCardSkeleton() {
  return (
    <div className="rounded-[20px] border border-line bg-surface p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 rounded-[12px]" />
          <Skeleton className="h-5 w-14 rounded-full" />
        </div>
        <Skeleton className="h-8 w-8 rounded-[9px]" />
      </div>
      <Skeleton className="mt-4 h-5 w-32" />
      <div className="mt-3 space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
      <div className="mt-5 flex items-center gap-2">
        <div className="flex -space-x-1.5">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-7 w-7 rounded-full ring-2 ring-surface" />
          ))}
        </div>
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-line/80 pt-3.5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  );
}

export function GroupsPage() {
  useDocumentTitle('用户组');
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const qParam = searchParams.get('q') ?? '';
  const categoryParam = searchParams.get('category') ?? 'all';
  const groupParam = searchParams.get('group');
  const createOpen = searchParams.get('new') === '1';

  const [searchInput, setSearchInput] = useState(qParam);
  const [rev, setRev] = useState(0);
  const [highlightDn, setHighlightDn] = useState<string | null>(null);
  const [editGroup, setEditGroup] = useState<Group | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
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

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    if (searchInput === qParam) return;
    const timer = window.setTimeout(() => {
      setHighlightDn(null);
      updateParams({ q: searchInput.trim() || null });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, qParam, updateParams]);

  const groupsState = useAsyncData<Group[]>(
    (signal) => api.get<{ items: Group[]; total: number }>('/groups', { signal }).then((response) => response.items ?? []),
    `groups:${rev}`,
  );
  const usersState = useAsyncData<User[]>((signal) => fetchAllUsers(signal), 'groups-users');

  const allGroups = groupsState.data ?? [];
  const users = usersState.data ?? [];
  const loading = groupsState.loading;
  const error = groupsState.error;

  const refresh = useCallback(() => setRev((value) => value + 1), []);

  const categoryValues = useMemo(() => {
    const extras = Array.from(
      new Set(
        allGroups
          .map((group) => normalizeCategory(group.category))
          .filter((category) => !BASE_CATEGORIES.includes(category)),
      ),
    );
    return [...BASE_CATEGORIES, ...extras];
  }, [allGroups]);

  const activeCategory =
    categoryParam === 'all' || categoryValues.includes(categoryParam) ? categoryParam : 'all';

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const category of categoryValues) counts[category] = 0;
    for (const group of allGroups) {
      const key = normalizeCategory(group.category);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [allGroups, categoryValues]);

  const segmentOptions = useMemo(
    () => [
      { value: 'all', label: '全部', count: allGroups.length },
      ...categoryValues.map((category) => ({
        value: category,
        label: category,
        count: categoryCounts[category] ?? 0,
      })),
    ],
    [allGroups.length, categoryValues, categoryCounts],
  );

  const q = qParam.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    return allGroups.filter((group) => {
      if (activeCategory !== 'all' && normalizeCategory(group.category) !== activeCategory) return false;
      if (!q) return true;
      return `${group.cn ?? ''} ${group.description ?? ''}`.toLowerCase().includes(q);
    });
  }, [allGroups, activeCategory, q]);

  const hasFilters = Boolean(qParam || (categoryParam && categoryParam !== 'all'));

  // Scroll the newly-created / highlighted card into view and fade the highlight.
  useEffect(() => {
    if (!highlightDn || groupsState.loading) return;
    const node = cardRefs.current.get(highlightDn);
    if (node) {
      window.setTimeout(() => node.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    }
    const timer = window.setTimeout(() => setHighlightDn(null), 4200);
    return () => window.clearTimeout(timer);
  }, [highlightDn, groupsState.loading, groupsState.data]);

  const resetFilters = () => {
    setSearchInput('');
    setHighlightDn(null);
    updateParams({ q: null, category: null });
  };

  const closeCreate = () => updateParams({ new: null });

  const handleSaved = (saved: Group, mode: 'create' | 'edit') => {
    if (mode === 'create') {
      setSearchInput('');
      setHighlightDn(saved.dn);
      updateParams({ new: null, q: null, category: null });
      refresh();
      const count = saved.memberCount ?? saved.members?.length ?? 0;
      toast.success('用户组已创建', `「${saved.cn}」已创建，初始成员 ${count} 位`);
    } else {
      setEditGroup(null);
      refresh();
      toast.success('用户组信息已更新', `「${saved.cn}」的类别与描述已更新`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) return;
    const target = deleteTarget;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await api.delete<{ ok: boolean }>(`/groups/${encodeURIComponent(target.dn)}`);
      setDeleteTarget(null);
      if (groupParam === target.dn) updateParams({ group: null });
      refresh();
      toast.success('用户组已删除', `「${target.cn}」已移除，成员账户不受影响`);
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteLoading(false);
    }
  };

  const openGroup = (dn: string) => updateParams({ group: dn });

  return (
    <div>
      <PageHeader
        eyebrow="Directory / Groups"
        title="用户组"
        description="用组来组织团队与访问权限。"
        actions={
          <Button
            icon={<Plus className="h-4 w-4" strokeWidth={2.2} />}
            onClick={() => updateParams({ new: '1' })}
          >
            新建用户组
          </Button>
        }
      />

      {loading && !groupsState.data ? (
        <div className="mt-6 space-y-5" role="status" aria-label="正在加载用户组">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Skeleton className="h-10 w-full max-w-[430px] rounded-[12px]" />
            <Skeleton className="h-10 w-full max-w-[260px] rounded-[12px]" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <GroupCardSkeleton key={index} />
            ))}
          </div>
        </div>
      ) : error && !groupsState.data ? (
        <div className="mt-7 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState title="加载用户组失败" message={error.message} onRetry={groupsState.reload} />
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="mt-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Segmented
              options={segmentOptions}
              value={activeCategory}
              onChange={(value) => {
                setHighlightDn(null);
                updateParams({ category: value === 'all' ? null : value });
              }}
              ariaLabel="按类别筛选用户组"
            />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <SearchInput
                value={searchInput}
                onChange={setSearchInput}
                placeholder="搜索组名或描述…"
                ariaLabel="搜索用户组"
                className="w-full sm:w-[260px]"
              />
              {hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-[11px] px-3 text-[12px] font-medium text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  重置
                </button>
              ) : null}
            </div>
          </div>

          {error && groupsState.data ? (
            <InlineAlert
              tone="error"
              className="mt-4"
              action={
                <button
                  type="button"
                  onClick={groupsState.reload}
                  className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
                >
                  重试
                </button>
              }
            >
              刷新用户组失败：{error.message}
            </InlineAlert>
          ) : null}

          {usersState.error ? (
            <InlineAlert
              tone="warning"
              className="mt-4"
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
              成员候选列表加载失败：添加成员或新建用户组时可能无法选择成员。
            </InlineAlert>
          ) : null}

          {/* Card grid */}
          {filteredGroups.length === 0 ? (
            <div className="mt-5 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
              {allGroups.length === 0 ? (
                <EmptyState
                  title="还没有用户组"
                  description="用用户组来组织团队与访问权限；可先创建空组，再在用户组抽屉中分配成员。"
                  action={
                    <Button
                      size="sm"
                      icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.2} />}
                      onClick={() => updateParams({ new: '1' })}
                    >
                      新建用户组
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title="没有找到匹配的用户组"
                  description="尝试更换关键词或类别；也可以重置筛选查看全部用户组。"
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
              )}
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredGroups.map((group) => {
                const meta = groupCategoryMeta(group.category);
                const categoryLabel = normalizeCategory(group.category);
                const members = group.members ?? [];
                const memberCount = group.memberCount ?? members.length;
                const extra = Math.max(0, memberCount - Math.min(5, members.length));
                const highlighted = highlightDn === group.dn;
                const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openGroup(group.dn);
                  }
                };
                return (
                  <article
                    key={group.dn}
                    ref={(node) => {
                      if (node) cardRefs.current.set(group.dn, node);
                      else cardRefs.current.delete(group.dn);
                    }}
                    role="button"
                    tabIndex={0}
                    onClick={() => openGroup(group.dn)}
                    onKeyDown={onKeyDown}
                    aria-label={`查看用户组 ${group.cn} 并管理成员`}
                    className={cx(
                      'group relative flex cursor-pointer flex-col overflow-hidden rounded-[20px] border bg-surface p-5 shadow-[var(--shadow-sm)] transition-[transform,border-color,box-shadow,background-color] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      highlighted
                        ? 'border-primary/45 bg-primary/[0.025] shadow-[0_0_0_3px_rgba(99,102,241,0.10)]'
                        : 'border-line',
                    )}
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[linear-gradient(90deg,transparent,var(--primary),var(--accent),transparent)] opacity-0 transition-opacity duration-300 group-hover:opacity-70"
                      aria-hidden="true"
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <IconTile icon={meta.icon} tone={meta.tone} size="md" />
                        <Pill tone={meta.tone}>{categoryLabel}</Pill>
                      </div>
                      <div className="-mr-1 -mt-1" onClick={(event) => event.stopPropagation()}>
                        <Menu
                          align="end"
                          width={172}
                          ariaLabel={`用户组 ${group.cn} 的操作`}
                          trigger={
                            <button
                              type="button"
                              aria-label={`更多操作：${group.cn}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                            >
                              <MoreHorizontal className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                            </button>
                          }
                        >
                          <MenuItem icon={Pencil} onSelect={() => setEditGroup(group)}>
                            编辑信息
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem icon={Trash2} danger onSelect={() => setDeleteTarget(group)}>
                            删除用户组
                          </MenuItem>
                        </Menu>
                      </div>
                    </div>

                    <h3 className="mt-4 font-display text-[19px] font-bold leading-snug tracking-[-0.02em] text-ink">
                      {group.cn}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 min-h-[40px] text-[12.5px] leading-relaxed text-ink-2/80">
                      {group.description || '暂无描述'}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-2">
                      <div className="flex items-center -space-x-1.5">
                        {members.slice(0, 5).map((member) => (
                          <span key={member.dn} className="inline-flex rounded-full ring-2 ring-surface">
                            <Avatar name={member.cn} seed={member.uid || member.dn} size="sm" />
                          </span>
                        ))}
                        {extra > 0 ? (
                          <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink/[0.07] text-[10px] font-semibold text-ink-2 ring-2 ring-surface">
                            +{extra}
                          </span>
                        ) : null}
                        {members.length === 0 ? (
                          <span className="text-[11px] text-muted">暂无成员</span>
                        ) : null}
                      </div>
                      <span className="text-[11.5px] text-muted">
                        <span className="num font-semibold text-ink-2">{memberCount}</span> 位成员
                      </span>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-line/80 pt-3.5">
                      <span className="text-[10.5px] text-muted" title={formatDate(group.createdAt)}>
                        {group.createdAt ? `创建于 ${formatDate(group.createdAt)}` : '—'}
                      </span>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openGroup(group.dn);
                        }}
                        className="inline-flex items-center gap-1 rounded-[8px] text-[12px] font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                        aria-label={`管理用户组 ${group.cn} 的成员`}
                      >
                        管理成员
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Overlays */}
      {groupParam ? (
        <GroupDrawer
          dn={groupParam}
          rev={rev}
          users={users}
          usersLoading={usersState.loading}
          usersError={usersState.error?.message ?? null}
          onRetryUsers={usersState.reload}
          onClose={() => updateParams({ group: null })}
          onEdit={(group) => setEditGroup(group)}
          onDelete={(group) => setDeleteTarget(group)}
          onChanged={refresh}
        />
      ) : null}

      <GroupFormModal
        open={createOpen}
        mode="create"
        group={null}
        users={users}
        usersLoading={usersState.loading}
        usersError={usersState.error?.message ?? null}
        onRetryUsers={usersState.reload}
        onClose={closeCreate}
        onSaved={handleSaved}
      />

      <GroupFormModal
        open={Boolean(editGroup)}
        mode="edit"
        group={editGroup}
        users={users}
        usersLoading={usersState.loading}
        usersError={usersState.error?.message ?? null}
        onRetryUsers={usersState.reload}
        onClose={() => setEditGroup(null)}
        onSaved={handleSaved}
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
        title={`删除用户组 ${deleteTarget?.cn ?? ''}？`}
        description="仅删除用户组本身，不会删除任何成员账户；成员将失去该组带来的访问权限，此操作不可撤销。"
        confirmLabel="删除用户组"
        loading={deleteLoading}
        error={deleteError}
      >
        {deleteTarget ? (
          <div className="flex items-start gap-2.5 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3 text-[12px] leading-relaxed text-ink-2">
            <UsersRound className="mt-[2px] h-4 w-4 shrink-0 text-success-ink" strokeWidth={1.9} aria-hidden="true" />
            <span>
              当前包含{' '}
              <span className="num font-semibold text-ink">
                {deleteTarget.memberCount ?? deleteTarget.members?.length ?? 0}
              </span>{' '}
              位成员；删除后成员账户仍保留在目录中，但其组权限会立即失效。
            </span>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
