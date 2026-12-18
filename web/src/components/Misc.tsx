import {
  useId,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Info,
  LoaderCircle,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import { cx, initials as deriveInitials } from '../lib/format';
import { useToast } from '../lib/toast';
import { avatarGradient, tonePill, toneTile, type Tone } from '../lib/visuals';
import { Button } from './Button';

/* ------------------------------------------------------------------ */
/*  Avatar                                                             */
/* ------------------------------------------------------------------ */

const AVATAR_SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-[12.5px]',
  lg: 'h-11 w-11 text-[14px]',
  xl: 'h-16 w-16 text-[22px]',
} as const;

export type AvatarSize = keyof typeof AVATAR_SIZES;

export function Avatar({
  name,
  seed,
  size = 'md',
  initials,
  className,
  title,
}: {
  name?: string | null;
  seed?: string;
  size?: AvatarSize;
  /** Override the derived initials (e.g. "AD" for the directory admin). */
  initials?: string;
  className?: string;
  title?: string;
}) {
  const label = name || '未命名';
  const text = initials ?? deriveInitials(name);
  return (
    <span
      role="img"
      aria-label={label}
      title={title ?? label}
      style={{ backgroundImage: avatarGradient(seed ?? name ?? 'lumen') }}
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-display font-bold leading-none text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_1px_2px_rgba(16,24,40,0.18)]',
        AVATAR_SIZES[size],
        className,
      )}
    >
      {text}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Pills / icon tiles / dots                                          */
/* ------------------------------------------------------------------ */

