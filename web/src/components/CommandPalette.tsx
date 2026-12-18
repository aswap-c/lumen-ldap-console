import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  CornerDownLeft,
  KeyRound,
  Network,
  Search,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api, errorMessage, isAbortError } from '../lib/api';
import { cx } from '../lib/format';
import { useDebouncedValue } from '../lib/hooks';
import { NAV_ITEMS } from '../lib/nav';
import { useOverlay } from '../lib/overlay';
import type { SearchResults } from '../lib/types';
import { toneTile, type Tone } from '../lib/visuals';
import { Kbd, Skeleton } from './Misc';

interface PaletteItem {
  key: string;
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  tone: Tone;
  onSelect: () => void;
}

interface PaletteSection {
  key: string;
  label: string;
  items: PaletteItem[];
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const listId = `palette-list-${rawId}`;
  const inputId = `palette-input-${rawId}`;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  const trimmed = query.trim();
  const debounced = useDebouncedValue(trimmed, 250);

  const handleClose = useCallback(() => {
    setQuery('');
    setResults(null);
    setError(null);
    setLoading(false);
    setActiveIndex(0);
    onClose();
  }, [onClose]);

  const { isTop } = useOverlay(open, {
    onEscape: handleClose,
    containerRef: panelRef,
    initialFocusRef: inputRef,
    restoreFocus: true,
  });

  const go = useCallback(
    (to: string) => {
      handleClose();
      navigate(to);
    },
    [handleClose, navigate],
  );

  // Clear stale error while typing.
  useEffect(() => {
    if (open) setError(null);
  }, [query, open]);

