import { useMemo, useState } from 'react';
import { Check, UserPlus, X } from 'lucide-react';
import { cx } from '../lib/format';
import { usersSearchHaystack } from '../lib/data';
import type { User } from '../lib/types';
import { SearchInput } from './Inputs';
import { Avatar, InlineAlert, Skeleton } from './Misc';

export interface MemberSelectorProps {
  /** Candidate users the admin can pick from. */
  users: User[];
  selected: string[];
  onChange: (dns: string[]) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  searchPlaceholder?: string;
  emptyText?: string;
}

/**
 * Two-pane member picker: searchable candidate list on the left, selected members on the right.
 * Used by the group creation modal and the "add members" dialog.
 */
export function MemberSelector({
  users,
  selected,
  onChange,
  loading = false,
  error = null,
  onRetry,
  searchPlaceholder = '搜索姓名、用户名、邮箱或职位…',
  emptyText = '没有符合条件的用户',
}: MemberSelectorProps) {
  const [query, setQuery] = useState('');

  const byDn = useMemo(() => {
    const map = new Map<string, User>();
    for (const user of users) map.set(user.dn, user);
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((user) => usersSearchHaystack(user).includes(q));
  }, [users, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedUsers = selected.map((dn) => byDn.get(dn)).filter((user): user is User => Boolean(user));

  const toggle = (dn: string) => {
    if (selectedSet.has(dn)) {
      onChange(selected.filter((item) => item !== dn));
    } else {
      onChange([...selected, dn]);
    }
  };

  return (
    <div className="grid gap-3.5 sm:grid-cols-[1.12fr_0.88fr]">
      {/* Candidates */}
      <div className="flex min-w-0 flex-col rounded-[14px] border border-line bg-surface p-2.5">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={searchPlaceholder}
          ariaLabel="搜索可选成员"
          className="[&_input]:h-9 [&_input]:text-[12.5px]"
        />
        <div className="mt-2 min-h-0 flex-1">
          {loading ? (
            <div className="space-y-1 px-1 py-1">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="flex items-center gap-2.5 px-1 py-2">
                  <Skeleton className="h-4 w-4 rounded-[5px]" />
                  <Skeleton className="h-7 w-7 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-1/3" />
                    <Skeleton className="h-2.5 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="p-1.5">
              <InlineAlert
                tone="error"
                action={
                  onRetry ? (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
                    >
                      重试
                    </button>
                  ) : undefined
                }
              >
                {error}
              </InlineAlert>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-3 py-9 text-center">
              <UserPlus className="h-5 w-5 text-muted/60" strokeWidth={1.7} aria-hidden="true" />
              <p className="mt-2 text-[12px] text-muted">{emptyText}</p>
            </div>
          ) : (
            <div
              className="max-h-[236px] space-y-0.5 overflow-y-auto pr-0.5"
              role="group"
              aria-label="可选成员"
            >
              {filtered.map((user) => {
                const active = selectedSet.has(user.dn);
                return (
                  <button
                    key={user.dn}
                    type="button"
                    role="checkbox"
                    aria-checked={active}
                    onClick={() => toggle(user.dn)}
                    className={cx(
                      'flex w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      active ? 'bg-primary/[0.06]' : 'hover:bg-ink/[0.035]',
                    )}
                  >
                    <span
                      className={cx(
                        'flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-[5px] border transition-colors',
                        active
                          ? 'border-primary bg-primary text-white'
                          : 'border-line-strong bg-surface text-transparent',
                      )}
                      aria-hidden="true"
                    >
                      <Check className="h-3 w-3" strokeWidth={2.8} />
                    </span>
                    <Avatar name={user.cn} seed={user.uid || user.dn} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5">
                        <span className="truncate text-[12.5px] font-medium leading-snug text-ink">{user.cn}</span>
                        <span className="truncate font-mono text-[10px] text-muted">@{user.uid}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10.5px] leading-snug text-muted">
                        {[user.title, user.department].filter(Boolean).join(' · ') || '未填写职位与部门'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {!loading && !error && users.length > 0 ? (
          <p className="mt-2 border-t border-line px-1 pt-2 text-[10.5px] text-muted">
            共 {users.length} 位候选成员{query.trim() ? `，匹配 ${filtered.length} 位` : ''}
          </p>
        ) : null}
      </div>

      {/* Selection */}
      <div className="flex min-w-0 flex-col rounded-[14px] border border-line bg-surface-2/60 p-2.5">
        <div className="flex items-center justify-between gap-2 px-1 pb-2 pt-0.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">已选成员</span>
          <span
            className={cx(
              'inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums',
              selected.length > 0 ? 'bg-primary/10 text-primary' : 'bg-ink/[0.06] text-muted',
            )}
          >
            {selected.length}
          </span>
        </div>
        {selectedUsers.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-[10px] border border-dashed border-line-strong/80 px-4 py-8 text-center">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-ink/[0.04] text-muted">
              <UserPlus className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <p className="mt-2.5 text-[12px] font-medium text-ink-2">尚未选择成员</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">从左侧勾选要加入的成员</p>
          </div>
        ) : (
          <div className="max-h-[260px] space-y-0.5 overflow-y-auto pr-0.5">
            {selectedUsers.map((user) => (
              <div
                key={user.dn}
                className="flex items-center gap-2 rounded-[10px] bg-surface px-2 py-1.5 shadow-[var(--shadow-sm)]"
              >
                <Avatar name={user.cn} seed={user.uid || user.dn} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium leading-snug text-ink">{user.cn}</span>
                  <span className="mt-0.5 block truncate font-mono text-[10px] leading-snug text-muted">@{user.uid}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onChange(selected.filter((item) => item !== user.dn))}
                  aria-label={`移除 ${user.cn}`}
                  title="移除成员"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-danger/10 hover:text-danger-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
