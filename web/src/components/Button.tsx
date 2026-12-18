import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cx } from '../lib/format';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-soft';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const BASE =
  'relative inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-[12px] font-medium transition-[transform,background-color,border-color,color,box-shadow,filter] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:scale-[.98] disabled:pointer-events-none disabled:opacity-55';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[linear-gradient(135deg,var(--btn-from),var(--btn-to))] text-white shadow-[0_1px_0_rgba(255,255,255,0.18)_inset,0_10px_22px_-12px_rgba(79,70,229,0.65)] hover:brightness-[1.07] active:brightness-95',
  secondary:
    'border border-line-strong bg-surface text-ink shadow-[var(--shadow-sm)] hover:border-line-strong hover:bg-surface-2',
  ghost: 'text-ink-2 hover:bg-ink/[0.055] hover:text-ink',
  danger:
    'bg-danger-solid text-white shadow-[0_10px_22px_-12px_rgba(220,38,38,0.65)] hover:brightness-110 active:brightness-95',
  'danger-soft': 'border border-danger/25 bg-danger/10 text-danger-ink hover:bg-danger/[0.16]',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 gap-1.5 rounded-[10px] px-3.5 text-[12.5px]',
  md: 'h-10 px-4 text-[13px]',
  lg: 'h-11 rounded-[13px] px-5 text-[13.5px]',
  icon: 'h-10 w-10 p-0',
  'icon-sm': 'h-9 w-9 rounded-[10px] p-0',
};

export function buttonClassName(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  extra?: string,
): string {
  return cx(BASE, VARIANTS[variant], SIZES[size], extra);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClassName(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" strokeWidth={2} aria-hidden="true" />
      ) : icon ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      {children}
    </button>
  );
}
