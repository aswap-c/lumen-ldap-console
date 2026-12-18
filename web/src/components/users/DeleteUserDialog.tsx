import { useEffect, useState } from 'react';
import { UsersRound } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { User } from '../../lib/types';
import { TextInput } from '../Inputs';
import { ConfirmDialog } from '../Modal';

interface DeleteUserDialogProps {
  open: boolean;
  user: User | null;
  onClose: () => void;
  /** Called after the backend confirmed the deletion. */
  onDeleted: (user: User) => void;
}

/**
 * Delete a user with typed-uid confirmation and a membership summary.
 * Removing the last member of a group no longer blocks deletion; the group
 * remains as an empty group (supported by the API).
 */
export function DeleteUserDialog({ open, user, onClose, onDeleted }: DeleteUserDialogProps) {
  const [confirmText, setConfirmText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmText('');
    setSubmitting(false);
    setError(null);
  }, [open, user?.dn]);

  const uid = user?.uid ?? '';
  const matched = confirmText.trim() === uid && uid !== '';
  const groups = user?.groups ?? [];

  const handleDelete = async () => {
    if (!user || submitting || !matched) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.delete<{ ok: boolean }>(`/users/${encodeURIComponent(user.dn)}`);
      onDeleted(user);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ConfirmDialog
      open={open && Boolean(user)}
      onClose={onClose}
      onConfirm={() => void handleDelete()}
      title={`删除用户 ${user?.cn ?? ''}？`}
      description="删除后，该用户的目录条目将永久移除，并从所有用户组与服务账号负责人中同步移除；若某用户组仅剩该成员，删除后该组会保留为空组。此操作不可撤销。"
      confirmLabel="确认删除"
      loading={submitting}
      confirmDisabled={!user || !matched}
      error={error}
      size="md"
    >
      {user ? (
        <div className="space-y-4">
          {groups.length > 0 ? (
            <div>
              <p className="text-[12px] font-medium text-ink-2">该用户当前属于以下用户组：</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {groups.map((group) => (
                  <span
                    key={group.dn}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-ink-2"
                  >
                    <UsersRound className="h-3 w-3 text-success-ink" strokeWidth={1.9} aria-hidden="true" />
                    {group.cn}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                删除后，该用户将从这些用户组中移除；若某组仅剩该成员，该组会保留为空组，可稍后继续添加成员。
              </p>
            </div>
          ) : (
            <div className="rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-2.5 text-[12px] text-muted">
              该用户尚未加入任何用户组，删除不会影响组成员关系。
            </div>
          )}

          <div>
            <label htmlFor="delete-user-confirm" className="block text-[12px] font-medium leading-relaxed text-ink-2">
              输入用户名{' '}
              <code className="rounded-[5px] bg-ink/[0.06] px-1.5 py-0.5 font-mono text-[11.5px] text-ink">
                {user.uid}
              </code>{' '}
              以确认删除
            </label>
            <TextInput
              id="delete-user-confirm"
              data-autofocus
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              placeholder={user.uid}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              disabled={submitting}
              invalid={confirmText.length > 0 && !matched}
              className="mt-1.5 font-mono text-[12.5px]"
              aria-describedby="delete-user-confirm-hint"
            />
            <p id="delete-user-confirm-hint" className="mt-1.5 text-[11px] leading-relaxed text-muted">
              删除前请确认已备份必要数据；输入的用户名需与上方完全一致。
            </p>
          </div>
        </div>
      ) : null}
    </ConfirmDialog>
  );
}
