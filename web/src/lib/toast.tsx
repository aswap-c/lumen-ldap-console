import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastApi {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const DURATION: Record<ToastKind, number> = {
  success: 3600,
  info: 3600,
  error: 4800,
};

const KIND_STYLES: Record<ToastKind, { icon: typeof CheckCircle2; color: string }> = {
  success: { icon: CheckCircle2, color: 'text-emerald-300' },
  error: { icon: AlertCircle, color: 'text-rose-300' },
  info: { icon: Info, color: 'text-indigo-200' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, title: string, description?: string) => {
      const id = nextId.current;
      nextId.current += 1;
      setItems((prev) => [...prev.slice(-3), { id, kind, title, description }]);
      const timer = window.setTimeout(() => {
        timers.current.delete(id);
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, DURATION[kind]);
      timers.current.set(id, timer);
    },
    [],
  );

  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    },
    [],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (title, description) => push('success', title, description),
      error: (title, description) => push('error', title, description),
      info: (title, description) => push('info', title, description),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[130] flex flex-col items-center gap-2 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:items-end sm:px-6 sm:pb-6"
          aria-live="polite"
          aria-atomic="false"
        >
          {items.map((item) => {
            const style = KIND_STYLES[item.kind];
            const Icon = style.icon;
            return (
              <div
                key={item.id}
                role={item.kind === 'error' ? 'alert' : 'status'}
                className="animate-toast-in pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-2xl border border-white/[0.08] bg-[#141821] px-4 py-3 text-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6),0_2px_8px_rgba(0,0,0,0.2)]"
              >
                <Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${style.color}`} strokeWidth={2} aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium leading-snug">{item.title}</p>
                  {item.description ? (
                    <p className="mt-0.5 text-[12px] leading-relaxed text-white/55">{item.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  className="-m-1 rounded-lg p-1 text-white/35 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  aria-label="关闭提示"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
