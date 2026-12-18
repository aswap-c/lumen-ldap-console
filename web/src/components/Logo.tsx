import { useId } from 'react';
import { cx } from '../lib/format';

interface LogoMarkProps {
  size?: number;
  className?: string;
}

/** The Lumen mark — three luminous nodes joined into an abstract "L" / directory tree. */
export function LogoMark({ size = 32, className }: LogoMarkProps) {
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `lumen-g-${rawId}`;
  const glowId = `lumen-glow-${rawId}`;
  const innerGlowId = `lumen-inner-${rawId}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={cx('shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="0.55" stopColor="#4F46E5" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
        <radialGradient id={glowId} cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={innerGlowId} cx="0.25" cy="0.15" r="0.9">
          <stop stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#${gradId})`} />
      <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#${innerGlowId})`} />
      <rect x="1.5" y="1.5" width="29" height="29" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.3" />
      <circle cx="10.4" cy="9.2" r="5" fill={`url(#${glowId})`} />
      <circle cx="21.4" cy="16.6" r="4.6" fill={`url(#${glowId})`} />
      <circle cx="10.4" cy="23.2" r="4.6" fill={`url(#${glowId})`} />
      <path
        d="M10.4 9.2V23.2M10.4 16.6H21.4"
        stroke="#FFFFFF"
        strokeOpacity="0.86"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="10.4" cy="9.2" r="2.3" fill="#FFFFFF" />
      <circle cx="10.4" cy="23.2" r="2.15" fill="#FFFFFF" fillOpacity="0.92" />
      <circle cx="21.4" cy="16.6" r="2.15" fill="#E0FBFF" />
    </svg>
  );
}

interface BrandLockupProps {
  /** "dark" renders light text for the dark sidebar / visual panel. */
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** Mark + Lumen wordmark + LDAP CONSOLE caption */
export function BrandLockup({ variant = 'light', size = 'md', className }: BrandLockupProps) {
  const markSize = size === 'lg' ? 38 : size === 'sm' ? 28 : 32;
  const wordClass =
    size === 'lg'
      ? 'text-[23px]'
      : size === 'sm'
        ? 'text-[16px]'
        : 'text-[18.5px]';
  const capClass =
    size === 'lg'
      ? 'text-[9px] tracking-[0.28em] mt-[4px]'
      : size === 'sm'
        ? 'text-[7.5px] tracking-[0.24em] mt-[2px]'
        : 'text-[8px] tracking-[0.25em] mt-[3px]';
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={markSize} />
      <span className="flex flex-col leading-none">
        <span
          className={cx(
            'font-display font-bold leading-none tracking-[-0.04em]',
            wordClass,
            variant === 'dark' ? 'text-white' : 'text-ink',
          )}
        >
          Lumen
        </span>
        <span
          className={cx(
            'font-display font-semibold uppercase leading-none',
            capClass,
            variant === 'dark' ? 'text-white/38' : 'text-muted',
          )}
        >
          LDAP Console
        </span>
      </span>
    </span>
  );
}

/** 4-point sparkle used as a small light accent. */
export function Sparkle({ className, size = 14 }: { className?: string; size?: number }) {
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `lumen-spark-${rawId}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      className={cx('shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="14" y2="14" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818CF8" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <path
        d="M8 1.2c.42 3.7 2.2 5.48 5.9 5.9-3.7.42-5.48 2.2-5.9 5.9-.42-3.7-2.2-5.48-5.9-5.9 3.7-.42 5.48-2.2 5.9-5.9Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M13.1 10.4c.16 1.4.84 2.08 2.24 2.24-1.4.16-2.08.84-2.24 2.24-.16-1.4-.84-2.08-2.24-2.24 1.4-.16 2.08-.84 2.24-2.24Z"
        fill="#22D3EE"
        fillOpacity="0.7"
      />
    </svg>
  );
}
