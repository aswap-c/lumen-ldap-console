import { useEffect, useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../lib/toast';
import type { Group, User } from '../../lib/types';
import { Button } from '../Button';
import { MemberSelector } from '../MemberSelector';
import { IconTile, InlineAlert } from '../Misc';
import { Modal } from '../Modal';

interface AddMembersDialogProps {
  open: boolean;
  group: Group | null;
  users: User[];
  usersLoading: boolean;
  usersError: string | null;
  onRetryUsers: () => void;
  onClose: () => void;
  /** Called with the server's updated group after a successful PATCH. */
  onUpdated: (group: Group) => void;
}

export function AddMembersDialog({
  open,
  group,
  users,
  usersLoading,
  usersError,
  onRetryUsers,
  onClose,
  onUpdated,
}: AddMembersDialogProps) {
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelected([]);
    setSubmitting(false);
    setError(null);
  }, [open, group?.dn]);

  const existingDns = useMemo(
    () => (group?.members ?? []).map((member) => member.dn),
    [group?.members],
  );
  const candidates = useMemo(() => {
    const existing = new Set(existingDns);
    return users.filter((user) => !existing.has(user.dn));
  }, [users, existingDns]);

  const handleSubmit = async () => {
    if (!group || submitting || selected.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextMembers = [...existingDns, ...selected];
      const response = await api.patch<{ group: Group }>(
        `/groups/${encodeURIComponent(group.dn)}`,
        { members: nextMembers },
      );
      toast.success(
        `已添加 ${selected.length} 位成员`,
        `成员已加入用户组「${group.cn}」并立即生效`,
      );
      onUpdated(response.group);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      closable={!submitting}
      size="md"
      icon={<IconTile icon={UserPlus} tone="emerald" />}
      title="添加成员"
      description={`从目录中选择用户加入「${group?.cn ?? ''}」，添加后立即生效。`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">
            取消
          </Button>
          <Button
            onClick={() => void handleSubmit()}
            loading={submitting}
            disabled={selected.length === 0}
            icon={<UserPlus className="h-4 w-4" strokeWidth={2} />}
            className="w-full sm:w-auto"
          >
            添加成员{selected.length > 0 ? `（${selected.length}）` : ''}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineAlert tone="error" className="mb-3">
          {error}
        </InlineAlert>
      ) : null}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[11.5px] text-muted">
        <span>仅显示尚未加入该组的用户</span>
        <span>
          候选 <span className="num font-semibold text-ink-2">{candidates.length}</span> 位
        </span>
      </div>
      <MemberSelector
        users={candidates}
        selected={selected}
        onChange={setSelected}
        loading={usersLoading}
        error={usersError}
        onRetry={onRetryUsers}
        searchPlaceholder="搜索姓名、用户名、邮箱或职位…"
        emptyText="所有用户都已在该用户组中"
      />
      <p className="mt-3 text-[11px] leading-relaxed text-muted">
        添加后可在抽屉中随时移除成员；即使移除最后一名成员，用户组也会保留为空组（仍可再次添加成员）。
      </p>
    </Modal>
  );
}