  // Search with debounce + abort.
  useEffect(() => {
    if (!open) return;
    const q = debounced;
    if (!q) {
      setResults(null);
      setLoading(false);
      setError(null);
      return;
    }
    let alive = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api
      .get<SearchResults>(`/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
      .then((data) => {
        if (!alive) return;
        setResults(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!alive || isAbortError(err)) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [open, debounced, retryTick]);

  const isSearching = trimmed !== '' && !error && (loading || results?.query !== trimmed);

  const quickSections = useMemo<PaletteSection[]>(
    () => [
      {
        key: 'quick',
        label: '快捷前往',
        items: NAV_ITEMS.map((item) => ({
          key: `nav-${item.to}`,
          title: item.label,
          subtitle: item.description,
          icon: item.icon,
          tone: item.group === 'system' ? 'violet' : item.group === 'workspace' ? 'iris' : 'slate',
          onSelect: () => go(item.to),
        })),
      },
    ],
    [go],
  );

  const resultSections = useMemo<PaletteSection[]>(() => {
    if (!results || results.query !== trimmed) return [];
    const sections: PaletteSection[] = [];
    if (results.users?.length) {
      sections.push({
        key: 'users',
        label: '用户',
        items: results.users.map((user) => ({
          key: `user-${user.dn}`,
          title: user.cn,
          subtitle: [`@${user.uid}`, user.title, user.department].filter(Boolean).join(' · '),
          icon: UserRound,
          tone: 'iris' as Tone,
          onSelect: () => go(`/users?user=${encodeURIComponent(user.dn)}`),
        })),
      });
    }
    if (results.groups?.length) {
      sections.push({
        key: 'groups',
        label: '用户组',
        items: results.groups.map((group) => ({
          key: `group-${group.dn}`,
          title: group.cn,
          subtitle: [group.category || '未分类', group.description || `${group.memberCount ?? 0} 位成员`]
            .filter(Boolean)
            .join(' · '),
          icon: UsersRound,
          tone: 'emerald' as Tone,
          onSelect: () => go(`/groups?group=${encodeURIComponent(group.dn)}`),
        })),
      });
    }
    if (results.services?.length) {
      sections.push({
        key: 'services',
        label: '服务账号',
        items: results.services.map((service) => ({
          key: `service-${service.dn}`,
          title: service.cn,
          subtitle: service.description || '服务账号',
          icon: KeyRound,
          tone: 'amber' as Tone,
          onSelect: () => go(`/services?service=${encodeURIComponent(service.dn)}`),
        })),
      });
    }
    if (results.ous?.length) {
      sections.push({
        key: 'ous',
        label: '组织单元',
        items: results.ous.map((ou) => ({
          key: `ou-${ou.dn}`,
          title: ou.name,
          subtitle: ou.description || '组织单元',
          icon: Network,
          tone: 'sky' as Tone,
          onSelect: () => go(`/organization?node=${encodeURIComponent(ou.dn)}`),
        })),
      });
    }
    return sections;
  }, [results, trimmed, go]);

  const sections = trimmed === '' ? quickSections : isSearching || error ? [] : resultSections;
  const flat = useMemo(() => sections.flatMap((section) => section.items), [sections]);

  // Keep the active item valid whenever results change.
  useEffect(() => {
    setActiveIndex(0);
  }, [trimmed, results]);

  useEffect(() => {
    if (activeIndex > flat.length - 1) setActiveIndex(Math.max(0, flat.length - 1));
  }, [flat.length, activeIndex]);

  // Keep the active option visible.
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open, sections]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flat.length > 0) setActiveIndex((index) => (index + 1) % flat.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flat.length > 0) setActiveIndex((index) => (index - 1 + flat.length) % flat.length);
    } else if (event.key === 'Enter' && event.target === inputRef.current) {
      event.preventDefault();
      const item = flat[activeIndex] ?? flat[0];
      if (item) item.onSelect();
    }
  };

  if (!open) return null;

  const activeItem = flat[activeIndex];
  const activeOptionId = activeItem ? `palette-opt-${rawId}-${activeIndex}` : undefined;
  const showSkeleton = !trimmed ? false : isSearching;
  const showError = trimmed !== '' && Boolean(error);
  const showEmpty = trimmed !== '' && !isSearching && !error && resultSections.length === 0;
  const showResults = trimmed !== '' && !isSearching && !error && resultSections.length > 0;

  let runningIndex = -1;

  return createPortal(
    <div
      className="animate-overlay-in fixed inset-0 z-[100] flex items-start justify-center bg-[var(--overlay)] backdrop-blur-[6px] sm:p-4 sm:pt-[11vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && isTop()) handleClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="animate-dialog-in relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-surface outline-none sm:h-auto sm:max-h-[min(72vh,580px)] sm:max-w-[660px] sm:rounded-[20px] sm:border sm:border-line sm:shadow-[var(--shadow-pop)]"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 sm:px-5">
          <Search className="h-[18px] w-[18px] shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
          <input
            ref={inputRef}
            id={inputId}
            data-autofocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            aria-label="搜索用户、用户组、服务账号、组织单元"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索用户、用户组、服务账号、组织单元…"
            autoComplete="off"
            spellCheck={false}
            className="h-[56px] w-full min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-muted/75 focus:outline-none"
          />
          {showSkeleton ? (
            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line border-t-primary" aria-hidden="true" />
          ) : null}
          <button
            type="button"
            onClick={handleClose}
            aria-label="关闭搜索"
            className="hidden shrink-0 items-center rounded-[8px] p-1 text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:inline-flex"
          >
            <Kbd>Esc</Kbd>
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="关闭搜索"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:hidden"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={trimmed ? '搜索结果' : '快捷前往'}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:max-h-[min(60vh,484px)]"
        >
          {showSkeleton ? (
            <div className="space-y-1 px-1 py-1" aria-label="正在搜索">
              {[0, 1, 2, 3, 4].map((index) => (
                <div key={index} className="flex items-center gap-3 px-2 py-2.5">
                  <Skeleton className="h-[34px] w-[34px] rounded-[10px]" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-[38%]" />
                    <Skeleton className="h-3 w-[58%]" />
                  </div>
                </div>
              ))}
            </div>
          ) : showError ? (
            <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
              <p className="text-[13.5px] font-semibold text-ink">搜索暂时不可用</p>
              <p className="mt-1.5 max-w-[320px] text-[12.5px] leading-relaxed text-muted">{error}</p>
              <button
                type="button"
                onClick={() => setRetryTick((tick) => tick + 1)}
                className="mt-4 inline-flex h-9 items-center rounded-[10px] border border-line-strong bg-surface px-3.5 text-[12.5px] font-medium text-ink shadow-[var(--shadow-sm)] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                重试搜索
              </button>
            </div>
          ) : showEmpty ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-ink/[0.05] text-muted">
                <Search className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <p className="mt-3.5 text-[13.5px] font-semibold text-ink">
                未找到与“{trimmed}”相关的结果
              </p>
              <p className="mt-1.5 max-w-[320px] text-[12.5px] leading-relaxed text-muted">
                试试搜索姓名、用户名、邮箱、用户组名或部门名称。
              </p>
            </div>
          ) : (
            <>
              {trimmed !== '' ? (
                <div className="flex items-center justify-between px-2.5 pb-1 pt-1.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                    搜索结果
                  </span>
                  <span className="text-[11px] text-muted">
                    共 {flat.length} 条
                  </span>
                </div>
              ) : null}
              {(showResults || trimmed === '') &&
                sections.map((section) => (
                  <div key={section.key} className="mb-1 last:mb-0">
                    {trimmed === '' ? (
                      <div className="px-2.5 pb-1.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                        {section.label}
                      </div>
                    ) : (
                      <div className="px-2.5 pb-1.5 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                        {section.label}
                        <span className="ml-1.5 font-normal normal-case tracking-normal text-muted/70">
                          {section.items.length}
                        </span>
                      </div>
                    )}
                    {section.items.map((item) => {
                      runningIndex += 1;
                      const index = runningIndex;
                      const active = index === activeIndex;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          id={`palette-opt-${rawId}-${index}`}
                          data-idx={index}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onMouseMove={() => setActiveIndex(index)}
                          onClick={item.onSelect}
                          className={cx(
                            'flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2.5 text-left transition-colors focus-visible:outline-none',
                            active ? 'bg-primary/[0.08]' : 'hover:bg-ink/[0.035]',
                          )}
                        >
                          <span
                            className={cx(
                              'inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px]',
                              toneTile[item.tone],
                            )}
                          >
                            <Icon className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-medium leading-snug text-ink">
                              {item.title}
                            </span>
                            {item.subtitle ? (
                              <span className="mt-0.5 block truncate text-[11.5px] leading-snug text-muted">
                                {item.subtitle}
                              </span>
                            ) : null}
                          </span>
                          {active ? (
                            <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-primary">
                              <CornerDownLeft className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                              打开
                            </span>
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted/45" strokeWidth={1.9} aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-surface-2/70 px-4 py-2.5 text-[11px] text-muted sm:px-5">
          <div className="hidden items-center gap-3 sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              选择
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Kbd>↵</Kbd>
              打开
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Kbd>Esc</Kbd>
              关闭
            </span>
          </div>
          <span className="truncate sm:hidden">
            {trimmed ? `搜索“${trimmed}”` : '输入关键词开始搜索'}
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex">
            <span className="inline-flex h-1.5 w-1.5 rounded-full bg-primary/70" aria-hidden="true" />
            Lumen 全局搜索
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
