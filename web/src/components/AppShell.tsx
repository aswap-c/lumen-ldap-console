import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  KeyRound,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Search,
  Server,
  Settings,
  Sun,
  Unplug,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { connectionDisplayName, protocolLabel } from '../lib/connections';
import { useSwitchConnection } from '../lib/useSwitchConnection';
import type { HealthState } from '../lib/hooks';
import { useHealth } from '../lib/hooks';
import { cx, formatLatency } from '../lib/format';
import { breadcrumbFor, isNavActive, NAV_GROUPS, NAV_ITEMS } from '../lib/nav';
import { overlayDepth, useOverlay } from '../lib/overlay';
import { useTheme } from '../lib/theme';
import { useToast } from '../lib/toast';
import type { ServerInfo, SessionUser } from '../lib/types';
import { CommandPalette } from './CommandPalette';
import { BrandLockup, LogoMark } from './Logo';
import { Menu, MenuItem, MenuSeparator } from './Menu';
import { Avatar, Kbd, LiveDot, Spinner } from './Misc';

interface SidebarProps {
  user: SessionUser | null;
  server: ServerInfo | null;
  health: HealthState;
  loggingOut: boolean;
  onLogout: () => void;
  onSwitch?: () => void;
  switching?: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
}

function healthTone(health: HealthState): 'emerald' | 'amber' | 'rose' {
  if (health.status === 'online') return 'emerald';
  if (health.status === 'loading') return 'amber';
  return 'rose';
}

