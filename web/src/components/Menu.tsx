import {
  cloneElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../lib/format';
import { useOverlay } from '../lib/overlay';

interface TriggerProps {
  onClick?: (event: ReactMouseEvent<HTMLElement>) => void;
  onKeyDown?: (event: ReactKeyboardEvent<HTMLElement>) => void;
  'aria-haspopup'?: 'menu';
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
}

export interface MenuProps {
  /** A button-like element. Menu clones it to attach click / aria props. */
  trigger: ReactElement<TriggerProps>;
  children: ReactNode;
  align?: 'start' | 'end';
  width?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Accessible dropdown menu rendered in a portal with fixed positioning so it is
 * never clipped by tables or cards. Closes on outside click, Escape, scroll, resize.
 */
export function Menu({ trigger, children, align = 'end', width = 208, className, ariaLabel }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const menuId = useRef(`lumen-menu-${Math.random().toString(36).slice(2, 9)}`).current;

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    setPos(null);
    if (restoreFocus) {
      window.setTimeout(() => triggerRef.current?.focus({ preventScroll: true }), 0);
    }
  }, []);

  const { id: overlayId } = useOverlay(open, {
    onEscape: () => close(true),
    containerRef: menuRef,
    lockScroll: false,
    trapFocus: false,
    restoreFocus: false,
    autoFocus: false,
  });
  void overlayId;

  // Measure + position the menu after mount / when anchor moves.
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = anchorRef.current;
      const menu = menuRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const menuWidth = Math.min(width, window.innerWidth - 16);
      const menuHeight = menu?.offsetHeight ?? 200;
      let left = align === 'end' ? rect.right - menuWidth : rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));
      let top = rect.bottom + 6;
      if (top + menuHeight > window.innerHeight - 8 && rect.top - menuHeight - 6 >= 8) {
        top = rect.top - menuHeight - 6;
      }
      top = Math.max(8, Math.min(top, window.innerHeight - menuHeight - 8));
      setPos({ top, left, width: menuWidth });
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [open, align, width, children]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (anchorRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      close(false);
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      close(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open, close]);

  // Move focus to the first item once the menu is positioned.
  useEffect(() => {
    if (!open || !pos) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[data-menu-item]:not([disabled])');
    first?.focus({ preventScroll: true });
  }, [open, pos]);

  const handleTriggerClick = (event: ReactMouseEvent<HTMLElement>) => {
    trigger.props.onClick?.(event);
    if (event.defaultPrevented) return;
    setOpen((prev) => {
      if (prev) setPos(null);
      return !prev;
    });
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    trigger.props.onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === 'ArrowDown' && !open) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[data-menu-item]:not([disabled])') ?? [],
    );
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next = current;
    if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    items[next]?.focus();
  };

  const handleMenuClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const item = target.closest<HTMLElement>('[data-menu-item]');
    if (item && !item.hasAttribute('disabled')) {
      close(true);
    }
  };

  const triggerNode = cloneElement(trigger, {
    onClick: handleTriggerClick,
    onKeyDown: handleTriggerKeyDown,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
  });

  return (
    <>
      <span
        ref={(node) => {
          anchorRef.current = node;
          const child = node?.firstElementChild as HTMLElement | null;
          if (child) triggerRef.current = child;
        }}
        className="inline-flex"
        onClick={(event) => {
          // Prevent clickable cards/rows behind the trigger from also activating.
          event.stopPropagation();
        }}
      >
        {triggerNode}
      </span>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={ariaLabel}
              tabIndex={-1}
              onKeyDown={handleMenuKeyDown}
              onClick={handleMenuClick}
              style={{
                position: 'fixed',
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                width: pos?.width ?? width,
                visibility: pos ? 'visible' : 'hidden',
              }}
              className={cx(
                'animate-menu-in z-[120] rounded-[14px] border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)] outline-none',
                className,
              )}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function MenuItem({
  icon: Icon,
  children,
  onSelect,
  danger = false,
  disabled = false,
  hint,
}: {
  icon?: ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  children: ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      data-menu-item
      disabled={disabled}
      onClick={onSelect}
      className={cx('menu-item', danger && 'menu-item-danger', 'disabled:pointer-events-none disabled:opacity-40')}
    >
      {Icon ? <Icon className="h-[15px] w-[15px] shrink-0 opacity-75" strokeWidth={1.9} aria-hidden="true" /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? <span className="shrink-0 text-[10.5px] font-normal text-muted">{hint}</span> : null}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line" role="separator" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
      {children}
    </div>
  );
}
