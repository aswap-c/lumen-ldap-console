import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { cx } from '../lib/format';
import { useToast } from '../lib/toast';
import type { PasswordResetResult } from '../lib/types';
import { Button } from './Button';
import { Field, PasswordInput, PasswordStrengthMeter } from './Inputs';
import { InlineAlert } from './Misc';
import { Modal } from './Modal';
import { CopyButton } from './Misc';

export interface ResetTarget {
  dn: string;
  name: string;
  kind: 'user' | 'service';
}

interface ResetPasswordDialogProps {
  open: boolean;
  target: ResetTarget | null;
  onClose: () => void;
  /** Called after the backend accepted the reset (list / drawer should refresh). */
  onDone: () => void;
}

type ResetMode = 'auto' | 'custom';

/**
 * Reset a user's password or a service account's credential.
 * Auto-generated secrets are shown exactly once after success; custom ones are applied directly.
 */
export function ResetPasswordDialog({ open, target, onClose, onDone }: ResetPasswordDialogProps) {
  const toast = useToast();
  const [mode, setMode] = useState<ResetMode>('auto');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const isOpen = open && Boolean(target);
  const kind = target?.kind ?? 'user';

  useEffect(() => {
    if (!open) return;
    setMode('auto');
    setPassword('');
    setConfirm('');
    setErrors({});
    setServerError(null);
    setSubmitting(false);
    setResult(null);
  }, [open, target?.dn, target?.kind]);

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!target || submitting) return;
    setServerError(null);
    if (mode === 'custom') {
      const nextErrors: { password?: string; confirm?: string } = {};
      if (!password) nextErrors.password = '请输入新密码';
      else if (password.length < 8) nextErrors.password = '密码至少需要 8 位';
      if (!confirm) nextErrors.confirm = '请再次输入新密码';
      else if (confirm !== password) nextErrors.confirm = '两次输入的密码不一致';
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        requestAnimationFrame(() => {
          const id = nextErrors.password ? 'reset-password' : 'reset-confirm';
          document.getElementById(id)?.focus();
        });
        return;
      }
    }
    setSubmitting(true);
    try {
      const path =
        target.kind === 'user'
          ? `/users/${encodeURIComponent(target.dn)}/password`
          : `/services/${encodeURIComponent(target.dn)}/password`;
      const body = mode === 'auto' ? { generate: true } : { password };
      const response = await api.post<PasswordResetResult>(path, body);
      onDone();
      if (mode === 'auto' && response?.generatedPassword) {
        setResult(response.generatedPassword);
      } else {
        toast.success(
          target.kind === 'user' ? '密码已重置' : '凭据已重置',
          `请使用新密码更新 ${target.name} 的登录配置`,
        );
        onClose();
      }
    } catch (err) {
      setServerError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const title = result
    ? kind === 'user'
      ? '密码已重置'
      : '凭据已重置'
    : kind === 'user'
      ? '重置密码'
      : '重置凭据';
  const description = result
    ? '请立即保存以下新凭据，关闭后将不再显示。'
    : kind === 'user'
      ? `为 ${target?.name ?? '该用户'} 设置新的登录密码；重置后该用户首次登录需先到「用户自助服务」修改密码（现有会话会失效）。`
      : `为服务账号 ${target?.name ?? ''} 重新生成绑定凭据。`;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      closable={!submitting}
      size="sm"
      icon={
        result ? (
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-success/10 text-success-ink">
            <CheckCircle2 className="h-[20px] w-[20px]" strokeWidth={1.9} aria-hidden="true" />
          </span>
        ) : (
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
            <KeyRound className="h-[19px] w-[19px]" strokeWidth={1.9} aria-hidden="true" />
          </span>
        )
      }
      title={title}
      description={description}
      footer={
        result ? (
          <Button data-autofocus onClick={onClose} className="w-full sm:w-auto">
            我已保存，完成
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              onClick={onClose}
              disabled={submitting}
              className="w-full sm:w-auto"
            >
              取消
            </Button>
            <Button
              type="submit"
              form="reset-password-form"
              loading={submitting}
              className="w-full sm:w-auto"
            >
              {mode === 'auto'
                ? kind === 'user'
                  ? '生成并重置密码'
                  : '生成并重置凭据'
                : kind === 'user'
                  ? '重置密码'
                  : '重置凭据'}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="flex flex-col items-center pb-1 text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-success-ink">
            <CheckCircle2 className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h3 className="mt-3.5 font-display text-[16px] font-bold tracking-[-0.01em] text-ink">
            {kind === 'user' ? '新密码已生成' : '新凭据已生成'}
          </h3>
          <p className="mt-1.5 max-w-[320px] text-[12.5px] leading-relaxed text-muted">
            请立即复制并通过安全渠道交付给 {target?.name}。关闭窗口后将无法再次查看。
          </p>
          <div className="mt-4 w-full rounded-[14px] border border-line bg-surface-2 p-3.5 text-left">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
                {kind === 'user' ? '新密码' : '新凭据'} · 仅显示一次
              </span>
              <CopyButton value={result} label="复制密码" />
            </div>
            <code className="mt-2 block select-all break-all font-mono text-[14px] font-medium leading-relaxed text-ink">
              {result}
            </code>
          </div>
          <div className="mt-3 w-full">
            <InlineAlert tone="warning">仅显示一次，请立即保存。关闭后无法再次查看。</InlineAlert>
          </div>
        </div>
      ) : (
        <form id="reset-password-form" onSubmit={handleSubmit} noValidate>
          {serverError ? (
            <InlineAlert tone="error" className="mb-4">
              {serverError}
            </InlineAlert>
          ) : null}

          <div role="radiogroup" aria-label="密码设置方式" className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'auto'}
              data-autofocus
              onClick={() => {
                setMode('auto');
                setErrors({});
                setServerError(null);
              }}
              className={cx(
                'flex items-start gap-2.5 rounded-[13px] border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                mode === 'auto'
                  ? 'border-primary/55 bg-primary/[0.05] ring-2 ring-primary/10'
                  : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
              )}
            >
              <span
                className={cx(
                  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]',
                  mode === 'auto' ? 'bg-primary/12 text-primary' : 'bg-ink/[0.05] text-ink-2',
                )}
              >
                <Sparkles className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium leading-snug text-ink">自动生成强密码</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted">推荐 · 随机生成，仅显示一次</span>
              </span>
              <span
                className={cx(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                  mode === 'auto' ? 'border-primary' : 'border-line-strong',
                )}
                aria-hidden="true"
              >
                {mode === 'auto' ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={mode === 'custom'}
              onClick={() => {
                setMode('custom');
                setErrors({});
                setServerError(null);
              }}
              className={cx(
                'flex items-start gap-2.5 rounded-[13px] border p-3 text-left transition-[border-color,background-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                mode === 'custom'
                  ? 'border-primary/55 bg-primary/[0.05] ring-2 ring-primary/10'
                  : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
              )}
            >
              <span
                className={cx(
                  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]',
                  mode === 'custom' ? 'bg-primary/12 text-primary' : 'bg-ink/[0.05] text-ink-2',
                )}
              >
                <KeyRound className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium leading-snug text-ink">自定义密码</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted">至少 8 位，需输入两次确认</span>
              </span>
              <span
                className={cx(
                  'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                  mode === 'custom' ? 'border-primary' : 'border-line-strong',
                )}
                aria-hidden="true"
              >
                {mode === 'custom' ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
              </span>
            </button>
          </div>

          {mode === 'auto' ? (
            <p className="mt-3.5 flex items-start gap-2 rounded-[12px] border border-line bg-surface-2/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
              <ShieldCheck className="mt-[1px] h-3.5 w-3.5 shrink-0 text-success-ink/80" strokeWidth={1.9} aria-hidden="true" />
              系统会生成随机强密码并在完成后仅展示一次；请复制后通过安全渠道交付给 {target?.name}。
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <Field label="新密码" htmlFor="reset-password" required error={errors.password}>
                <PasswordInput
                  id="reset-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                  placeholder="至少 8 位"
                  autoComplete="new-password"
                  invalid={Boolean(errors.password)}
                />
              </Field>
              <PasswordStrengthMeter value={password} />
              <Field label="确认新密码" htmlFor="reset-confirm" required error={errors.confirm}>
                <PasswordInput
                  id="reset-confirm"
                  value={confirm}
                  onChange={(event) => {
                    setConfirm(event.target.value);
                    if (errors.confirm) setErrors((prev) => ({ ...prev, confirm: undefined }));
                  }}
                  placeholder="再次输入新密码"
                  autoComplete="new-password"
                  invalid={Boolean(errors.confirm)}
                />
              </Field>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
