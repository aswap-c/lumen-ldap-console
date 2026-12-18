import {
  Activity,
  Building2,
  Database,
  KeyRound,
  LogIn,
  Network,
  ShieldCheck,
  Shapes,
  UserRound,
  Users,
  UsersRound,
  FolderKanban,
  type LucideIcon,
} from 'lucide-react';

export type Tone = 'iris' | 'emerald' | 'amber' | 'sky' | 'violet' | 'rose' | 'slate';

/** Tinted square icon backgrounds used across tables, cards and audit rows. */
export const toneTile: Record<Tone, string> = {
  iris: 'bg-primary/10 text-primary',
  emerald: 'bg-success/10 text-success-ink',
  amber: 'bg-warning/10 text-warning-ink',
  sky: 'bg-accent/10 text-accent-ink',
  violet: 'bg-violet/10 text-violet-ink',
  rose: 'bg-danger/10 text-danger-ink',
  slate: 'bg-ink/[0.055] text-ink-2',
};

/** Tinted pills (category tags, status badges). */
export const tonePill: Record<Tone, string> = {
  iris: 'bg-primary/10 text-primary',
  emerald: 'bg-success/10 text-success-ink',
  amber: 'bg-warning/10 text-warning-ink',
  sky: 'bg-accent/10 text-accent-ink',
  violet: 'bg-violet/10 text-violet-ink',
  rose: 'bg-danger/10 text-danger-ink',
  slate: 'bg-ink/[0.06] text-ink-2',
};

export const toneText: Record<Tone, string> = {
  iris: 'text-primary',
  emerald: 'text-success-ink',
  amber: 'text-warning-ink',
  sky: 'text-accent-ink',
  violet: 'text-violet-ink',
  rose: 'text-danger-ink',
  slate: 'text-ink-2',
};

export const toneDot: Record<Tone, string> = {
  iris: 'bg-primary',
  emerald: 'bg-success',
  amber: 'bg-warning',
  sky: 'bg-accent',
  violet: 'bg-violet',
  rose: 'bg-danger',
  slate: 'bg-muted',
};

/** Solid chart colors, resolved from theme tokens so dark mode stays vivid. */
export const CHART_COLOR = {
  users: 'var(--primary)',
  groups: 'var(--success)',
  services: 'var(--warning)',
  departments: 'var(--accent)',
  violet: 'var(--violet)',
  rose: 'var(--rose)',
} as const;

/* ------------------------------------------------------------------ */
/*  Avatars                                                            */
/* ------------------------------------------------------------------ */

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #6366F1 0%, #4338CA 100%)', // iris
  'linear-gradient(135deg, #0EA5E9 0%, #0369A1 100%)', // sky
  'linear-gradient(135deg, #10B981 0%, #047857 100%)', // emerald
  'linear-gradient(135deg, #D97706 0%, #92400E 100%)', // amber
  'linear-gradient(135deg, #FB7185 0%, #BE123C 100%)', // rose
  'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)', // violet
];

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Deterministic soft gradient picked from the member's uid (or any seed). */
export function avatarGradient(seed: string): string {
  return AVATAR_GRADIENTS[hashString(seed || 'lumen') % AVATAR_GRADIENTS.length];
}

/* ------------------------------------------------------------------ */
/*  User groups                                                        */
/* ------------------------------------------------------------------ */

export const GROUP_CATEGORIES = ['团队', '权限', '项目', '未分类'] as const;

export const GROUP_CATEGORY_META: Record<string, { tone: Tone; icon: LucideIcon }> = {
  团队: { tone: 'iris', icon: UsersRound },
  权限: { tone: 'amber', icon: ShieldCheck },
  项目: { tone: 'sky', icon: FolderKanban },
  未分类: { tone: 'slate', icon: Shapes },
};

export function groupCategoryMeta(category?: string | null): { tone: Tone; icon: LucideIcon } {
  const key = (category ?? '').trim() || '未分类';
  return GROUP_CATEGORY_META[key] ?? { tone: 'slate', icon: Shapes };
}

