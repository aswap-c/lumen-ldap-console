import { useEffect, useId, useRef, type RefObject } from 'react';

/**
 * Shared overlay stack: keeps track of nested overlays (drawer → modal → menu) so that
 * Escape / overlay clicks only affect the top-most layer, and body scroll is restored
 * after the last layer closes.
 */

const stack: string[] = [];
let lockCount = 0;
let savedOverflow = '';
let savedPaddingRight = '';

function lockScroll(): void {
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    savedPaddingRight = document.body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
  }
  lockCount += 1;
}

function unlockScroll(): void {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = savedOverflow;
    document.body.style.paddingRight = savedPaddingRight;
  }
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

export function getFocusable(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) =>
      el.getClientRects().length > 0 &&
      window.getComputedStyle(el).visibility !== 'hidden' &&
      el.getAttribute('aria-hidden') !== 'true',
  );
}

export function overlayDepth(): number {
  return stack.length;
}

export interface OverlayOptions {
  /** Called when Escape is pressed while this overlay is on top. */
  onEscape?: () => void;
  /** Container that traps Tab focus. */
  containerRef?: RefObject<HTMLElement | null>;
  /** Element to focus on open (falls back to [data-autofocus], first focusable, container). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Lock body scroll while open. Defaults to true. */
  lockScroll?: boolean;
  /** Trap Tab inside the container. Defaults to true. */
  trapFocus?: boolean;
  /** Restore focus to the previously focused element on close. Defaults to true. */
  restoreFocus?: boolean;
  /** Move focus into the overlay on open. Defaults to true. */
  autoFocus?: boolean;
}

/**
 * Registers an overlay in the shared stack and wires Escape / Tab / scroll lock / focus restore.
 * Returns a stable id and an `isTop` helper.
 */
export function useOverlay(
  active: boolean,
  options: OverlayOptions = {},
): { id: string; isTop: () => boolean } {
  const id = useId();
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!active) return;
    stack.push(id);
    const wantsLock = optionsRef.current.lockScroll !== false;
    if (wantsLock) lockScroll();
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = optionsRef.current.containerRef?.current ?? null;

    const focusTimer =
      optionsRef.current.autoFocus === false
        ? null
        : window.setTimeout(() => {
            if (stack[stack.length - 1] !== id) return;
            const opts = optionsRef.current;
            const target =
              opts.initialFocusRef?.current ??
              container?.querySelector<HTMLElement>('[data-autofocus]') ??
              getFocusable(container)[0] ??
              container;
            target?.focus?.({ preventScroll: true });
          }, 40);

    const onKeyDown = (event: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        optionsRef.current.onEscape?.();
        return;
      }
      if (event.key === 'Tab' && optionsRef.current.trapFocus !== false) {
        const root = optionsRef.current.containerRef?.current;
        if (!root) return;
        const items = getFocusable(root);
        if (items.length === 0) {
          event.preventDefault();
          root.focus?.({ preventScroll: true });
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (event.shiftKey) {
          if (!activeEl || activeEl === first || !root.contains(activeEl)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!activeEl || activeEl === last || !root.contains(activeEl)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      if (focusTimer !== null) window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown, true);
      const index = stack.lastIndexOf(id);
      if (index >= 0) stack.splice(index, 1);
      if (wantsLock) unlockScroll();
      if (optionsRef.current.restoreFocus !== false && previous && previous.isConnected) {
        const target = previous;
        window.setTimeout(() => {
          if (target.isConnected) target.focus({ preventScroll: true });
        }, 0);
      }
    };
  }, [active, id]);

  return { id, isTop: () => stack[stack.length - 1] === id };
}