function SidebarContent({
  user,
  server,
  health,
  loggingOut,
  onLogout,
  onSwitch,
  switching = false,
  onNavigate,
  onClose,
}: SidebarProps) {
  const location = useLocation();
  const orgName = connectionDisplayName(server, 'LDAP 目录');
  const baseDn = server?.baseDn || '未连接';
  const connectionTitle = [orgName, server?.ldapUrl].filter(Boolean).join(' · ');
  const tone = healthTone(health);
  const online = health.status === 'online';

  return (
    <div className="relative z-10 flex h-full min-h-0 flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between gap-2 px-5 pb-5 pt-6">
        <Link
          to="/"
          onClick={onNavigate}
          aria-label="Lumen 概览"
          className="rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
        >
          <BrandLockup variant="dark" size="md" />
        </Link>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导航菜单"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-white/55 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
          >
            <X className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Organization card */}
      <div className="px-[14px]">
        <div
          className="flex items-center gap-2.5 rounded-[16px] border border-white/[0.07] bg-white/[0.035] p-3"
          title={connectionTitle}
        >
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-white/[0.08] bg-white/[0.05] text-indigo-200">
            <LogoMark size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[13px] font-semibold leading-tight text-white/90">{orgName}</p>
              <LiveDot tone={tone} pulse={online} />
            </div>
            <p className="mt-1 truncate font-mono text-[10px] leading-none text-white/38" title={baseDn}>
              {baseDn}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="主导航" className="mt-5 min-h-0 flex-1 overflow-y-auto px-[14px] pb-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.key} className="mb-4 last:mb-0">
            <div className="px-3 pb-1.5 pt-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/28">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group.key).map((item) => {
                const active = isNavActive(location.pathname, item.to);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cx('nav-item', active && 'nav-item-active')}
                  >
                    <Icon
                      className={cx(
                        'nav-icon h-[17px] w-[17px] shrink-0 transition-colors',
                        active ? 'text-indigo-200' : 'text-white/42',
                      )}
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom: LDAP mini status + admin */}
      <div className="mt-auto shrink-0 space-y-2.5 px-[14px] pb-4">
        <div
          className="rounded-[16px] border border-white/[0.07] bg-white/[0.035] p-3.5"
          title={
            online
              ? 'LDAP 目录服务在线'
              : health.status === 'loading'
                ? '正在检测 LDAP 服务'
                : 'LDAP 目录服务不可达'
          }
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
              <LiveDot tone={tone} pulse={online} />
              LDAP 服务
            </span>
            <span className="rounded-full border border-white/[0.09] bg-white/[0.04] px-2 py-[3px] font-mono text-[9.5px] leading-none text-white/45">
              {protocolLabel(server)}
            </span>
          </div>
          <div className="mt-2 flex items-end justify-between gap-2">
            {online ? (
              <>
                <span className="num text-[20px] font-bold leading-none text-white">
                  {formatLatency(health.latencyMs)}
                </span>
                <span className="text-[10.5px] leading-none text-emerald-300/80">响应延迟</span>
              </>
            ) : health.status === 'loading' ? (
              <span className="text-[13px] font-medium leading-none text-white/55">检测中…</span>
            ) : (
              <>
                <span className="text-[13px] font-medium leading-none text-rose-300">连接中断</span>
                <span className="text-[10.5px] leading-none text-white/35">请检查服务</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-[14px] px-1 py-1">
          <Avatar name={user?.name ?? '目录管理员'} initials={user?.initials || 'AD'} seed={user?.dn || 'admin'} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-medium leading-tight text-white/90">
              {user?.name ?? '目录管理员'}
            </p>
            <p className="mt-0.5 truncate text-[10.5px] leading-tight text-white/35">
              {user?.role ?? '目录管理员'}
            </p>
          </div>
          {onSwitch ? (
            <button
              type="button"
              onClick={onSwitch}
              disabled={switching || loggingOut}
              aria-label="切换 LDAP 连接"
              title="切换 LDAP 连接"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 disabled:opacity-50"
            >
              {switching ? <Spinner className="h-4 w-4" /> : <Unplug className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut || switching}
            aria-label="退出登录"
            title="退出登录"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-white/45 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60 disabled:opacity-50"
          >
            {loggingOut ? <Spinner className="h-4 w-4" /> : <LogOut className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  );
}

function MobileSidebar({
  open,
  onClose,
  ...props
}: SidebarProps & { open: boolean; onClose: () => void }) {
  const panelRef = useRef<HTMLElement>(null);
  const { isTop } = useOverlay(open, {
    onEscape: onClose,
    containerRef: panelRef,
    restoreFocus: true,
  });
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        className="animate-overlay-in absolute inset-0 bg-[var(--overlay)] backdrop-blur-[4px]"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && isTop()) onClose();
        }}
        aria-hidden="true"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="导航菜单"
        tabIndex={-1}
        className="sidebar-surface animate-drawer-in absolute inset-y-0 left-0 flex w-[282px] max-w-[86vw] flex-col overflow-hidden shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] outline-none"
      >
        <SidebarContent {...props} onClose={onClose} onNavigate={onClose} />
      </aside>
    </div>,
    document.body,
  );
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, server, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const health = useHealth(20000);
  const { switchConnection, switching } = useSwitchConnection();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const crumb = breadcrumbFor(location.pathname) ?? { section: '工作台', title: '概览' };

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      toast.success('已安全退出');
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }, [loggingOut, logout, navigate, toast]);

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // ⌘K / Ctrl+K toggles the command palette (only when no other overlay is open).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        if (overlayDepth() > 0) return;
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen]);

  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="sidebar-surface fixed inset-y-0 left-0 z-40 hidden w-[252px] flex-col overflow-hidden lg:flex">
        <SidebarContent
          user={user}
          server={server}
          health={health}
          loggingOut={loggingOut}
          switching={switching}
          onLogout={handleLogout}
          onSwitch={() => void switchConnection()}
        />
      </aside>

      {/* Mobile sidebar */}
      <MobileSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        user={user}
        server={server}
        health={health}
        loggingOut={loggingOut}
        switching={switching}
        onLogout={handleLogout}
        onSwitch={() => void switchConnection()}
      />

      <main className="min-h-dvh lg:pl-[252px]">
        {/* Topbar */}
        <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
          <div className="app-container flex h-16 items-center gap-2 px-4 sm:gap-3 sm:px-7 xl:px-10 2xl:px-12">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="打开导航菜单"
              className="-ml-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:hidden"
            >
              <MenuIcon className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
            </button>

            <div className="hidden min-w-0 items-center gap-1.5 text-[12.5px] lg:flex">
              <span className="text-muted">{crumb.section}</span>
              <span className="text-line-strong" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-ink">{crumb.title}</span>
            </div>
            <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink lg:hidden">
              {crumb.title}
            </span>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="打开全局搜索"
                className="hidden h-9 w-[230px] items-center gap-2.5 rounded-[11px] border border-line bg-surface/75 px-3 text-left text-[12.5px] text-muted shadow-[var(--shadow-sm)] transition-[border-color,color,background-color] hover:border-line-strong hover:bg-surface hover:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 xl:w-[292px] sm:flex"
              >
                <Search className="h-[15px] w-[15px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">搜索目录、用户、用户组…</span>
                <span className="flex shrink-0 items-center gap-0.5">
                  <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
                  <Kbd>K</Kbd>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label="打开全局搜索"
                className="inline-flex h-10 w-10 items-center justify-center rounded-[11px] text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:hidden"
              >
                <Search className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
                title={theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[11px] text-ink-2 transition-colors hover:bg-ink/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {theme === 'dark' ? (
                  <Sun className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Moon className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>

              <div className="mx-0.5 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />

              <Menu
                align="end"
                width={264}
                ariaLabel="管理员菜单"
                trigger={
                  <button
                    type="button"
                    aria-label="管理员菜单"
                    className="inline-flex h-10 items-center gap-2 rounded-[12px] pl-1 pr-1.5 transition-colors hover:bg-ink/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 md:pr-2.5"
                  >
                    <Avatar initials={user?.initials || 'AD'} name={user?.name ?? '目录管理员'} seed={user?.dn || 'admin'} size="sm" />
                    <span className="hidden max-w-[96px] truncate text-[12.5px] font-medium text-ink md:block">
                      {user?.name ?? '目录管理员'}
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 text-muted md:block" strokeWidth={1.9} aria-hidden="true" />
                  </button>
                }
              >
                <div className="px-2.5 pb-2 pt-1.5">
                  <p className="truncate text-[13px] font-semibold text-ink">{user?.name ?? '目录管理员'}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted">{user?.role ?? '目录管理员'}</p>
                  {user?.dn ? (
                    <p className="mt-1.5 truncate font-mono text-[10px] text-muted/80" title={user.dn}>
                      {user.dn}
                    </p>
                  ) : null}
                  <div
                    className="mt-2 rounded-[9px] border border-line/80 bg-surface-2/70 px-2 py-1.5"
                    title={[connectionDisplayName(server, '未连接'), server?.ldapUrl].filter(Boolean).join(' · ')}
                  >
                    <p className="flex items-center gap-1.5 text-[10.5px] font-medium leading-tight text-ink-2">
                      <Server className="h-3 w-3 shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
                      <span className="truncate">{connectionDisplayName(server, '未连接')}</span>
                    </p>
                    <p className="mt-0.5 truncate pl-[18px] font-mono text-[9.5px] leading-tight text-muted">
                      {server?.ldapUrl || '尚未连接目录'}
                    </p>
                  </div>
                </div>
                <MenuSeparator />
                <MenuItem icon={Settings} onSelect={() => navigate('/settings')}>
                  系统设置
                </MenuItem>
                <MenuItem icon={KeyRound} onSelect={() => navigate('/account')}>
                  修改密码
                </MenuItem>
                <MenuItem
                  icon={Unplug}
                  disabled={switching}
                  onSelect={() => void switchConnection()}
                >
                  切换 LDAP 连接
                </MenuItem>
                <MenuSeparator />
                <MenuItem icon={LogOut} danger disabled={loggingOut} onSelect={() => void handleLogout()}>
                  退出登录
                </MenuItem>
              </Menu>
            </div>
          </div>
        </header>

        {/* Page content */}
        <div className="app-container px-4 pb-20 pt-6 sm:px-7 sm:pt-8 xl:px-10 2xl:px-12">
          <Outlet />
        </div>
      </main>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
