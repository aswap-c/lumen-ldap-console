import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  KeyRound,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { ApiError, api, errorMessage, hasErrorCode } from '../../lib/api';
import { SERVICE_CN_RE, cx } from '../../lib/format';
import type { Service, User } from '../../lib/types';
import { Button } from '../Button';
import {
  Field,
  PasswordInput,
  PasswordStrengthMeter,
  SelectInput,
  TextArea,
  TextInput,
} from '../Inputs';
import { CopyButton, IconTile, InlineAlert } from '../Misc';
import { Modal } from '../Modal';

interface ServiceFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  service: Service | null;
  users: User[];
  usersLoading: boolean;
  usersError: string | null;
  onRetryUsers: () => void;
  onClose: () => void;
  /** Called once the service was created on the server (before result view closes). */
  onCreated: (service: Service) => void;
  onUpdated: (service: Service) => void;
}

type CredentialMode = 'auto' | 'custom';

export function ServiceFormModal({
  open,
  mode,
  service,
  users,
  usersLoading,
  usersError,
  onRetryUsers,
  onClose,
  onCreated,
  onUpdated,
}: ServiceFormModalProps) {
  const [cn, setCn] = useState('');
  const [description, setDescription] = useState('');
  const [ownerDn, setOwnerDn] = useState('');
  const [credentialMode, setCredentialMode] = useState<CredentialMode>('auto');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ cn?: string; password?: string; description?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ service: Service; password: string } | null>(null);

  const isEdit = mode === 'edit';

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    setResult(null);
    setCredentialMode('auto');
    setPassword('');
    if (mode === 'edit' && service) {
      setCn(service.cn ?? '');
      setDescription(service.description ?? '');
      setOwnerDn(service.ownerDn ?? service.owner?.dn ?? '');
    } else {
      setCn('');
      setDescription('');
      setOwnerDn('');
    }
  }, [open, mode, service?.dn]);

  // Move focus to the "done" button once the generated credential result is shown.
  useEffect(() => {
    if (!result) return;
    requestAnimationFrame(() => {
      document.getElementById('service-result-done')?.focus();
    });
  }, [result]);

  const ownerOptions = useMemo(() => {
    const options: { dn: string; label: string }[] = users.map((user) => ({
      dn: user.dn,
      label: `${user.cn}（@${user.uid}）`,
    }));
    if (ownerDn && !options.some((option) => option.dn === ownerDn)) {
      const fallbackName = service?.owner?.cn;
      options.unshift({ dn: ownerDn, label: fallbackName ? `${fallbackName}（当前负责人）` : '当前负责人' });
    }
    return options;
  }, [users, ownerDn, service?.owner?.cn]);

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (submitting) return;
    setFormError(null);
    const nextErrors: { cn?: string; password?: string; description?: string } = {};

    if (!isEdit) {
      const name = cn.trim();
      if (!name) nextErrors.cn = '请输入服务账号名称';
      else if (!SERVICE_CN_RE.test(name)) {
        nextErrors.cn = '名称需以小写字母开头，2–32 位，仅可包含小写字母、数字、点、下划线或连字符';
      }
    }
    if (description.trim().length > 500) nextErrors.description = '描述不能超过 500 个字符';
    if (!isEdit && credentialMode === 'custom') {
      if (!password) nextErrors.password = '请设置自定义凭据';
      else if (password.length < 12) nextErrors.password = '自定义凭据至少需要 12 位';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      requestAnimationFrame(() => {
        if (nextErrors.cn) document.getElementById('service-form-cn')?.focus();
        else if (nextErrors.password) document.getElementById('service-form-password')?.focus();
      });
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        if (!service) return;
        const response = await api.patch<{ service: Service }>(
          `/services/${encodeURIComponent(service.dn)}`,
          {
            description: description.trim(),
            ownerDn: ownerDn || null,
          },
        );
        onUpdated(response.service);
      } else {
        const body: Record<string, unknown> = { cn: cn.trim() };
        if (description.trim()) body.description = description.trim();
        if (ownerDn) body.ownerDn = ownerDn;
        if (credentialMode === 'custom') body.password = password;
        const response = await api.post<{ service: Service; generatedPassword?: string }>(
          '/services',
          body,
        );
        const created = response.service;
        onCreated(created);
        if (response.generatedPassword) {
          setResult({ service: created, password: response.generatedPassword });
        } else {
          onClose();
        }
      }
    } catch (err) {
      if (!isEdit && (hasErrorCode(err, 'SERVICE_EXISTS') || (err instanceof ApiError && err.status === 409))) {
        const message = err instanceof ApiError ? err.message : '';
        setErrors((prev) => ({ ...prev, cn: message || '已存在同名服务账号，请更换名称' }));
        requestAnimationFrame(() => document.getElementById('service-form-cn')?.focus());
      } else if (err instanceof ApiError) {
        const details = err.details as { field?: string } | undefined;
        if (details?.field === 'password' && !isEdit) {
          setErrors((prev) => ({ ...prev, password: err.message }));
        } else if (details?.field === 'cn' && !isEdit) {
          setErrors((prev) => ({ ...prev, cn: err.message }));
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const title = result
    ? '服务账号已创建'
    : isEdit
      ? '编辑服务账号'
      : '新建服务账号';
  const descriptionText = result
    ? '请立即保存 Bind DN 与初始凭据，凭据仅显示一次。'
    : isEdit
      ? `更新「${service?.cn ?? ''}」的用途描述与负责人；账号名称不可修改。`
      : '为应用与自动化任务创建独立的绑定账号；初始凭据仅在创建后显示一次。';

  return (
    <Modal
      open={open}
      onClose={onClose}
      closable={!submitting}
      size="md"
      icon={
        result ? (
          <IconTile icon={CheckCircle2} tone="emerald" />
        ) : (
          <IconTile icon={KeyRound} tone="amber" />
        )
      }
      title={title}
      description={descriptionText}
      footer={
        result ? (
          <Button id="service-result-done" onClick={onClose} className="w-full sm:w-auto">
            我已保存，完成
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">
              取消
            </Button>
            <Button
              type="submit"
              form="service-form"
              loading={submitting}
              icon={<Check className="h-4 w-4" strokeWidth={2.2} />}
              className="w-full sm:w-auto"
            >
              {isEdit ? '保存修改' : credentialMode === 'auto' ? '创建并生成凭据' : '创建服务账号'}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div>
          <div className="flex flex-col items-center text-center">
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success-ink">
              <CheckCircle2 className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h3 className="mt-3.5 font-display text-[16px] font-bold tracking-[-0.01em] text-ink">
              服务账号「{result.service.cn}」已创建
            </h3>
            <p className="mt-1.5 max-w-[380px] text-[12.5px] leading-relaxed text-muted">
              请立即复制下方 Bind DN 与初始凭据，并通过安全渠道配置到应用中；凭据仅显示一次，关闭后无法再次查看。
            </p>
          </div>

          <div className="mt-4 space-y-2.5">
            <div className="rounded-[14px] border border-line bg-surface-2 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Bind DN
                </span>
                <CopyButton value={result.service.dn} label="复制 Bind DN" />
              </div>
              <code className="mt-2 block select-all break-all font-mono text-[12.5px] leading-relaxed text-ink">
                {result.service.dn}
              </code>
            </div>
            <div className="rounded-[14px] border border-line bg-surface-2 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                  初始凭据 · 仅显示一次
                </span>
                <CopyButton value={result.password} label="复制凭据" />
              </div>
              <code className="mt-2 block select-all break-all font-mono text-[14px] font-medium leading-relaxed text-ink">
                {result.password}
              </code>
            </div>
            <InlineAlert tone="warning">
              仅显示一次，请立即保存。关闭后无法再次查看初始凭据；如需更换请使用「重置凭据」。
            </InlineAlert>
            <p className="text-[11px] leading-relaxed text-muted">
              绑定方式：使用该 Bind DN 与凭据进行 LDAP simple bind，例如{' '}
              <code className="rounded bg-ink/[0.06] px-1 py-0.5 font-mono text-[10.5px]">
                ldapwhoami -H &lt;LDAP 地址&gt; -D {result.service.dn} -w &lt;凭据&gt;
              </code>
              。建议为该账号配置最小权限，并定期轮换凭据。
            </p>
          </div>
        </div>
      ) : (
        <form id="service-form" onSubmit={handleSubmit} noValidate>
          {formError ? (
            <InlineAlert tone="error" className="mb-4">
              {formError}
            </InlineAlert>
          ) : null}

          <div className="space-y-4">
            <Field
              label="服务账号名称"
              htmlFor="service-form-cn"
              required={!isEdit}
              error={errors.cn}
              hint={
                isEdit
                  ? '名称创建后不可修改，Bind DN 依赖该名称。'
                  : '小写字母开头，2–32 位，仅可包含小写字母、数字、点、下划线或连字符；将作为 Bind DN 的一部分。'
              }
            >
              <TextInput
                id="service-form-cn"
                data-autofocus
                value={cn}
                onChange={(event) => {
                  setCn(event.target.value);
                  if (errors.cn) setErrors((prev) => ({ ...prev, cn: undefined }));
                }}
                placeholder="例如 ci-runner"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={isEdit}
                invalid={Boolean(errors.cn)}
                maxLength={32}
                className="font-mono text-[12.5px]"
              />
            </Field>

            <Field
              label="用途描述"
              htmlFor="service-form-desc"
              error={errors.description}
              hint="说明该账号的使用场景、权限范围与轮换责任人（可选，最多 500 字）。"
            >
              <TextArea
                id="service-form-desc"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
                }}
                placeholder="例如：GitLab 用户同步服务账号，定时将目录成员与用户组同步到 GitLab。"
                rows={3}
                maxLength={500}
                invalid={Boolean(errors.description)}
              />
            </Field>

            <Field
              label="负责人"
              htmlFor="service-form-owner"
              hint="负责人会显示在卡片上，便于追溯用途；可留空稍后指定。"
            >
              <SelectInput
                id="service-form-owner"
                value={ownerDn}
                onChange={(event) => setOwnerDn(event.target.value)}
                disabled={usersLoading || Boolean(usersError)}
              >
                <option value="">
                  {usersLoading ? '正在加载用户…' : '未指定负责人'}
                </option>
                {ownerOptions.map((option) => (
                  <option key={option.dn} value={option.dn}>
                    {option.label}
                  </option>
                ))}
              </SelectInput>
            </Field>
            {usersError ? (
              <InlineAlert
                tone="warning"
                action={
                  <button
                    type="button"
                    onClick={onRetryUsers}
                    className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
                  >
                    重试
                  </button>
                }
              >
                用户列表加载失败，暂时无法选择负责人：{usersError}
              </InlineAlert>
            ) : null}

            {!isEdit ? (
              <div>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <span className="text-[12.5px] font-medium leading-none text-ink-2">
                    初始凭据
                    <span className="ml-0.5 text-danger" aria-hidden="true">
                      *
                    </span>
                  </span>
                  <span className="text-[11px] leading-none text-muted">凭据仅显示一次</span>
                </div>
                <div role="radiogroup" aria-label="初始凭据设置方式" className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={credentialMode === 'auto'}
                    onClick={() => {
                      setCredentialMode('auto');
                      setErrors((prev) => ({ ...prev, password: undefined }));
                    }}
                    className={cx(
                      'flex items-start gap-2.5 rounded-[13px] border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      credentialMode === 'auto'
                        ? 'border-primary/55 bg-primary/[0.05] ring-2 ring-primary/10'
                        : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
                    )}
                  >
                    <span
                      className={cx(
                        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]',
                        credentialMode === 'auto' ? 'bg-primary/12 text-primary' : 'bg-ink/[0.05] text-ink-2',
                      )}
                    >
                      <Sparkles className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-medium leading-snug text-ink">
                        自动生成
                        <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-primary">
                          推荐
                        </span>
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted">系统生成 16 位强密码</span>
                    </span>
                    <span
                      className={cx(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                        credentialMode === 'auto' ? 'border-primary' : 'border-line-strong',
                      )}
                      aria-hidden="true"
                    >
                      {credentialMode === 'auto' ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={credentialMode === 'custom'}
                    onClick={() => setCredentialMode('custom')}
                    className={cx(
                      'flex items-start gap-2.5 rounded-[13px] border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                      credentialMode === 'custom'
                        ? 'border-primary/55 bg-primary/[0.05] ring-2 ring-primary/10'
                        : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
                    )}
                  >
                    <span
                      className={cx(
                        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]',
                        credentialMode === 'custom' ? 'bg-primary/12 text-primary' : 'bg-ink/[0.05] text-ink-2',
                      )}
                    >
                      <KeyRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-medium leading-snug text-ink">自定义凭据</span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted">至少 12 位，由你自行保管</span>
                    </span>
                    <span
                      className={cx(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                        credentialMode === 'custom' ? 'border-primary' : 'border-line-strong',
                      )}
                      aria-hidden="true"
                    >
                      {credentialMode === 'custom' ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
                    </span>
                  </button>
                </div>

                {credentialMode === 'auto' ? (
                  <p className="mt-3 flex items-start gap-2 rounded-[12px] border border-line bg-surface-2/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
                    <Sparkles className="mt-[1px] h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden="true" />
                    创建成功后，系统会在结果页展示 Bind DN 与生成的 16 位凭据；凭据只显示一次，请立即保存。
                  </p>
                ) : (
                  <div className="mt-4">
                    <Field
                      label="自定义凭据"
                      htmlFor="service-form-password"
                      required
                      error={errors.password}
                      hint="至少 12 位，建议混合大小写字母、数字与符号；请通过安全渠道交付使用方。"
                    >
                      <PasswordInput
                        id="service-form-password"
                        value={password}
                        onChange={(event) => {
                          setPassword(event.target.value);
                          if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                        }}
                        placeholder="至少 12 位"
                        autoComplete="new-password"
                        invalid={Boolean(errors.password)}
                        maxLength={128}
                      />
                      <PasswordStrengthMeter value={password} minLength={12} />
                    </Field>
                  </div>
                )}
              </div>
            ) : (
              <p className="flex items-start gap-2 rounded-[12px] border border-line bg-surface-2/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
                <UserRound className="mt-[1px] h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
                凭据不在此处修改；如需更换凭据，请关闭本窗口后使用卡片上的「重置凭据」。
              </p>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
