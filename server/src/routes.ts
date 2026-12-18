import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';
import { store, exportAuditCsv } from './audit.js';
import {
  AppError,
  badRequest,
  escapeFilter,
  notFound,
  parentDn,
  rdnValue,
  splitDn,
} from './errors.js';
import {
  connectionLabel,
  contextFromSession,
  defaultRequestContext,
  getConnectionDefaults,
  initialLoginContext,
} from './connection.js';
import { getConnectionLabel, runWithContext } from './context.js';
import type { Credentials } from './ldap.js';
import {
  changePasswordForSession,
  changePasswordSelf,
  checkLdapHealth,
  createGroup,
  createOu,
  createService,
  createUser,
  deleteGroup,
  deleteOu,
  deleteService,
  deleteUser,
  exportLdif,
  getGroup,
  getOrgTree,
  getOverview,
  getServerInfo,
  getService,
  getSystemInfo,
  getUser,
  listGroups,
  loginDirectoryUser,
  loginToDirectory,
  listServices,
  listUsers,
  resetServicePassword,
  resetUserPassword,
  searchDirectory,
  setUserLdapAdmin,
  updateGroup,
  updateOu,
  updateService,
  updateUser,
} from './ldap.js';
import {
  assertLoginAllowed,
  clearLoginFailures,
  clearSessionCookie,
  createSession,
  destroySession,
  destroySessionsForDn,
  getSessionFromRequest,
  recordLoginFailure,
  requireAuth,
  requireCsrf,
  setSessionCookie,
} from './session.js';
import type { AuditCategory, SessionData } from './types.js';

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

function route(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function clientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '') || 'unknown';
}

function credsOf(req: Request): Credentials {
  const session = req.session;
  if (!session) throw new AppError(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录');
  return { dn: session.dn, password: session.password };
}

function sessionUser(session: SessionData) {
  return {
    dn: session.dn,
    name: session.name,
    role: session.canAdmin ? 'LDAP 管理员' : '普通用户',
    initials: session.initials || 'AD',
    canAdmin: session.canAdmin,
    mustChangePassword: session.mustChangePassword,
    passwordExpired: session.passwordExpired,
    passwordExpiresAt: session.passwordExpiresAt,
  };
}

const FIELD_LABELS: Record<string, string> = {
  connection: '连接配置',
  name: '名称',
  url: '服务器地址',
  baseDn: 'Base DN',
  usersBaseDn: '用户容器',
  groupsBaseDn: '用户组容器',
  servicesBaseDn: '服务账号容器',
  tlsCaPem: 'TLS CA 证书',
  autoProvision: '自动创建容器',
  dn: '管理员 DN',
  password: '密码',
  uid: '用户名',
  cn: '名称',
  sn: '姓氏',
  givenName: '名字',
  mail: '邮箱',
  telephoneNumber: '手机号',
  mobile: '手机号',
  title: '职位',
  departmentDn: '部门',
  employeeNumber: '工号',
  description: '描述',
  category: '分类',
  members: '成员',
  ownerDn: '负责人',
  parentDn: '上级部门',
  q: '搜索词',
  page: '页码',
  pageSize: '每页数量',
  status: '状态',
  sort: '排序',
  generate: '生成方式',
  username: '用户名',
  currentPassword: '当前密码',
  newPassword: '新密码',
  enabled: '启用状态',
};

function parseWith<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  try {
    return schema.parse(data ?? {});
  } catch (error) {
    if (error instanceof ZodError) {
      const messages = error.issues.slice(0, 4).map((issue) => {
        const lastString = [...issue.path].reverse().find((part) => typeof part === 'string');
        const field = String(lastString ?? '');
        const label = FIELD_LABELS[field] ?? field;
        return label ? `${label}：${issue.message}` : issue.message;
      });
      throw badRequest(`请求参数校验失败（${messages.join('；')}）`, 'VALIDATION_ERROR', {
        issues: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      });
    }
    throw error;
  }
}

function paramDn(req: Request, name = 'dn'): string {
  const value = req.params[name];
  return typeof value === 'string' ? value : '';
}

function shanghaiStamp(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return formatted.replace(/[-: ]/g, '');
}

const safeQueryText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), '不能包含控制字符');

const noControlChars = (value: string) => !/[\u0000-\u001f\u007f]/.test(value);
const cleanInput = (max: number) =>
  z.string().max(max).refine(noControlChars, '不能包含控制字符');

