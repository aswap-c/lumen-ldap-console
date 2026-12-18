import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime } from '../lib/format';
import type { PasswordChangeResult } from '../lib/types';
import { Button } from '../components/Button';
import { Field, PasswordInput, TextInput } from '../components/Inputs';
import { InlineAlert } from '../components/Misc';
import { LogoMark } from '../components/Logo';

type DirectPasswordResult = PasswordChangeResult & { ok: boolean };

function formatExpiry(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : formatDateTime(value);
}

export function AccountPage() {
  const { authed, user, server, logout } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<DirectPasswordResult | null>(null);

  const minLength = Math.max(8, server?.passwordMinLength ?? 8);
  const maxAgeDays = server?.passwordMaxAgeDays ?? 180;
  const needsChange = Boolean(authed && (user?.mustChangePassword || user?.passwordExpired));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const account = username.trim();
    if (!account) {
      setError('请输入用户名（目录 uid）或完整用户 DN');
      return;
    }
    if (!currentPassword) {
      setError('请输入当前密码（首次登录请输入默认密码）');
      return;
    }
    if (newPassword.length < minLength) {
      setError(`新密码至少需要 ${minLength} 位字符`);
      return;
    }
    if (newPassword === currentPassword) {
      setError('新密码不能与当前密码相同');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // Public single-call endpoint: no session/login is required. It verifies
      // the current password, changes it, renews the 180-day policy metadata
      // and clears the forced-change flag.
      const changed = await api.post<DirectPasswordResult>(
        '/account/password',
        { username: account, currentPassword, newPassword },
        { skipAuthEvent: true },
      );
      // If this browser happened to hold a session for the same account (e.g.
      // an older forced-change redirect), discard it: its in-memory password
      // is now stale. Changing another account does not touch the session.
      if (authed && user?.dn && changed.dn && changed.dn.toLowerCase() === user.dn.toLowerCase()) {
        await logout().catch(() => undefined);
      }
      setResult(changed);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setResult(null);
    setError(null);
    setUsername('');
    setCurrentPassword('');
    setNewPassword('');
  };

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="mx-auto flex w-full max-w-[1040px] items-center justify-between px-5 py-5 sm:px-8">
        <Link to="/login" className="flex items-center gap-3">
          <LogoMark size={34} />
          <div>
            <p className="font-display text-[19px] font-bold leading-none tracking-[-0.04em] text-ink">Lumen</p>
            <p className="mt-1 text-[8px] font-semibold uppercase tracking-[0.24em] text-muted">LDAP Console</p>
          </div>
        </Link>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          管理员登录
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-5 pb-12 sm:px-8">
        {result ? (
          <div className="rounded-[20px] border border-line bg-surface p-6 shadow-[var(--shadow-lg)] sm:p-8">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-display text-[22px] font-bold tracking-[-0.03em] text-ink">密码已修改</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
              {result.cn || result.uid || username.trim()} 的密码已更新，新密码有效期至{' '}
              <span className="font-medium text-ink">{formatExpiry(result.passwordExpiresAt)}</span>。
            </p>
            <div className="mt-4 rounded-[12px] border border-line bg-surface-2 p-3.5 text-[12px] leading-relaxed text-ink-2">
              请使用新密码登录 <span className="font-medium text-ink">Jenkins</span> 或其他已接入该目录的系统；原密码 / 默认密码已失效。
              <span className="mt-1 block text-[11px] text-muted">
                普通用户无需登录 Lumen 管理台；LDAP 管理员请前往管理员登录，使用新密码进入管理台。
              </span>
            </div>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Button
                type="button"
                size="lg"
                variant="secondary"
                onClick={resetForm}
                icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              >
                继续修改其他账号
              </Button>
              <Button
                type="button"
                size="lg"
                variant="ghost"
                onClick={() => navigate('/login')}
                icon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
              >
                管理员登录
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-[20px] border border-line bg-surface p-6 shadow-[var(--shadow-lg)] sm:p-8">
            <div className="mb-5 flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/10 text-primary">
                <KeyRound className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <h1 className="font-display text-[22px] font-bold tracking-[-0.03em] text-ink">修改密码</h1>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                  无需登录。直接输入用户名、当前密码并设置新密码；首次登录的默认密码、管理员重置后的密码或已过期密码都在这里修改。
                </p>
              </div>
            </div>

            {needsChange ? (
              <div className="mb-4">
                <InlineAlert tone="warning">
                  当前账号需先修改密码（首次登录 / 管理员重置 / 密码已过期）。直接在此修改即可，无需重新登录。
                </InlineAlert>
              </div>
            ) : authed && user ? (
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-2.5 text-[11.5px] text-ink-2">
                {user.canAdmin ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                ) : (
                  <UserRound className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                )}
                当前已登录：{user.name}（{user.role}）。修改完成后，如为本人账号需重新登录。
              </div>
            ) : null}

            {error ? (
              <div className="mb-4">
                <InlineAlert tone="error">{error}</InlineAlert>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <Field label="用户名" htmlFor="account-username" required hint="目录 uid 或完整用户 DN，例如 zhangsan">
                <TextInput
                  id="account-username"
                  name="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="请输入用户名（如 zhangsan）"
                  autoFocus
                />
              </Field>
              <Field label="当前密码" htmlFor="account-current" required hint="首次登录 / 默认密码请直接输入">
                <PasswordInput
                  id="account-current"
                  name="currentPassword"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="请输入当前密码 / 默认密码"
                />
              </Field>
              <Field label="新密码" htmlFor="account-new" required hint={`至少 ${minLength} 位，不能与当前密码相同`}>
                <PasswordInput
                  id="account-new"
                  name="newPassword"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  placeholder={`请输入新密码（至少 ${minLength} 位）`}
                />
              </Field>
              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="w-full"
                icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
              >
                修改密码
              </Button>
            </form>

            <div className="mt-5 space-y-1.5 border-t border-line pt-4 text-[11.5px] leading-relaxed text-muted">
              <p>新密码默认有效期 {maxAgeDays} 天；修改成功后原密码 / 默认密码立即失效。</p>
              <p>
                普通用户改密后直接用新密码登录 Jenkins；LDAP 管理员改密后前往
                <Link to="/login" className="mx-1 font-medium text-primary underline-offset-2 hover:underline">
                  管理员登录
                </Link>
                进入管理台。
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
