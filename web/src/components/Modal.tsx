import {
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X, type LucideIcon } from 'lucide-react';
import { cx } from '../lib/format';
import { useOverlay } from '../lib/overlay';
import { Button } from './Button';
import { InlineAlert } from './Misc';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

const MODAL_SIZES: Record<ModalSize, string> = {
  sm: 'sm:max-w-[440px]',
  md: 'sm:max-w-[580px]',
  lg: 'sm:max-w-[720px]',
  xl: 'sm:max-w-[860px]',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  eyebrow?: string;
  /** Optional icon element rendered left of the title (e.g. an IconTile). */
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: ModalSize;
  /** When false, Esc / overlay clicks / close button are ignored (e.g. while submitting). */
  closable?: boolean;
  hideClose?: boolean;
  bare?: boolean;
  className?: string;
  bodyClassName?: string;
  ariaLabel?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  role?: 'dialog' | 'alertdialog';
}

export function Modal({
  open,
  onClose,
  title,
  description,
  eyebrow,
  icon,
  children,
  footer,
  size = 'md',
  closable = true,
  hideClose = false,
  bare = false,
  className,
  bodyClassName,
  ariaLabel,
  initialFocusRef,
  role = 'dialog',
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fallbackId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const titleId = `modal-title-${fallbackId}`;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closableRef = useRef(closable);
  closableRef.current = closable;

  const { isTop } = useOverlay(open, {
    onEscape: () => {
      if (closableRef.current) onCloseRef.current();
    },
    containerRef: panelRef,
    initialFocusRef,
    restoreFocus: true,
  });

  if (!open) return null;

  const requestClose = () => {
    if (closableRef.current) onClose();
  };
  const showHeader = !bare && Boolean(title || icon || eyebrow || description);
  const showClose = !hideClose;

  return createPortal(
    <div
      className="animate-overlay-in fixed inset-0 z-[70] flex items-end justify-center bg-[var(--overlay)] backdrop-blur-[6px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && isTop()) requestClose();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={!title ? ariaLabel : undefined}
        tabIndex={-1}
        className={cx(
          'animate-sheet-up relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[24px] border border-line bg-surface shadow-[var(--shadow-pop)] outline-none sm:max-h-[calc(100dvh-48px)] sm:animate-dialog-in sm:rounded-[24px]',
          MODAL_SIZES[size],
          className,
        )}
      >
        {showHeader ? (
          <div className={cx('flex items-start gap-3.5 px-5 pb-4 pt-5 sm:px-6 sm:pt-6', showClose && 'pr-12 sm:pr-14')}>
            {icon ? <div className="mt-0.5 shrink-0">{icon}</div> : null}
            <div className="min-w-0 flex-1">
              {eyebrow ? <div className="eyebrow mb-2">{eyebrow}</div> : null}
              {title ? (
                <h2
                  id={titleId}
                  className="font-display text-[19px] font-bold leading-[1.3] tracking-[-0.02em] text-ink"
                >
                  {title}
                </h2>
              ) : null}
              {description ? (
                <div className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{description}</div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div
          className={cx(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain',
            bare ? bodyClassName : cx('px-5 pb-5 sm:px-6 sm:pb-6', bodyClassName),
          )}
        >
          {children}
        </div>

        {footer ? (
          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-line bg-surface/95 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            {footer}
          </div>
        ) : null}

        {showClose ? (
          <button
            type="button"
            onClick={requestClose}
            disabled={!closable}
            aria-label="关闭弹窗"
            className="absolute right-3.5 top-3.5 inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40 sm:right-4 sm:top-4"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/*  Drawer (right side sheet)                                          */
/* ------------------------------------------------------------------ */

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: ReactNode;
  widthClass?: string;
  className?: string;
}

export function Drawer({
  open,
  onClose,
  ariaLabel,
  children,
  widthClass = 'max-w-[500px]',
  className,
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { isTop } = useOverlay(open, {
    onEscape: () => onCloseRef.current(),
    containerRef: panelRef,
    restoreFocus: true,
  });

  if (!open) return null;

  return createPortal(
    <div
      className="animate-overlay-in fixed inset-0 z-[60] flex justify-end bg-[var(--overlay)] backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && isTop()) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        className={cx(
          'animate-drawer-in relative z-10 flex h-full w-full flex-col overflow-hidden border-l border-line bg-surface shadow-[var(--shadow-pop)] outline-none max-sm:max-w-full max-sm:border-l-0 sm:rounded-l-[28px]',
          widthClass,
          className,
        )}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/*  ConfirmDialog (dangerous actions)                                  */
/* ------------------------------------------------------------------ */

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  tone?: 'danger' | 'primary';
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  confirmDisabled?: boolean;
  error?: ReactNode;
  size?: ModalSize;
  children?: ReactNode;
  ariaLabel?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  icon: Icon = AlertTriangle,
  tone = 'danger',
  confirmLabel = '确认删除',
  cancelLabel = '取消',
  loading = false,
  confirmDisabled = false,
  error,
  size = 'sm',
  children,
  ariaLabel,
}: ConfirmDialogProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!loadingRef.current) onCloseRef.current();
      }}
      size={size}
      bare
      hideClose
      closable={!loading}
      ariaLabel={ariaLabel ?? (typeof title === 'string' ? title : '确认操作')}
      role="alertdialog"
      bodyClassName="px-5 pb-5 pt-6 sm:px-6"
      footer={
        <>
          <Button
            variant="secondary"
            data-autofocus
            onClick={onClose}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
            disabled={confirmDisabled}
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cx(
            'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]',
            tone === 'danger' ? 'bg-danger/10 text-danger-ink' : 'bg-primary/10 text-primary',
          )}
        >
          <Icon className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="font-display text-[18px] font-bold leading-snug tracking-[-0.02em] text-ink">
            {title}
          </h2>
          {description ? (
            <div className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{description}</div>
          ) : null}
        </div>
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
      {error ? (
        <div className="mt-3">
          <InlineAlert tone="error">{error}</InlineAlert>
        </div>
      ) : null}
    </Modal>
  );
}