const connectionSchema = z.object({
  name: cleanInput(64).optional(),
  url: cleanInput(512).optional(),
  baseDn: cleanInput(512).optional(),
  usersBaseDn: cleanInput(512).optional(),
  groupsBaseDn: cleanInput(512).optional(),
  servicesBaseDn: cleanInput(512).optional(),
  tlsCaPem: z.string().max(100000).refine((value) => !value.includes('\0'), '证书内容包含非法字符').optional(),
  autoProvision: z.boolean().optional(),
});

const loginSchema = z.object({
  dn: z.string().trim().min(1, '请输入管理员 DN').max(512).refine(noControlChars, '不能包含控制字符'),
  password: z.string().min(1, '请输入密码').max(256),
  connection: connectionSchema.optional(),
});

const userLoginSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(512).refine(noControlChars, '不能包含控制字符'),
  password: z.string().min(1, '请输入密码').max(256),
});

const selfPasswordSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名或完整 DN').max(512).refine(noControlChars, '不能包含控制字符'),
  currentPassword: z.string().min(1, '请输入当前密码').max(256),
  newPassword: z.string().min(1, '请输入新密码').max(128),
});

const sessionPasswordSchema = z.object({
  currentPassword: z.string().min(1, '请输入当前密码').max(256),
  newPassword: z.string().min(1, '请输入新密码').max(128),
});

const ldapAdminSchema = z.object({
  enabled: z.boolean(),
});

const createUserSchema = z.object({
  uid: z.string().trim().min(2).max(32),
  cn: z.string().trim().min(1).max(128),
  sn: z.string().trim().max(128).optional(),
  givenName: z.string().max(128).optional(),
  mail: z.string().max(254).optional(),
  telephoneNumber: z.string().max(64).optional(),
  mobile: z.string().max(64).optional(),
  title: z.string().max(128).optional(),
  departmentDn: z.string().max(512).optional(),
  employeeNumber: z.string().max(64).optional(),
  description: z.string().max(500).optional(),
  password: z.string().min(8, '密码至少需要 8 位').max(128),
});

const updateUserSchema = z.object({
  cn: z.string().max(128).optional(),
  sn: z.string().max(128).optional(),
  givenName: z.string().max(128).optional(),
  mail: z.string().max(254).optional(),
  telephoneNumber: z.string().max(64).optional(),
  mobile: z.string().max(64).optional(),
  title: z.string().max(128).optional(),
  departmentDn: z.string().max(512).optional(),
  employeeNumber: z.string().max(64).optional(),
  description: z.string().max(500).optional(),
});

const passwordResetSchema = z.object({
  password: z.string().max(128).optional(),
  generate: z.boolean().optional(),
});

const createGroupSchema = z.object({
  cn: z.string().trim().min(1, '请输入用户组名称').max(64),
  description: z.string().max(500).optional(),
  category: z.string().max(32).optional(),
  members: z.array(z.string().max(512)).default([]),
});

const updateGroupSchema = z.object({
  description: z.string().max(500).optional(),
  category: z.string().max(32).optional(),
  members: z.array(z.string().max(512)).optional(),
});

const createServiceSchema = z.object({
  cn: z.string().trim().min(2).max(32),
  description: z.string().max(500).optional(),
  ownerDn: z.string().max(512).optional().nullable(),
  password: z.string().max(128).optional(),
});

const updateServiceSchema = z.object({
  description: z.string().max(500).optional(),
  ownerDn: z.string().max(512).optional().nullable(),
});

const createOuSchema = z.object({
  name: z.string().trim().min(1, '请输入部门名称').max(64),
  parentDn: z.string().max(512).optional(),
  description: z.string().max(500).optional(),
});

const updateOuSchema = z.object({
  description: z.string().max(500).optional(),
});

