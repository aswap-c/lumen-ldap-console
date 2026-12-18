import { useEffect, useMemo, useState } from 'react';
import {
  Fingerprint,
  Pencil,
  Trash2,
  UserMinus,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useAsyncData } from '../../lib/hooks';
import { useToast } from '../../lib/toast';
import type { Group, GroupMember, User } from '../../lib/types';
import { groupCategoryMeta } from '../../lib/visuals';
import { Button } from '../Button';
import { SearchInput } from '../Inputs';
import {
  Avatar,
  CopyButton,
  ErrorState,
  IconTile,
  InlineAlert,
  Pill,
  Skeleton,
  Spinner,
} from '../Misc';
import { Drawer } from '../Modal';
import { AddMembersDialog } from './AddMembersDialog';

interface GroupDrawerProps {
  dn: string;
  /** Bump to re-fetch after edits / deletes elsewhere. */
  rev: number;
  users: User[];
  usersLoading: boolean;
  usersError: string | null;
  onRetryUsers: () => void;
  onClose: () => void;
  onEdit: (group: Group) => void;
  onDelete: (group: Group) => void;
  /** Membership changed — parent should refresh the card list. */
  onChanged: () => void;
}

function DrawerSkeleton() {
  return (
    <div className="flex h-full flex-col" role="status" aria-label="正在加载用户组">
      <div className="border-b border-line px-5 pb-5 pt-6 sm:px-6">
        <div className="flex items-start gap-3.5">
          <Skeleton className="h-12 w-12 rounded-[14px]" />
          <div className="flex-1 space-y-2.5 pt-1">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-52" />
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-9 w-24 rounded-[10px]" />
          <Skeleton className="h-9 w-28 rounded-[10px]" />
        </div>
      </div>
      <div className="space-y-3 px-5 py-5 sm:px-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-24 rounded-[10px]" />
        </div>
        <Skeleton className="h-10 w-full rounded-[12px]" />
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex items-center gap-3 py-1.5">
            <Skeleton className="h-9 w-9 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-8 w-8 rounded-[9px]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function GroupDrawer({
  dn,
  rev,
  users,
  usersLoading,
  usersError,
  onRetryUsers,
  onClose,
  onEdit,
  onDelete,
  onChanged,
}: GroupDrawerProps) {
  const toast = useToast();
  const { data, loading, error, reload } = useAsyncData<Group>(
    (signal) =>
      api
        .get<{ group: Group }>(`/groups/${encodeURIComponent(dn)}`, { signal })
        .then((response) => response.group),
    `group:${dn}:${rev}`,
  );

  const [group, setGroup] = useState<Group | null>(null);
  const [memberQuery, setMemberQuery] = useState('');
  const [removingDn, setRemovingDn] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  // Reset transient state when switching group.
  useEffect(() => {
    setGroup(null);
    setMemberQuery('');
    setRemovingDn(null);
    setActionError(null);
    setAddOpen(false);
  }, [dn]);

  // Sync local (optimistically updated) group with server data for the current dn.
  useEffect(() => {
    if (data && data.dn === dn) setGroup(data);
  }, [data, dn]);

  const members = useMemo(() => group?.members ?? [], [group?.members]);
  const memberCount = group?.memberCount ?? members.length;
  const meta = groupCategoryMeta(group?.category);
  const categoryLabel = (group?.category ?? '').trim() || '未分类';

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter((member) =>
      [member.cn, member.uid, member.mail, member.title, member.department]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [members, memberQuery]);

  const handleRemove = async (member: GroupMember) => {
    if (!group || removingDn) return;
    setActionError(null);
    const previous = group;
    const remaining = members.filter((item) => item.dn !== member.dn);
    setRemovingDn(member.dn);
    // Optimistic update; rolled back if the server rejects the change.
    setGroup({ ...group, members: remaining, memberCount: remaining.length });
    try {
      const response = await api.patch<{ group: Group }>(
        `/groups/${encodeURIComponent(group.dn)}`,
        { members: remaining.map((item) => item.dn) },
      );
      setGroup(response.group);
      onChanged();
      toast.success('已移除成员', `${member.cn} 已从「${group.cn}」中移除`);
    } catch (err) {
      setGroup(previous);
      const message = errorMessage(err);
      setActionError(message);
      toast.error('移除成员失败', message);
    } finally {
      setRemovingDn(null);
    }
  };

  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      aria-label="关闭用户组详情"
      className="absolute right-4 top-4 z-20 inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-line/70 bg-surface/80 text-muted backdrop-blur transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
    </button>
  );

  if (!group && loading) {
    return (
      <Drawer open onClose={onClose} ariaLabel="用户组详情" widthClass="max-w-[500px]">
        {closeButton}
        <DrawerSkeleton />
      </Drawer>
    );
  }

  if (!group && error) {
    const notFound = error.status === 404;
    return (
      <Drawer open onClose={onClose} ariaLabel="用户组详情" widthClass="max-w-[500px]">
        {closeButton}
        <div className="flex h-full flex-col items-center justify-center px-6">
          <ErrorState
            title={notFound ? '用户组不存在' : '加载用户组失败'}
            message={notFound ? '该用户组可能已被删除，或链接已失效。' : error.message}
            onRetry={notFound ? undefined : reload}
          />
          <Button variant="secondary" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      </Drawer>
    );
  }

  if (!group) return null;

  return (
    <Drawer open onClose={onClose} ariaLabel={`用户组详情：${group.cn}`} widthClass="max-w-[500px]">
      {closeButton}
      <div className="flex h-full min-h-0 flex-col">
        {/* Header */}
        <div className="relative shrink-0 overflow-hidden border-b border-line px-5 pb-5 pt-6 sm:px-6">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: 'radial-gradient(90% 130% at 100% 0%, var(--primary-soft), transparent 68%)',
            }}
            aria-hidden="true"
          />
          <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-success/10 blur-3xl" aria-hidden="true" />

          <div className="relative flex items-start gap-3.5 pr-9">
            <IconTile icon={meta.icon} tone={meta.tone} size="lg" />
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[21px] font-bold leading-tight tracking-[-0.025em] text-ink">
                  {group.cn}
                </h2>
                <Pill tone={meta.tone}>{categoryLabel}</Pill>
              </div>
              <p className="mt-1.5 break-words text-[12.5px] leading-relaxed text-ink-2/85">
                {group.description || '暂无描述'}
              </p>
              {group.createdAt ? (
                <p className="mt-1.5 text-[11px] text-muted">创建于 {formatDate(group.createdAt)}</p>
              ) : null}
            </div>
          </div>

          <div className="relative mt-4 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
              onClick={() => onEdit(group)}
            >
              编辑信息
            </Button>
            <Button
              size="sm"
              variant="danger-soft"
              icon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />}
              onClick={() => onDelete(group)}
            >
              删除用户组
            </Button>
            <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted">
              <UsersRound className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
              共 {memberCount} 位成员
            </span>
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
              刷新用户组失败：{error.message}
            </InlineAlert>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
              <UsersRound className="h-4 w-4 text-success-ink" strokeWidth={1.9} aria-hidden="true" />
              成员
              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
                {memberCount}
              </span>
            </h3>
            <Button
              size="sm"
              icon={<UserPlus className="h-3.5 w-3.5" strokeWidth={2} />}
              onClick={() => {
                setActionError(null);
                setAddOpen(true);
              }}
            >
              添加成员
            </Button>
          </div>

          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            成员变更会即时写入目录并记录到操作审计；移除成员会同步撤销该组带来的访问权限。
          </p>

          <SearchInput
            className="mt-3"
            value={memberQuery}
            onChange={setMemberQuery}
            placeholder="在成员中搜索姓名、用户名或职位…"
            ariaLabel="搜索组成员"
          />

          {actionError ? (
            <InlineAlert tone="error" className="mt-3">
              {actionError}
            </InlineAlert>
          ) : null}

          {members.length === 0 ? (
            <div className="mt-3 rounded-[14px] border border-dashed border-line-strong/80 px-4 py-8 text-center text-[12.5px] text-muted">
              该用户组暂无成员，可点击「添加成员」分配成员。
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="mt-3 rounded-[14px] border border-dashed border-line-strong/80 px-4 py-8 text-center">
              <p className="text-[12.5px] text-muted">没有找到匹配的成员</p>
              <button
                type="button"
                onClick={() => setMemberQuery('')}
                className="mt-2 text-[12px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                清空搜索
              </button>
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[14px] border border-line bg-surface">
              <ul className="divide-y divide-line/70">
                {filteredMembers.map((member) => {
                  const busy = removingDn === member.dn;
                  return (
                    <li key={member.dn} className="flex items-center gap-3 px-3 py-2.5">
                      <Avatar name={member.cn} seed={member.uid || member.dn} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13px] font-medium text-ink">{member.cn}</span>
                          <span className="truncate font-mono text-[10px] text-muted">@{member.uid}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[11.5px] text-muted">
                          {[member.title, member.department].filter(Boolean).join(' · ') || '未填写职位与部门'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemove(member)}
                        disabled={busy}
                        aria-label={`移除成员 ${member.cn}`}
                        title={`移除成员 ${member.cn}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-muted transition-colors hover:bg-danger/10 hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
                      >
                        {busy ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <UserMinus className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {memberQuery && filteredMembers.length > 0 ? (
            <p className="mt-2 text-[11px] text-muted">
              共 {members.length} 位成员，匹配 {filteredMembers.length} 位
            </p>
          ) : null}

          <div className="mt-6 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">
              <Fingerprint className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              用户组 DN
            </div>
            <div className="mt-1.5 flex items-start gap-2">
              <code className="min-w-0 flex-1 break-all font-mono text-[11px] leading-relaxed text-ink-2">
                {group.dn}
              </code>
              <CopyButton value={group.dn} label="复制 DN" className="shrink-0" />
            </div>
          </div>
        </div>
      </div>

      <AddMembersDialog
        open={addOpen}
        group={group}
        users={users}
        usersLoading={usersLoading}
        usersError={usersError}
        onRetryUsers={onRetryUsers}
        onClose={() => setAddOpen(false)}
        onUpdated={(updated) => {
          setGroup(updated);
          setAddOpen(false);
          setActionError(null);
          onChanged();
        }}
      />
    </Drawer>
  );
}