export function Pill({
  tone = 'slate',
  children,
  dot,
  className,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  /** Optional dot color class, e.g. "bg-success". */
  dot?: string;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[4px] text-[11.5px] font-medium leading-none',
        tonePill[tone],
        className,
      )}
    >
      {dot ? <span className={cx('h-1.5 w-1.5 rounded-full', dot)} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function IconTile({
  icon: Icon,
  tone = 'iris',
  size = 'md',
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const box = size === 'sm' ? 'h-8 w-8 rounded-[10px]' : size === 'lg' ? 'h-12 w-12 rounded-[14px]' : 'h-10 w-10 rounded-[12px]';
  const glyph = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-[22px] w-[22px]' : 'h-[18px] w-[18px]';
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center', box, toneTile[tone], className)}>
      <Icon className={glyph} strokeWidth={1.9} aria-hidden="true" />
    </span>
  );
}

const DOT_TONES: Record<string, string> = {
  emerald: 'bg-success',
  iris: 'bg-primary',
  amber: 'bg-warning',
  sky: 'bg-accent',
  violet: 'bg-violet',
  rose: 'bg-danger',
  slate: 'bg-muted',
};

export function LiveDot({
  tone = 'emerald',
  pulse = true,
  className,
}: {
  tone?: Tone;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span className={cx('relative inline-flex h-2 w-2 shrink-0', className)} aria-hidden="true">
      {pulse ? (
        <span
          className={cx('absolute inline-flex h-full w-full rounded-full opacity-70 animate-pulse-soft', DOT_TONES[tone] ?? DOT_TONES.emerald)}
        />
      ) : null}
      <span className={cx('relative inline-flex h-2 w-2 rounded-full', DOT_TONES[tone] ?? DOT_TONES.emerald)} />
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      className={cx('h-4 w-4 animate-spin', className)}
      strokeWidth={2}
      aria-hidden="true"
    />
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div className={cx('skeleton', className)} style={style} aria-hidden="true" />;
}

export function Kbd({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <kbd className={cx('kbd', dark && 'kbd-dark')}>{children}</kbd>;
}

/* ------------------------------------------------------------------ */
/*  Empty / error states                                               */
/* ------------------------------------------------------------------ */

function EmptyArt({ className }: { className?: string }) {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, '');
  const grad = `empty-grad-${raw}`;
  const halo = `empty-halo-${raw}`;
  return (
    <svg
      viewBox="0 0 180 116"
      className={cx('w-auto', className ?? 'h-[100px]')}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={grad} x1="52" y1="26" x2="130" y2="92" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
        <radialGradient id={halo} cx="0.5" cy="0.5" r="0.5">
          <stop stopColor="var(--primary)" stopOpacity="0.2" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="90" cy="60" rx="68" ry="30" fill={`url(#${halo})`} />
      <g transform="rotate(-13 90 60)" fill="none" strokeLinecap="round">
        <ellipse cx="90" cy="60" rx="64" ry="25" stroke="var(--line-strong)" strokeDasharray="3 7" />
        <ellipse cx="90" cy="60" rx="42" ry="15" stroke="var(--line)" strokeDasharray="2 6" />
      </g>
      <path d="M42 48 71 56M140 42 111 54M134 84 108 68M48 86 74 68" stroke="var(--line-strong)" strokeWidth="1" strokeDasharray="2 4" />
      <circle cx="90" cy="59" r="18" fill="var(--surface)" />
      <circle cx="90" cy="59" r="18" fill={`url(#${halo})`} />
      <circle cx="90" cy="59" r="18" stroke="var(--line-strong)" />
      <circle cx="90" cy="59" r="11" stroke={`url(#${grad})`} strokeWidth="1.6" fill="var(--primary)" fillOpacity="0.08" />
      <circle cx="90" cy="59" r="3.8" fill={`url(#${grad})`} />
      <circle cx="36" cy="46" r="3.6" fill="var(--accent)" />
      <circle cx="144" cy="43" r="3" fill="var(--primary)" />
      <circle cx="134" cy="84" r="2.7" fill="var(--success)" />
      <circle cx="46" cy="86" r="2.4" fill="var(--warning)" />
      <path d="M151 61c.25 2.1 1.3 3.15 3.4 3.4-2.1.25-3.15 1.3-3.4 3.4-.25-2.1-1.3-3.15-3.4-3.4 2.1-.25 3.15-1.3 3.4-3.4Z" fill="var(--accent)" fillOpacity="0.75" />
      <path d="M25 28c.2 1.7 1.05 2.55 2.75 2.75-1.7.2-2.55 1.05-2.75 2.75-.2-1.7-1.05-2.55-2.75-2.75 1.7-.2 2.55-1.05 2.75-2.75Z" fill="var(--primary)" fillOpacity="0.65" />
      <circle cx="158" cy="24" r="1.4" fill="var(--muted)" fillOpacity="0.5" />
      <circle cx="20" cy="74" r="1.2" fill="var(--muted)" fillOpacity="0.45" />
      <circle cx="112" cy="14" r="1.3" fill="var(--muted)" fillOpacity="0.5" />
    </svg>
  );
}

export function EmptyState({
  title,
  description,
  action,
  compact = false,
  className,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-8' : 'px-6 py-12',
        className,
      )}
    >
      <EmptyArt className={compact ? 'h-[68px]' : 'h-[100px]'} />
      <h3 className={cx('mt-4 font-display font-semibold tracking-[-0.01em] text-ink', compact ? 'text-[13.5px]' : 'text-[15px]')}>
        {title}
      </h3>
      {description ? (
        <p className="mt-1.5 max-w-[340px] text-[12.5px] leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = '加载失败',
  message,
  onRetry,
  retryLabel = '重新加载',
  className,
  compact = false,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-8' : 'px-6 py-14',
        className,
      )}
      role="alert"
    >
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-danger/10 text-danger-ink">
        <AlertTriangle className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <h3 className="mt-3.5 font-display text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
      {message ? <p className="mt-1.5 max-w-[380px] text-[12.5px] leading-relaxed text-muted">{message}</p> : null}
      {onRetry ? (
        <Button
          variant="secondary"
          size="sm"
          className="mt-4"
          icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />}
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Inline alert                                                       */
/* ------------------------------------------------------------------ */

const ALERT_STYLES = {
  info: {
    box: 'border-accent/25 bg-accent/[0.07] text-accent-ink',
    icon: Info,
  },
  error: {
    box: 'border-danger/25 bg-danger/[0.07] text-danger-ink',
    icon: AlertCircle,
  },
  warning: {
    box: 'border-warning/30 bg-warning/[0.08] text-warning-ink',
    icon: AlertTriangle,
  },
  success: {
    box: 'border-success/25 bg-success/[0.07] text-success-ink',
    icon: CheckCircle2,
  },
} as const;

export function InlineAlert({
  tone = 'info',
  children,
  icon,
  className,
  action,
}: {
  tone?: keyof typeof ALERT_STYLES;
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const style = ALERT_STYLES[tone];
  const Icon = style.icon;
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={cx('flex items-start gap-2.5 rounded-[13px] border px-3.5 py-2.5 text-[12.5px] leading-relaxed', style.box, className)}
    >
      <span className="mt-[2px] shrink-0">
        {icon ?? <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Copy                                                               */
/* ------------------------------------------------------------------ */

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({
  value,
  label = '复制',
  className,
  onDark = false,
  stopPropagation = true,
}: {
  value: string;
  label?: string;
  className?: string;
  onDark?: boolean;
  stopPropagation?: boolean;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) event.stopPropagation();
    const ok = await copyText(value);
    if (ok) {
      setCopied(true);
      toast.success('已复制到剪贴板');
      window.setTimeout(() => setCopied(false), 1600);
    } else {
      toast.error('复制失败', '请手动选中文本后复制');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? '已复制' : label}
      title={copied ? '已复制' : label}
      className={cx(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
        copied
          ? 'text-success-ink'
          : onDark
            ? 'text-white/45 hover:bg-white/10 hover:text-white'
            : 'text-muted hover:bg-ink/[0.06] hover:text-ink',
        className,
      )}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
      )}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Segmented control                                                  */
/* ------------------------------------------------------------------ */

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  size = 'md',
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cx(
        'inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[12px] bg-ink/[0.05] p-1 no-scrollbar',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cx(
              'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[12.5px]',
              active
                ? 'bg-surface text-ink shadow-[var(--shadow-sm)]'
                : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className={cx(
                  'rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums leading-[1.5]',
                  active ? 'bg-primary/10 text-primary' : 'bg-ink/[0.06] text-muted',
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Pagination                                                         */
/* ------------------------------------------------------------------ */

function pageItems(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push('ellipsis');
  for (let p = start; p <= end; p += 1) items.push(p);
  if (end < total - 1) items.push('ellipsis');
  items.push(total);
  return items;
}

export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  unit = '位',
  className,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  unit?: string;
  className?: string;
}) {
  const safeTotalPages = Math.max(1, totalPages || 0);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const items = pageItems(Math.min(page, safeTotalPages), safeTotalPages);
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-x-4 gap-y-3', className)}>
      <p className="text-[12px] text-muted">
        {total === 0 ? (
          <>共 0 {unit}</>
        ) : (
          <>
            第 <span className="tabular-nums text-ink-2">{from}</span>–
            <span className="tabular-nums text-ink-2">{to}</span> {unit}，共{' '}
            <span className="tabular-nums font-medium text-ink-2">{total}</span> {unit}
          </>
        )}
      </p>
      <nav className="flex items-center gap-1.5" aria-label="分页">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="上一页"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] border border-line bg-surface text-ink-2 shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        </button>
        <div className="hidden items-center gap-1 sm:flex">
          {items.map((item, index) =>
            item === 'ellipsis' ? (
              <span key={`e-${index}`} className="inline-flex h-8 w-6 items-center justify-center text-[12px] text-muted" aria-hidden="true">
                ···
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                aria-label={`第 ${item} 页`}
                aria-current={item === page ? 'page' : undefined}
                className={cx(
                  'inline-flex h-8 min-w-8 items-center justify-center rounded-[9px] px-2 text-[12px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                  item === page
                    ? 'bg-[var(--btn-to)] text-white shadow-[0_6px_14px_-8px_rgba(79,70,229,0.8)]'
                    : 'text-ink-2 hover:bg-ink/[0.055] hover:text-ink',
                )}
              >
                {item}
              </button>
            ),
          )}
        </div>
        <span className="px-1 text-[12px] tabular-nums text-ink-2 sm:hidden" aria-hidden="true">
          {Math.min(page, safeTotalPages)} / {safeTotalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= safeTotalPages}
          aria-label="下一页"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] border border-line bg-surface text-ink-2 shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