const listUsersSchema = z.object({
  q: safeQueryText(100).optional(),
  departmentDn: z.string().max(512).optional(),
  groupDn: z.string().max(512).optional(),
  status: z.enum(['all', 'active', 'no-password', 'locked']).optional(),
  sort: z.enum(['name', 'uid', 'created']).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const listGroupsSchema = z.object({
  q: safeQueryText(100).optional(),
  category: safeQueryText(32).optional(),
});

const listServicesSchema = z.object({
  q: safeQueryText(100).optional(),
});

const auditQuerySchema = z.object({
  category: safeQueryText(32).optional(),
  q: safeQueryText(100).optional(),
  page: z.coerce.number().int().min(1).max(100000).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

const searchSchema = z.object({
  q: safeQueryText(100).optional(),
});

function userUpdateLabels(input: Record<string, unknown>): string[] {
  const mapping: Array<[string, string]> = [
    ['cn', '姓名'],
    ['sn', '姓氏'],
    ['givenName', '名字'],
    ['mail', '邮箱'],
    ['telephoneNumber', '手机号'],
    ['mobile', '手机号'],
    ['title', '职位'],
    ['description', '备注'],
    ['employeeNumber', '工号'],
    ['departmentDn', '部门'],
  ];
  return mapping.filter(([key]) => input[key] !== undefined).map(([, label]) => label);
}

function maskPrincipal(value: string): string {
  return value.trim().slice(0, 160);
}

function friendlyDnTarget(dn: string): string {
  const first = splitDn(dn)[0] ?? '';
  return rdnValue(first) || dn;
}

function compactBodyTarget(body: Record<string, unknown>): string {
  const name = typeof body.cn === 'string' ? body.cn.trim() : '';
  const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
  if (name && uid) return `${name} (${uid})`;
  if (name) return name;
  if (uid) return uid;
  if (typeof body.name === 'string' && body.name.trim()) return body.name.trim();
  return '';
}

/**
 * Record failed authenticated mutations (validation errors, constraint conflicts,
 * LDAP refusals, internal failures) so `stats.failures` and the audit trail tell
 * the whole story. Auth failures and CSRF rejections are handled separately.
 */
export function logFailedOperation(req: Request, error: unknown): void {
  if (!req.session) return;
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return;
  const rawPath = (req.originalUrl || req.url || '').split('?')[0] ?? '';
  const path = rawPath.replace(/^\/api/, '');
  if (path.startsWith('/auth/')) return;
  if (error instanceof AppError) {
    if (error.code === 'UNAUTHENTICATED' || error.code === 'RATE_LIMITED') return;
    if (error.code === 'FORBIDDEN' && /请求校验失败/.test(error.message)) return;
  }
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  const root = segments[0];
  const method = req.method;
  const dn = segments.length >= 2 ? (segments[1] ?? '') : '';
  const isPassword = segments[2] === 'password';
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  let action = '';
  let category: AuditCategory = 'system';
  let target = '';
  let targetDn = '';
  const targetLabel = compactBodyTarget(body);

  if (root === 'users') {
    category = 'user';
    if (segments.length === 1 && method === 'POST') {
      action = 'user.create';
      target = targetLabel || '新用户';
    } else if (segments.length === 2) {
      action = method === 'PATCH' ? 'user.update' : method === 'DELETE' ? 'user.delete' : '';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    } else if (segments.length === 3 && segments[2] === 'ldap-admin' && method === 'POST') {
      action = body.enabled === false ? 'user.ldap_admin.revoke' : 'user.ldap_admin.grant';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    } else if (segments.length === 3 && isPassword && method === 'POST') {
      action = 'user.password.reset';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    }
  } else if (root === 'groups') {
    category = 'group';
    if (segments.length === 1 && method === 'POST') {
      action = 'group.create';
      target = targetLabel || '新用户组';
    } else if (segments.length === 2) {
      action = method === 'PATCH' ? 'group.update' : method === 'DELETE' ? 'group.delete' : '';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    }
  } else if (root === 'services') {
    category = 'service';
    if (segments.length === 1 && method === 'POST') {
      action = 'service.create';
      target = targetLabel || '新服务账号';
    } else if (segments.length === 2) {
      action = method === 'PATCH' ? 'service.update' : method === 'DELETE' ? 'service.delete' : '';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    } else if (segments.length === 3 && isPassword && method === 'POST') {
      action = 'service.password.reset';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    }
  } else if (root === 'ous') {
    category = 'ou';
    if (segments.length === 1 && method === 'POST') {
      action = 'ou.create';
      target = targetLabel || '新部门';
    } else if (segments.length === 2) {
      action = method === 'PATCH' ? 'ou.update' : method === 'DELETE' ? 'ou.delete' : '';
      target = friendlyDnTarget(dn);
      targetDn = dn;
    }
  }
  if (!action) return;
  const message = error instanceof Error ? error.message : '未知错误';
  store.log({
    connection: connectionLabel(req.session.target),
    actor: req.session.dn,
    actorName: req.session.name,
    category,
    action,
    target: target || '未知对象',
    targetDn,
    result: 'failure',
    ip: clientIp(req),
    detail: `操作失败：${message}`.slice(0, 320),
  });
}

export const apiRouter = Router();

// ---------------------------------------------------------------------------
// Public endpoints
// ---------------------------------------------------------------------------

apiRouter.get(
  '/health',
  route(async (req, res) => {
    const session = getSessionFromRequest(req);
    const context = session ? contextFromSession(session) : defaultRequestContext();
    const ldap = await runWithContext(context, () => checkLdapHealth());
    res.json({
      data: {
        ok: true,
        service: 'lumen-ldap-console',
        ldap,
        time: new Date().toISOString(),
      },
    });
  }),
);

apiRouter.get('/auth/session', (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session) {
    const data = runWithContext(defaultRequestContext(), () => ({
      authenticated: false,
      server: getServerInfo(),
      defaults: getConnectionDefaults(),
    }));
    res.json({ data });
    return;
  }
  const data = runWithContext(contextFromSession(session), () => ({
    authenticated: true,
    user: sessionUser(session),
    csrfToken: session.csrf,
    server: getServerInfo(),
  }));
  res.json({ data });
});

apiRouter.post(
  '/auth/login',
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseWith(loginSchema, req.body);
    assertLoginAllowed(ip);
    const initialContext = initialLoginContext(body.connection, body.password);
    await runWithContext(initialContext, async () => {
      try {
        const logged = await loginToDirectory({
          dn: body.dn,
          password: body.password,
          connection: body.connection,
        });
        clearLoginFailures(ip);
        const session = createSession(
          ip,
          logged.dn,
          logged.name,
          logged.initials,
          body.password,
          logged.target,
          logged.discovered,
          {
            canAdmin: logged.canAdmin,
            mustChangePassword: logged.mustChangePassword,
            passwordExpired: logged.passwordExpired,
            passwordExpiresAt: logged.passwordExpiresAt,
          },
        );
        setSessionCookie(res, session);
        store.log({
          actor: logged.dn,
          actorName: logged.name,
          category: 'auth',
          action: 'auth.login',
          target: `管理员登录（${logged.target.name}）`,
          targetDn: logged.dn,
          result: 'success',
          ip,
          detail: `登录控制台 · ${connectionLabel(logged.target)}`,
        });
        res.json({
          data: {
            authenticated: true,
            user: sessionUser(session),
            csrfToken: session.csrf,
            server: getServerInfo(),
          },
        });
      } catch (error) {
        if (error instanceof AppError) {
          // Only credential failures contribute to brute-force throttling; URL /
          // Base DN / container mistakes should stay retryable (they are audited).
          if (error.code === 'UNAUTHENTICATED') recordLoginFailure(ip);
          store.log({
            actor: maskPrincipal(body.dn) || 'unknown',
            actorName: '未登录用户',
            category: 'auth',
            action: 'auth.login_failed',
            target: '管理员登录',
            result: 'failure',
            ip,
            detail: error.message,
          });
        }
        throw error;
      }
    });
  }),
);

apiRouter.post(
  '/auth/user-login',
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseWith(userLoginSchema, req.body);
    assertLoginAllowed(ip);
    await runWithContext(defaultRequestContext(), async () => {
      try {
        const logged = await loginDirectoryUser({ username: body.username, password: body.password });
        clearLoginFailures(ip);
        const session = createSession(
          ip,
          logged.dn,
          logged.name,
          logged.initials,
          body.password,
          logged.target,
          logged.discovered,
          {
            canAdmin: logged.canAdmin,
            mustChangePassword: logged.mustChangePassword,
            passwordExpired: logged.passwordExpired,
            passwordExpiresAt: logged.passwordExpiresAt,
          },
        );
        setSessionCookie(res, session);
        store.log({
          actor: logged.dn,
          actorName: logged.name,
          category: 'auth',
          action: 'auth.login',
          target: `用户自助登录（${logged.target.name}）`,
          targetDn: logged.dn,
          result: 'success',
          ip,
          detail: `用户登录 · ${connectionLabel(logged.target)}`,
        });
        res.json({
          data: {
            authenticated: true,
            user: sessionUser(session),
            csrfToken: session.csrf,
            server: getServerInfo(),
          },
        });
      } catch (error) {
        if (error instanceof AppError) {
          if (error.code === 'UNAUTHENTICATED') recordLoginFailure(ip);
          store.log({
            actor: maskPrincipal(body.username) || 'unknown',
            actorName: '未登录用户',
            category: 'auth',
            action: 'auth.login_failed',
            target: '用户自助登录',
            result: 'failure',
            ip,
            detail: error.message,
          });
        }
        throw error;
      }
    });
  }),
);