/* ------------------------------------------------------------------ */
/*  Audit                                                              */
/* ------------------------------------------------------------------ */

export const AUDIT_CATEGORY_META: Record<string, { label: string; tone: Tone; icon: LucideIcon }> = {
  auth: { label: '认证', tone: 'sky', icon: LogIn },
  user: { label: '用户', tone: 'iris', icon: UserRound },
  group: { label: '用户组', tone: 'emerald', icon: UsersRound },
  service: { label: '服务账号', tone: 'amber', icon: KeyRound },
  ou: { label: '组织架构', tone: 'violet', icon: Network },
  system: { label: '系统', tone: 'slate', icon: Database },
};

export function auditCategoryMeta(category?: string | null): { label: string; tone: Tone; icon: LucideIcon } {
  return AUDIT_CATEGORY_META[category ?? ''] ?? { label: '系统', tone: 'slate', icon: Activity };
}

export const ACTION_LABELS: Record<string, string> = {
  'auth.login': '登录成功',
  'auth.logout': '退出登录',
  'auth.login_failed': '登录失败',
  'user.create': '创建用户',
  'user.update': '更新用户',
  'user.delete': '删除用户',
  'user.password.reset': '重置密码',
  'group.create': '创建用户组',
  'group.update': '更新用户组',
  'group.delete': '删除用户组',
  'service.create': '创建服务账号',
  'service.update': '更新服务账号',
  'service.delete': '删除服务账号',
  'service.password.reset': '重置服务凭据',
  'ou.create': '创建部门',
  'ou.update': '更新部门',
  'ou.delete': '删除部门',
  'system.export_ldif': '导出 LDIF',
  'system.export_audit': '导出审计日志',
};

export function auditActionLabel(event: { action?: string; actionLabel?: string }): string {
  if (event.actionLabel) return event.actionLabel;
  return ACTION_LABELS[event.action ?? ''] ?? event.action ?? '未知操作';
}

/* ------------------------------------------------------------------ */
/*  User status                                                        */
/* ------------------------------------------------------------------ */

export interface StatusMeta {
  key: 'active' | 'no-password' | 'locked';
  label: string;
  tone: Tone;
  dot: string;
}

export function userStatusMeta(user: {
  status?: string;
  hasPassword?: boolean;
  locked?: boolean;
}): StatusMeta {
  const key =
    user.status === 'locked' || user.locked
      ? 'locked'
      : user.status === 'no-password' || user.hasPassword === false
        ? 'no-password'
        : 'active';
  if (key === 'locked') {
    return { key, label: '已锁定', tone: 'rose', dot: 'bg-danger' };
  }
  if (key === 'no-password') {
    return { key, label: '未设密码', tone: 'slate', dot: 'bg-muted' };
  }
  return { key, label: '正常', tone: 'emerald', dot: 'bg-success' };
}

/* ------------------------------------------------------------------ */
/*  Organization                                                       */
/* ------------------------------------------------------------------ */

export function ouKindMeta(kind: string): { label: string; eyebrow: string; tone: Tone; icon: LucideIcon } {
  switch (kind) {
    case 'root':
      return { label: '目录根节点', eyebrow: 'ROOT', tone: 'iris', icon: Network };
    case 'users':
      return { label: '用户容器', eyebrow: 'SYSTEM CONTAINER', tone: 'iris', icon: Users };
    case 'groups':
      return { label: '用户组容器', eyebrow: 'SYSTEM CONTAINER', tone: 'emerald', icon: UsersRound };
    case 'services':
      return { label: '服务账号容器', eyebrow: 'SYSTEM CONTAINER', tone: 'amber', icon: KeyRound };
    case 'department':
      return { label: '部门', eyebrow: 'DEPARTMENT', tone: 'sky', icon: Building2 };
    default:
      return { label: '组织单元', eyebrow: 'ORGANIZATIONAL UNIT', tone: 'slate', icon: Network };
  }
}
