#!/usr/bin/env node
/**
 * Lumen LDAP Console — v1.2 password policy & delegated LDAP admin integration test.
 * Runs against a live console + directory with the Lumen policy schema, ACL and
 * optional service account configured (see docs/ADMIN-GUIDE or README §密码策略).
 * Creates and removes its own temporary user; never resets existing staff.
 *
 * Usage:
 *   LUMEN_URL=http://127.0.0.1:8888 \
 *   LUMEN_ADMIN_DN=cn=admin,dc=test,dc=org \
 *   LUMEN_ADMIN_PASSWORD='...' node scripts/api-password-policy.mjs
 *
 * Optional: LUMEN_ADMIN_GROUP (default ldap-admins).
 */

const BASE = (process.env.LUMEN_URL || 'http://127.0.0.1:18080').replace(/\/$/, '');
const ADMIN_DN = process.env.LUMEN_ADMIN_DN || '';
const ADMIN_PASSWORD = process.env.LUMEN_ADMIN_PASSWORD || '';
const ADMIN_GROUP = process.env.LUMEN_ADMIN_GROUP || 'ldap-admins';
const TEST_DEPARTMENT_DN = (process.env.LUMEN_TEST_DEPARTMENT_DN || '').trim();
const TS = Date.now().toString(36).slice(-5);
const UID = `policytest${TS}`;
const CN = `策略测试${TS}`;
const P0 = 'Temp@12345';
const P1 = 'Changed@12345';
const P2 = 'Public@12345';

let cookie = '';
let csrf = '';
let pass = 0;
let fail = 0;
const failures = [];
let userDn = '';
let userCreated = false;

function check(name, condition, detail = '') {
  if (condition) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function request(method, path, body, { auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && cookie) headers.Cookie = cookie;
  if (auth && csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const value of response.headers.getSetCookie?.() ?? []) {
    if (value.startsWith('lumen_sid=')) cookie = value.split(';')[0];
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json, text };
}

function data(res) {
  return res.json?.data;
}

async function loginAdmin() {
  const res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD }, { auth: false });
  if (res.status !== 200) throw new Error(`管理员登录失败: ${res.status} ${res.json?.error?.message ?? res.text}`);
  csrf = data(res).csrfToken;
  return res;
}

async function loginUser(username, password) {
  const res = await request('POST', '/api/auth/user-login', { username, password }, { auth: false });
  if (res.status === 200) {
    cookie = cookie || '';
    csrf = data(res).csrfToken;
  }
  return res;
}