apiRouter.post(
  '/account/password',
  route(async (req, res) => {
    const ip = clientIp(req);
    const body = parseWith(selfPasswordSchema, req.body);
    assertLoginAllowed(ip);
    await runWithContext(defaultRequestContext(), async () => {
      try {
        const result = await changePasswordSelf({
          username: body.username,
          currentPassword: body.currentPassword,
          newPassword: body.newPassword,
        });
        clearLoginFailures(ip);
        store.log({
          actor: result.dn,
          actorName: result.cn,
          category: 'auth',
          action: 'auth.password.change',
          target: '自助修改密码',
          targetDn: result.dn,
          result: 'success',
          ip,
          detail: `用户 ${result.uid} 自助修改密码${result.passwordExpiresAt ? `；新密码有效期至 ${result.passwordExpiresAt}` : ''}`,
        });
        res.json({ data: { ok: true, ...result } });
      } catch (error) {
        if (error instanceof AppError) {
          if (error.code === 'INVALID_CREDENTIALS' || error.code === 'UNAUTHENTICATED') {
            recordLoginFailure(ip);
          }
          store.log({
            actor: maskPrincipal(body.username) || 'unknown',
            actorName: '未登录用户',
            category: 'auth',
            action: 'auth.password.change',
            target: '自助修改密码',
            result: 'failure',
            ip,
            detail: error.message,
          });
        }
        throw error;
      }
    });
  }),
);

