import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertCircle, ChevronDown, Eye, EyeOff, Search, X } from 'lucide-react';
import { cx } from '../lib/format';
import { passwordStrength } from '../lib/random';

const CONTROL_BASE =
  'w-full rounded-[12px] border bg-surface text-[13.5px] text-ink shadow-[0_1px_1px_rgba(16,24,40,0.02)] transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted/75 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted';

const CONTROL_STATE = {
  normal:
    'border-line hover:border-line-strong focus:border-primary/65 focus:ring-[3px] focus:ring-primary/15',
  invalid:
    'border-danger/60 hover:border-danger/70 focus:border-danger focus:ring-[3px] focus:ring-danger/15',
};

interface FieldProps {
  label: ReactNode;
  htmlFor: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string | null;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Label + control + hint/error block. */
export function Field({ label, htmlFor, required, hint, error, extra, children, className }: FieldProps) {
  return (
    <div className={cx('min-w-0', className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-[12.5px] font-medium leading-none text-ink-2">
          {label}
          {required ? (
            <span className="ml-0.5 text-danger" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {extra ? <span className="text-[11px] leading-none text-muted">{extra}</span> : null}
      </div>
      {children}
      {error ? (
        <p className="mt-1.5 flex items-start gap-1 text-[11.5px] leading-snug text-danger-ink" role="alert">
          <AlertCircle className="mt-[1px] h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11.5px] leading-snug text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function TextInput({ invalid, className, ...rest }: TextInputProps) {
  return (
    <input
      {...rest}
      aria-invalid={invalid || undefined}
      className={cx(
        CONTROL_BASE,
        'h-[42px] px-3.5',
        invalid ? CONTROL_STATE.invalid : CONTROL_STATE.normal,
        className,
      )}
    />
  );
}

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  invalid?: boolean;
}

export function PasswordInput({ invalid, className, ...rest }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        {...rest}
        type={visible ? 'text' : 'password'}
        aria-invalid={invalid || undefined}
        className={cx(
          CONTROL_BASE,
          'h-[42px] px-3.5 pr-11',
          invalid ? CONTROL_STATE.invalid : CONTROL_STATE.normal,
          className,
        )}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? '隐藏密码' : '显示密码'}
        aria-pressed={visible}
        className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[9px] text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {visible ? (
          <EyeOff className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function TextArea({ invalid, className, rows = 3, ...rest }: TextAreaProps) {
  return (
    <textarea
      {...rest}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cx(
        CONTROL_BASE,
        'min-h-[92px] resize-y px-3.5 py-2.5 leading-relaxed',
        invalid ? CONTROL_STATE.invalid : CONTROL_STATE.normal,
        className,
      )}
    />
  );
}

export interface SelectInputProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  wrapperClassName?: string;
}

export function SelectInput({ invalid, className, wrapperClassName, children, ...rest }: SelectInputProps) {
  return (
    <div className={cx('relative', wrapperClassName)}>
      <select
        {...rest}
        aria-invalid={invalid || undefined}
        className={cx(
          CONTROL_BASE,
          'h-[42px] cursor-pointer appearance-none pl-3.5 pr-9',
          invalid ? CONTROL_STATE.invalid : CONTROL_STATE.normal,
          className,
        )}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        strokeWidth={1.9}
        aria-hidden="true"
      />
    </div>
  );
}

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
  autoFocus?: boolean;
  id?: string;
  size?: 'md' | 'lg';
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
  autoFocus,
  id,
  size = 'md',
}: SearchInputProps) {
  return (
    <div className={cx('relative min-w-0', className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        strokeWidth={1.9}
        aria-hidden="true"
      />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        className={cx(
          CONTROL_BASE,
          CONTROL_STATE.normal,
          'pl-9 pr-9',
          size === 'lg' ? 'h-11 text-[13.5px]' : 'h-10 text-[13px]',
        )}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="清空搜索"
          className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[8px] text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/** Four-segment strength meter driven by the shared password scoring helper. */
export function PasswordStrengthMeter({ value, minLength = 8 }: { value: string; minLength?: number }) {
  const strength = passwordStrength(value, minLength);
  const toneClass = {
    danger: 'bg-danger',
    warning: 'bg-warning',
    primary: 'bg-primary',
    success: 'bg-success',
  }[strength.tone];
  const labelTone = {
    danger: 'text-danger-ink',
    warning: 'text-warning-ink',
    primary: 'text-primary',
    success: 'text-success-ink',
  }[strength.tone];
  return (
    <div className="mt-2.5" aria-live="polite">
      <div className="flex items-center gap-1.5" aria-hidden="true">
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className={cx(
              'h-1 flex-1 rounded-full transition-colors duration-200',
              index < Math.max(1, strength.score) && value
                ? toneClass
                : 'bg-ink/[0.08]',
            )}
          />
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px]">
        <span className="text-muted">至少 {minLength} 位，建议混合大小写字母、数字与符号</span>
        <span className={cx('shrink-0 font-medium', value ? labelTone : 'text-muted')}>
          {value ? `强度：${strength.label}` : '未输入'}
        </span>
      </div>
    </div>
  );
}

/** Generates a stable id for label/control pairing. */
export function useFieldId(prefix: string): string {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return `${prefix}-${id}`;
}
