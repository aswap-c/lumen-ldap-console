import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, UsersRound } from 'lucide-react';
import { ApiError, api, errorMessage, hasErrorCode } from '../../lib/api';
import { cx } from '../../lib/format';
import type { Group, User } from '../../lib/types';
import { GROUP_CATEGORIES, groupCategoryMeta } from '../../lib/visuals';
import { Button } from '../Button';
import { Field, TextArea, TextInput } from '../Inputs';
import { MemberSelector } from '../MemberSelector';
import { IconTile, InlineAlert } from '../Misc';
import { Modal } from '../Modal';

interface GroupFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  group: Group | null;
  users: User[];
  usersLoading: boolean;
  usersError: string | null;
  onRetryUsers: () => void;
  onClose: () => void;
  onSaved: (group: Group, mode: 'create' | 'edit') => void;
}

export function GroupFormModal({
  open,
  mode,
  group,
  users,
  usersLoading,
  usersError,
  onRetryUsers,
  onClose,
  onSaved,
}: GroupFormModalProps) {
  const [cn, setCn] = useState('');
  const [category, setCategory] = useState('团队');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<{ cn?: string; description?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isEdit = mode === 'edit';

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    if (mode === 'edit' && group) {
      setCn(group.cn ?? '');
      setCategory((group.category ?? '').trim() || '未分类');
      setDescription(group.description ?? '');
      setSelected([]);
    } else {
      setCn('');
      setCategory('团队');
      setDescription('');
      setSelected([]);
    }
  }, [open, mode, group?.dn]);

  const categoryOptions = useMemo(() => {
    const list: string[] = [...GROUP_CATEGORIES];
    if (isEdit && group?.category && !list.includes(group.category)) {
      list.push(group.category);
    }
    return list;
  }, [isEdit, group?.category]);

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (submitting) return;
    setFormError(null);
    const nextErrors: { cn?: string; description?: string } = {};
    const trimmedCn = cn.trim();
    if (!trimmedCn) nextErrors.cn = '请输入用户组名称';
    else if (trimmedCn.length > 64) nextErrors.cn = '用户组名称不能超过 64 个字符';
    if (description.trim().length > 500) nextErrors.description = '描述不能超过 500 个字符';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.cn) {
        requestAnimationFrame(() => document.getElementById('group-form-cn')?.focus());
      }
      return;
    }

    setSubmitting(true);
    try {
      let saved: Group;
      if (isEdit) {
        if (!group) return;
        const body: Record<string, unknown> = {
          category: category || '未分类',
          description: description.trim(),
        };
        const response = await api.patch<{ group: Group }>(
          `/groups/${encodeURIComponent(group.dn)}`,
          body,
        );
        saved = response.group;
        onSaved(saved, 'edit');
      } else {
        const response = await api.post<{ group: Group }>('/groups', {
          cn: trimmedCn,
          category: category || '未分类',
          description: description.trim(),
          members: selected,
        });
        saved = response.group;
        onSaved(saved, 'create');
      }
    } catch (err) {
      if (hasErrorCode(err, 'GROUP_EXISTS') || (err instanceof ApiError && err.status === 409)) {
        const message = err instanceof ApiError ? err.message : '';
        setErrors((prev) => ({ ...prev, cn: message || '已存在同名用户组，请更换名称' }));
        requestAnimationFrame(() => document.getElementById('group-form-cn')?.focus());
      } else if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') {
        setFormError(err.message);
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      closable={!submitting}
      size={isEdit ? 'md' : 'lg'}
      icon={<IconTile icon={UsersRound} tone="emerald" />}
      title={isEdit ? '编辑用户组' : '新建用户组'}
      description={
        isEdit
          ? `更新「${group?.cn ?? ''}」的类别与描述；组成员请在用户组抽屉中管理。`
          : '创建用户组并可选择初始成员；成员可留空，创建后在用户组抽屉中随时添加。'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">
            取消
          </Button>
          <Button
            type="submit"
            form="group-form"
            loading={submitting}
            icon={<Check className="h-4 w-4" strokeWidth={2.2} />}
            className="w-full sm:w-auto"
          >
            {isEdit ? '保存修改' : '创建用户组'}
          </Button>
        </>
      }
    >
      <form id="group-form" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <InlineAlert tone="error" className="mb-4">
            {formError}
          </InlineAlert>
        ) : null}

        <div className={cx('grid gap-4', isEdit ? 'grid-cols-1' : 'sm:grid-cols-2')}>
          <Field
            label="用户组名称"
            htmlFor="group-form-cn"
            required={!isEdit}
            error={errors.cn}
            hint={isEdit ? '用户组名称创建后不可修改。' : '建议使用团队或权限用途的清晰名称，例如「数据平台组」。'}
          >
            <TextInput
              id="group-form-cn"
              data-autofocus
              value={cn}
              onChange={(event) => {
                setCn(event.target.value);
                if (errors.cn) setErrors((prev) => ({ ...prev, cn: undefined }));
              }}
              placeholder="例如 数据平台组"
              autoComplete="off"
              disabled={isEdit}
              invalid={Boolean(errors.cn)}
              maxLength={64}
            />
          </Field>

          <Field label="类别" htmlFor="group-form-category" hint="用于在列表与筛选中归类用户组。">
            <div id="group-form-category" role="radiogroup" aria-label="用户组类别" className="flex flex-wrap gap-2">
              {categoryOptions.map((option) => {
                const meta = groupCategoryMeta(option);
                const Icon = meta.icon;
                const active = category === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setCategory(option)}
                    className={cx(
                      'inline-flex h-[38px] items-center gap-1.5 rounded-[11px] border px-3 text-[12px] font-medium transition-[border-color,background-color,box-shadow,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      active
                        ? 'border-primary/55 bg-primary/[0.06] text-ink shadow-[var(--shadow-sm)]'
                        : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:bg-surface-2',
                    )}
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
                    {option}
                  </button>
                );
              })}
            </div>
          </Field>
        </div>

        <div className="mt-4">
          <Field
            label="描述"
            htmlFor="group-form-desc"
            error={errors.description}
            hint="简要说明该组的用途与权限范围（可选，最多 500 字）。"
          >
            <TextArea
              id="group-form-desc"
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
              }}
              placeholder="例如：负责数据平台建设与数据治理，拥有数据仓库与 BI 平台访问权限。"
              rows={3}
              maxLength={500}
            />
          </Field>
        </div>

        {!isEdit ? (
          <div className="mt-5">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="text-[12.5px] font-medium leading-none text-ink-2">初始成员（可选）</span>
              <span className="text-[11px] leading-none text-muted">可留空，创建后再添加</span>
            </div>
            <MemberSelector
              users={users}
              selected={selected}
              onChange={setSelected}
              loading={usersLoading}
              error={usersError}
              onRetry={onRetryUsers}
              searchPlaceholder="搜索姓名、用户名、邮箱或职位…"
            />
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              创建后可在用户组抽屉中随时添加或移除成员；允许创建空用户组，也允许移除最后一名成员。
            </p>
          </div>
        ) : null}

        {isEdit ? (
          <p className="mt-4 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted">
            成员管理不在本窗口：关闭后点击卡片或「管理成员」打开用户组抽屉，即可搜索、添加或移除成员。
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