async function main() {
  if (!ADMIN_DN || !ADMIN_PASSWORD) {
    throw new Error('请设置 LUMEN_ADMIN_DN / LUMEN_ADMIN_PASSWORD');
  }
  console.log(`\nLumen v1.2 密码策略与委托管理员测试 (${BASE})\n`);

  let res = await loginAdmin();
  const adminUser = data(res).user;
  check('管理员登录并返回 canAdmin', res.status === 200 && adminUser?.canAdmin === true && adminUser?.role === 'LDAP 管理员');
  check('服务端公开策略参数', data(res).server?.passwordMaxAgeDays >= 1 && data(res).server?.passwordMinLength >= 8 && data(res).server?.ldapAdminGroup === ADMIN_GROUP);

  // Create temp user
  res = await request('POST', '/api/users', {
    uid: UID,
    cn: CN,
    sn: '测',
    givenName: '试',
    mail: `${UID}@example.com`,
    title: 'QA 测试',
    ...(TEST_DEPARTMENT_DN ? { departmentDn: TEST_DEPARTMENT_DN } : {}),
    password: P0,
  });
  userCreated = res.status === 201;
  userDn = data(res)?.user?.dn ?? '';
  check('创建用户返回 mustChangePassword=true 与有效期', userCreated && data(res).user.mustChangePassword === true && Boolean(data(res).user.passwordExpiresAt) && data(res).user.passwordExpired === false, `status=${res.status} ${res.json?.error?.message ?? ''}`);
  check('新建用户默认非 LDAP 管理员', data(res)?.user?.ldapAdmin === false);

  // Admin-mode login must be rejected until first change (ordinary user no write)
  res = await request('POST', '/api/auth/login', { dn: userDn, password: P0 }, { auth: false });
  check('首次登录默认密码无法进入管理台', res.status === 403 && ['PASSWORD_CHANGE_REQUIRED', 'ADMIN_WRITE_REQUIRED'].includes(res.json?.error?.code), `status=${res.status} code=${res.json?.error?.code}`);

  // Self-service login: forced change
  res = await loginUser(UID, P0);
  check('自助登录成功并标记必须改密', res.status === 200 && data(res).user.mustChangePassword === true && data(res).user.canAdmin === false && data(res).user.role === '普通用户');
  res = await request('GET', '/api/overview');
  check('未改密前管理接口被拦截', res.status === 403 && res.json?.error?.code === 'PASSWORD_CHANGE_REQUIRED', `status=${res.status} code=${res.json?.error?.code}`);

  // Wrong current password must fail
  res = await request('POST', '/api/auth/change-password', { currentPassword: 'Wrong@12345', newPassword: P1 });
  check('错误当前密码不能改密', res.status === 401, `status=${res.status}`);

  // Session change succeeds and clears force flag
  res = await request('POST', '/api/auth/change-password', { currentPassword: P0, newPassword: P1 });
  check('登录态自助改密成功并清除强制改密', res.status === 200 && data(res).user.mustChangePassword === false && data(res).user.passwordExpired === false && Boolean(data(res).user.passwordExpiresAt));
  csrf = data(res)?.csrfToken ?? csrf;
  res = await request('GET', '/api/overview');
  check('改密后普通用户仍无管理权限', res.status === 403 && res.json?.error?.code === 'ADMIN_REQUIRED', `status=${res.status} code=${res.json?.error?.code}`);

  // Old password rejected; new works
  res = await loginUser(UID, P0);
  check('旧密码登录被拒绝', res.status === 401);
  res = await loginUser(UID, P1);
  check('新密码自助登录成功', res.status === 200 && data(res).user.mustChangePassword === false && data(res).user.canAdmin === false);

  // Admin reset -> forced change + session invalidation
  cookie = '';
  csrf = '';
  await loginAdmin();
  res = await request('POST', `/api/users/${encodeURIComponent(userDn)}/password`, { password: P0 });
  check('管理员重置密码后标记首次改密并失效旧会话', res.status === 200 && data(res)?.mustChangePassword === true && data(res)?.sessionsInvalidated >= 1, `status=${res.status} mustChange=${data(res)?.mustChangePassword} invalidated=${data(res)?.sessionsInvalidated}`);

  // Public self-service password change by username
  res = await request('POST', '/api/account/password', { username: UID, currentPassword: P0, newPassword: P2 }, { auth: false });
  check('公开自助改密接口（用户名+当前密码）成功', res.status === 200 && data(res)?.policyApplied === true && Boolean(data(res)?.passwordExpiresAt));
  res = await request('POST', '/api/account/password', { username: UID, currentPassword: P0, newPassword: 'Again@12345' }, { auth: false });
  check('公开接口拒绝已失效默认密码', res.status === 401 && res.json?.error?.code === 'INVALID_CREDENTIALS');

  // Delegate LDAP admin grant
  cookie = '';
  csrf = '';
  await loginAdmin();
  res = await request('POST', `/api/users/${encodeURIComponent(userDn)}/ldap-admin`, { enabled: true });
  check('授予 LDAP 管理员权限成功', res.status === 200 && data(res)?.enabled === true && data(res)?.user?.ldapAdmin === true && data(res)?.user?.groups?.some((g) => g.cn === ADMIN_GROUP), `status=${res.status} ${res.json?.error?.message ?? ''}`);

  // Admin-mode login for delegate + full management access. Use the short
  // username: delegated admins should sign in from /login with just their uid,
  // including users located in department OUs (resolved via the service account).
  cookie = '';
  csrf = '';
  res = await request('POST', '/api/auth/login', { dn: UID, password: P2 }, { auth: false });
  check('委托管理员可通过用户名（短名）从管理员入口登录', res.status === 200 && data(res)?.user?.canAdmin === true && data(res)?.user?.role === 'LDAP 管理员', `status=${res.status} ${res.json?.error?.message ?? ''} ${res.json?.error?.details?.field ?? ''}`);
  csrf = data(res)?.csrfToken ?? '';
  res = await request('GET', '/api/overview');
  check('委托管理员可访问管理接口', res.status === 200 && typeof data(res)?.counts?.users === 'number');
  res = await request('POST', `/api/users/${encodeURIComponent(userDn)}/ldap-admin`, { enabled: false });
  check('委托管理员不能移除自身权限', res.status === 400 && res.json?.error?.code === 'SELF_DEMOTE', `status=${res.status} code=${res.json?.error?.code}`);

  // Admin revokes -> delegate session invalidated and loses access
  cookie = '';
  csrf = '';
  await loginAdmin();
  res = await request('POST', `/api/users/${encodeURIComponent(userDn)}/ldap-admin`, { enabled: false });
  check('移除 LDAP 管理员权限成功', res.status === 200 && data(res)?.enabled === false && data(res)?.user?.ldapAdmin === false && data(res)?.sessionsInvalidated >= 1);
  res = await loginUser(UID, P2);
  check('移除后自助登录恢复为普通用户', res.status === 200 && data(res).user.canAdmin === false && data(res).user.role === '普通用户');

  // Protected admin group cannot be deleted
  cookie = '';
  csrf = '';
  await loginAdmin();
  res = await request('DELETE', `/api/groups/${encodeURIComponent(`cn=${ADMIN_GROUP},ou=groups,dc=test,dc=org`)}`);
  check('受保护的 LDAP 管理员组不可删除', res.status === 400 && res.json?.error?.code === 'ADMIN_GROUP_PROTECTED', `status=${res.status} code=${res.json?.error?.code}`);

  // Cleanup
  cookie = '';
  csrf = '';
  await loginAdmin();
  res = await request('DELETE', `/api/users/${encodeURIComponent(userDn)}`);
  check('清理临时用户', res.status === 200);
  userCreated = false;
}

try {
  await main();
} catch (error) {
  console.error('\n✗ 测试异常终止：', error);
  fail += 1;
  failures.push(`uncaught: ${error.message}`);
} finally {
  if (userCreated && userDn) {
    try {
      cookie = '';
      csrf = '';
      await loginAdmin();
      await request('DELETE', `/api/users/${encodeURIComponent(userDn)}`);
    } catch {}
  }
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail > 0) {
  console.log('失败项：');
  for (const name of failures) console.log(`  - ${name}`);
  process.exitCode = 1;
}