// Everything below requires an authenticated session.
apiRouter.use(requireAuth);

// CSRF protection for all state-changing authenticated endpoints.
apiRouter.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  requireCsrf(req, res, next);
});

apiRouter.post(
  '/auth/logout',
  route(async (req, res) => {
    const session = req.session;
    const ip = clientIp(req);
    if (session) {
      destroySession(session.id);
      store.log({
        actor: session.dn,
        actorName: session.name,
        category: 'auth',
        action: 'auth.logout',
        target: '管理员退出',
        targetDn: session.dn,
        result: 'success',
        ip,
        detail: '退出控制台',
      });
    }
    clearSessionCookie(res);
    res.json({ data: { ok: true } });
  }),
);

// Self-service password change for the signed-in account. Allowed while a
// forced first-login/expired-password change is pending, and for non-admin
// self-service sessions; every other authenticated endpoint requires an admin.
apiRouter.post(
  '/auth/change-password',
  route(async (req, res) => {
    const session = req.session;
    if (!session) throw new AppError(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录');
    const body = parseWith(sessionPasswordSchema, req.body);
    const ip = clientIp(req);
    try {
      const result = await runWithContext(contextFromSession(session), () =>
        changePasswordForSession(session.dn, body.currentPassword, body.newPassword),
      );
      session.password = body.newPassword;
      session.mustChangePassword = result.mustChangePassword;
      session.passwordExpired = result.passwordExpired;
      session.passwordExpiresAt = result.passwordExpiresAt;
      destroySessionsForDn(session.dn, session.id);
      store.log({
        actor: session.dn,
        actorName: session.name,
        category: 'auth',
        action: 'auth.password.change',
        target: '修改本人密码',
        targetDn: session.dn,
        result: 'success',
        ip,
        detail: `用户 ${result.uid} 修改本人密码${result.passwordExpiresAt ? `；新密码有效期至 ${result.passwordExpiresAt}` : ''}`,
      });
      res.json({
        data: {
          authenticated: true,
          user: sessionUser(session),
          csrfToken: session.csrf,
          server: getServerInfo(),
          passwordChanged: true,
          ...result,
        },
      });
    } catch (error) {
      if (error instanceof AppError) {
        store.log({
          actor: session.dn,
          actorName: session.name,
          category: 'auth',
          action: 'auth.password.change',
          target: '修改本人密码',
          targetDn: session.dn,
          result: 'failure',
          ip,
          detail: error.message,
        });
      }
      throw error;
    }
  }),
);

// Everything beyond auth/logout/change-password is an administrative API.
apiRouter.use((req, res, next) => {
  const session = req.session;
  if (!session) {
    next(new AppError(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录'));
    return;
  }
  if (session.mustChangePassword || session.passwordExpired) {
    next(
      new AppError(403, 'PASSWORD_CHANGE_REQUIRED', '首次登录或密码已过期，请先修改密码', {
        next: '/account',
      }),
    );
    return;
  }
  if (!session.canAdmin) {
    next(new AppError(403, 'ADMIN_REQUIRED', '当前账号没有目录管理员权限，仅支持自助修改密码'));
    return;
  }
  next();
});

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

apiRouter.get(
  '/overview',
  route(async (req, res) => {
    const overview = await getOverview(credsOf(req));
    const connection = getConnectionLabel();
    res.json({
      data: {
        generatedAt: new Date().toISOString(),
        ...overview,
        recentAudit: store.recent(6, connection),
        activity: store.activity(7, connection),
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

apiRouter.get(
  '/users',
  route(async (req, res) => {
    const params = parseWith(listUsersSchema, req.query);
    const data = await listUsers(credsOf(req), params);
    res.json({ data });
  }),
);

apiRouter.post(
  '/users',
  route(async (req, res) => {
    const input = parseWith(createUserSchema, req.body);
    const user = await createUser(credsOf(req), input);
    const ip = clientIp(req);
    store.log({
      category: 'user',
      action: 'user.create',
      target: `${user.cn} (${user.uid})`,
      targetDn: user.dn,
      ip,
      detail: `创建用户 ${user.uid}，姓名 ${user.cn}，所属部门 ${user.department}`,
    });
    res.status(201).json({ data: { user } });
  }),
);

apiRouter.get(
  '/users/:dn',
  route(async (req, res) => {
    const user = await getUser(credsOf(req), paramDn(req));
    res.json({ data: { user } });
  }),
);

apiRouter.patch(
  '/users/:dn',
  route(async (req, res) => {
    const input = parseWith(updateUserSchema, req.body);
    const user = await updateUser(credsOf(req), paramDn(req), input);
    const labels = userUpdateLabels(input);
    store.log({
      category: 'user',
      action: 'user.update',
      target: `${user.cn} (${user.uid})`,
      targetDn: user.dn,
      ip: clientIp(req),
      detail: labels.length ? `更新用户 ${user.uid}：${labels.join('、')}` : `更新用户 ${user.uid}`,
    });
    res.json({ data: { user } });
  }),
);

apiRouter.delete(
  '/users/:dn',
  route(async (req, res) => {
    const deleted = await deleteUser(credsOf(req), paramDn(req));
    store.log({
      category: 'user',
      action: 'user.delete',
      target: `${deleted.cn} (${deleted.uid})`,
      targetDn: deleted.dn,
      ip: clientIp(req),
      detail: `删除用户 ${deleted.uid}，并从所有用户组中移除`,
    });
    res.json({ data: { ok: true } });
  }),
);

apiRouter.post(
  '/users/:dn/password',
  route(async (req, res) => {
    const input = parseWith(passwordResetSchema, req.body);
    const result = await resetUserPassword(credsOf(req), paramDn(req), input);
    const user = await getUser(credsOf(req), paramDn(req));
    const invalidated = destroySessionsForDn(user.dn);
    store.log({
      category: 'user',
      action: 'user.password.reset',
      target: `${user.cn} (${user.uid})`,
      targetDn: user.dn,
      ip: clientIp(req),
      detail: `重置用户 ${user.uid} 的密码（${result.generatedPassword ? '自动生成' : '自定义'}）${result.mustChangePassword ? '；首次登录需修改密码' : ''}`,
    });
    res.json({ data: { ...result, sessionsInvalidated: invalidated } });
  }),
);

apiRouter.post(
  '/users/:dn/ldap-admin',
  route(async (req, res) => {
    const input = parseWith(ldapAdminSchema, req.body);
    const requestDn = paramDn(req);
    const result = await setUserLdapAdmin(credsOf(req), requestDn, input.enabled);
    // Permission changes only take effect on the next login; discard active
    // sessions for the target so a revoked admin cannot keep an admin session.
    const invalidated = destroySessionsForDn(result.user.dn);
    const groupCn = rdnValue(splitDn(result.groupDn)[0] ?? '') || result.groupDn;
    store.log({
      category: 'user',
      action: input.enabled ? 'user.ldap_admin.grant' : 'user.ldap_admin.revoke',
      target: `${result.user.cn} (${result.user.uid})`,
      targetDn: result.user.dn,
      ip: clientIp(req),
      detail: `${input.enabled ? '授予' : '移除'} LDAP 管理员权限（用户组 ${groupCn}）${input.enabled ? '；下次登录生效' : ''}`,
    });
    res.json({
      data: {
        user: result.user,
        enabled: result.enabled,
        groupDn: result.groupDn,
        sessionsInvalidated: invalidated,
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

apiRouter.get(
  '/groups',
  route(async (req, res) => {
    const params = parseWith(listGroupsSchema, req.query);
    const data = await listGroups(credsOf(req), params);
    res.json({ data });
  }),
);

apiRouter.post(
  '/groups',
  route(async (req, res) => {
    const input = parseWith(createGroupSchema, req.body);
    const group = await createGroup(credsOf(req), input);
    store.log({
      category: 'group',
      action: 'group.create',
      target: `用户组 ${group.cn}`,
      targetDn: group.dn,
      ip: clientIp(req),
      detail: `创建用户组「${group.cn}」，分类 ${group.category}，初始成员 ${group.memberCount} 人`,
    });
    res.status(201).json({ data: { group } });
  }),
);

apiRouter.get(
  '/groups/:dn',
  route(async (req, res) => {
    const group = await getGroup(credsOf(req), paramDn(req));
    res.json({ data: { group } });
  }),
);

apiRouter.patch(
  '/groups/:dn',
  route(async (req, res) => {
    const input = parseWith(updateGroupSchema, req.body);
    const group = await updateGroup(credsOf(req), paramDn(req), input);
    const parts: string[] = [];
    if (input.description !== undefined) parts.push('描述');
    if (input.category !== undefined) parts.push('分类');
    if (input.members !== undefined) parts.push(`成员（现 ${group.memberCount} 人）`);
    store.log({
      category: 'group',
      action: 'group.update',
      target: `用户组 ${group.cn}`,
      targetDn: group.dn,
      ip: clientIp(req),
      detail: parts.length ? `更新用户组「${group.cn}」：${parts.join('、')}` : `更新用户组「${group.cn}」`,
    });
    res.json({ data: { group } });
  }),
);

apiRouter.delete(
  '/groups/:dn',
  route(async (req, res) => {
    const deleted = await deleteGroup(credsOf(req), paramDn(req));
    store.log({
      category: 'group',
      action: 'group.delete',
      target: `用户组 ${deleted.cn}`,
      targetDn: deleted.dn,
      ip: clientIp(req),
      detail: `删除用户组「${deleted.cn}」（不删除成员账户）`,
    });
    res.json({ data: { ok: true } });
  }),
);

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

apiRouter.get(
  '/services',
  route(async (req, res) => {
    const params = parseWith(listServicesSchema, req.query);
    const data = await listServices(credsOf(req), params);
    res.json({ data });
  }),
);

apiRouter.post(
  '/services',
  route(async (req, res) => {
    const input = parseWith(createServiceSchema, req.body);
    const result = await createService(credsOf(req), input);
    store.log({
      category: 'service',
      action: 'service.create',
      target: `服务账号 ${result.service.cn}`,
      targetDn: result.service.dn,
      ip: clientIp(req),
      detail: `创建服务账号 ${result.service.cn}${result.service.owner ? `，负责人 ${result.service.owner.cn}` : ''}（${result.generatedPassword ? '自动生成凭据' : '自定义凭据'}）`,
    });
    res.status(201).json({ data: result });
  }),
);

apiRouter.get(
  '/services/:dn',
  route(async (req, res) => {
    const service = await getService(credsOf(req), paramDn(req));
    res.json({ data: { service } });
  }),
);

apiRouter.patch(
  '/services/:dn',
  route(async (req, res) => {
    const input = parseWith(updateServiceSchema, req.body);
    const service = await updateService(credsOf(req), paramDn(req), input);
    const parts: string[] = [];
    if (input.description !== undefined) parts.push('用途描述');
    if (input.ownerDn !== undefined) parts.push('负责人');
    store.log({
      category: 'service',
      action: 'service.update',
      target: `服务账号 ${service.cn}`,
      targetDn: service.dn,
      ip: clientIp(req),
      detail: parts.length ? `更新服务账号 ${service.cn}：${parts.join('、')}` : `更新服务账号 ${service.cn}`,
    });
    res.json({ data: { service } });
  }),
);

apiRouter.post(
  '/services/:dn/password',
  route(async (req, res) => {
    const input = parseWith(passwordResetSchema, req.body);
    const result = await resetServicePassword(credsOf(req), paramDn(req), input);
    const service = await getService(credsOf(req), paramDn(req));
    store.log({
      category: 'service',
      action: 'service.password.reset',
      target: `服务账号 ${service.cn}`,
      targetDn: service.dn,
      ip: clientIp(req),
      detail: `重置服务账号 ${service.cn} 的凭据（${result.generatedPassword ? '自动生成' : '自定义'}）`,
    });
    res.json({ data: result });
  }),
);

apiRouter.delete(
  '/services/:dn',
  route(async (req, res) => {
    const deleted = await deleteService(credsOf(req), paramDn(req));
    store.log({
      category: 'service',
      action: 'service.delete',
      target: `服务账号 ${deleted.cn}`,
      targetDn: deleted.dn,
      ip: clientIp(req),
      detail: `删除服务账号 ${deleted.cn}，其旧凭据立即失效`,
    });
    res.json({ data: { ok: true } });
  }),
);

// ---------------------------------------------------------------------------
// Organization (OUs)
// ---------------------------------------------------------------------------

apiRouter.get(
  '/ous',
  route(async (req, res) => {
    const tree = await getOrgTree(credsOf(req));
    res.json({ data: tree });
  }),
);

apiRouter.post(
  '/ous',
  route(async (req, res) => {
    const input = parseWith(createOuSchema, req.body);
    const ou = await createOu(credsOf(req), input);
    store.log({
      category: 'ou',
      action: 'ou.create',
      target: `部门 ${ou.name}`,
      targetDn: ou.dn,
      ip: clientIp(req),
      detail: `创建部门「${ou.name}」${ou.description ? `：${ou.description}` : ''}`,
    });
    res.status(201).json({ data: { ou } });
  }),
);

apiRouter.patch(
  '/ous/:dn',
  route(async (req, res) => {
    const input = parseWith(updateOuSchema, req.body);
    const ou = await updateOu(credsOf(req), paramDn(req), input);
    store.log({
      category: 'ou',
      action: 'ou.update',
      target: `部门 ${ou.name}`,
      targetDn: ou.dn,
      ip: clientIp(req),
      detail: `更新部门「${ou.name}」的描述`,
    });
    res.json({ data: { ou } });
  }),
);

apiRouter.delete(
  '/ous/:dn',
  route(async (req, res) => {
    const deleted = await deleteOu(credsOf(req), paramDn(req));
    store.log({
      category: 'ou',
      action: 'ou.delete',
      target: `部门 ${deleted.name}`,
      targetDn: deleted.dn,
      ip: clientIp(req),
      detail: `删除空部门「${deleted.name}」`,
    });
    res.json({ data: { ok: true } });
  }),
);

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

apiRouter.get(
  '/search',
  route(async (req, res) => {
    const { q } = parseWith(searchSchema, req.query);
    const result = await searchDirectory(credsOf(req), q ?? '');
    res.json({ data: result });
  }),
);

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

apiRouter.get(
  '/audit',
  route(async (req, res) => {
    const query = parseWith(auditQuerySchema, req.query);
    res.json({ data: store.query(query) });
  }),
);

apiRouter.get(
  '/audit/export',
  route(async (req, res) => {
    const query = parseWith(auditQuerySchema, req.query);
    const { csv, count } = exportAuditCsv(query);
    store.log({
      category: 'system',
      action: 'system.export_audit',
      target: '审计日志 CSV',
      targetDn: req.session?.target.baseDn ?? '',
      ip: clientIp(req),
      detail: `导出审计记录 ${count} 条${query.category && query.category !== 'all' ? `（分类 ${query.category}）` : ''}`,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lumen-audit-${shanghaiStamp()}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(csv);
  }),
);

// ---------------------------------------------------------------------------
// Exports & system
// ---------------------------------------------------------------------------

apiRouter.get(
  '/export/ldif',
  route(async (req, res) => {
    const ldif = await exportLdif(credsOf(req));
    const baseDn = req.session?.target.baseDn ?? '';
    store.log({
      category: 'system',
      action: 'system.export_ldif',
      target: '目录 LDIF',
      targetDn: baseDn,
      ip: clientIp(req),
      detail: `导出 ${baseDn} 全部条目（含密码哈希）`,
    });
    res.setHeader('Content-Type', 'text/ldif; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ldap-export-${shanghaiStamp()}.ldif"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(ldif);
  }),
);

apiRouter.get(
  '/system',
  route(async (req, res) => {
    const data = await getSystemInfo(credsOf(req), store.count());
    res.json({ data });
  }),
);

// Explicit API 404 so unknown /api routes never fall through to SPA HTML.
apiRouter.use((req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `接口不存在：${req.method} ${req.originalUrl}`));
});
