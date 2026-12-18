import {
  KeyRound,
  LayoutDashboard,
  Network,
  ScrollText,
  Settings,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Short description used by the command palette. */
  description: string;
  group: 'workspace' | 'directory' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: '概览', icon: LayoutDashboard, description: '目录实时概览与最近动态', group: 'workspace' },
  { to: '/users', label: '用户', icon: Users, description: '管理目录成员与所属用户组', group: 'directory' },
  { to: '/groups', label: '用户组', icon: UsersRound, description: '用组来组织团队与访问权限', group: 'directory' },
  { to: '/services', label: '服务账号', icon: KeyRound, description: '供应用与自动化任务绑定的账号', group: 'directory' },
  { to: '/organization', label: '组织架构', icon: Network, description: '浏览目录树与部门结构', group: 'directory' },
  { to: '/audit', label: '操作审计', icon: ScrollText, description: '查看登录与目录变更记录', group: 'system' },
  { to: '/settings', label: '系统设置', icon: Settings, description: '查看 LDAP 连接、安全与关于信息', group: 'system' },
];

export const NAV_GROUPS: { key: NavItem['group']; label: string }[] = [
  { key: 'workspace', label: '工作台' },
  { key: 'directory', label: '目录' },
  { key: 'system', label: '系统' },
];

export function isNavActive(pathname: string, to: string): boolean {
  if (to === '/') return pathname === '/';
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function breadcrumbFor(pathname: string): { section: string; title: string } | null {
  const match = NAV_ITEMS.find((item) => isNavActive(pathname, item.to));
  if (!match) return null;
  const section =
    match.group === 'workspace' ? '工作台' : match.group === 'directory' ? '目录' : '系统';
  return { section, title: match.label };
}

/** Only allow same-origin internal paths as post-login redirect targets. */
export function safeFromPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/';
  if (raw === '/login' || raw.startsWith('/login?') || raw.startsWith('/login/')) return '/';
  return raw;
}
