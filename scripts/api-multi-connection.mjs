#!/usr/bin/env node
/**
 * Lumen LDAP Console — manual multi-connection integration test.
 *
 * Verifies that a console can connect to an arbitrary second LDAP directory,
 * auto-discover its Base DN, auto-provision missing containers, operate on it,
 * switch back to the default directory, and keep audit/export/session state
 * scoped to the active connection. Cleans up the entries it creates in the
 * alternate directory (but leaves the auto-created system containers).
 *
 * Usage:
 *   LUMEN_URL=http://127.0.0.1:18080 \
 *   MULTI_LDAP_URL=ldap://localhost:1389 \
 *   MULTI_LDAP_BASE_DN=dc=example,dc=com \
 *   MULTI_ADMIN_DN=cn=admin,dc=example,dc=com \
 *   MULTI_ADMIN_PASSWORD=admin123 \
 *   node scripts/api-multi-connection.mjs
 */

const CONSOLE = (process.env.LUMEN_URL || 'http://127.0.0.1:18080').replace(/\/$/, '');
const ALT_URL = process.env.MULTI_LDAP_URL || 'ldap://localhost:1389';
const ALT_BASE = (process.env.MULTI_LDAP_BASE_DN || 'dc=example,dc=com').trim();
const ALT_ADMIN = process.env.MULTI_ADMIN_DN || `cn=admin,${ALT_BASE}`;
const ALT_PASSWORD = process.env.MULTI_ADMIN_PASSWORD || 'admin123';
const ALT_NAME = process.env.MULTI_CONNECTION_NAME || 'Example 测试目录';
const DEFAULT_ADMIN = process.env.LUMEN_ADMIN_DN || 'cn=admin,dc=test,dc=org';
const DEFAULT_PASSWORD = process.env.LUMEN_ADMIN_PASSWORD || 'admin123';
const TS = Date.now().toString(36).slice(-5);

let cookie = '';
let csrf = '';
let pass = 0;
let fail = 0;
const failures = [];
const cleanup = { services: [], groups: [], users: [], ous: [] };

function check(name, ok, detail = '') {
  if (ok) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function request(method, path, body, { withCsrf = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (withCsrf && csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
  const response = await fetch(`${CONSOLE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const value of response.headers.getSetCookie?.() ?? []) {
    if (value.startsWith('lumen_sid=')) cookie = value.split(';')[0];
  }
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, json, text, headers: response.headers };
}

const data = (res) => res.json?.data;

async function login(body) {
  cookie = '';
  csrf = '';
  const res = await request('POST', '/api/auth/login', body, { withCsrf: false });
  if (res.status === 200) csrf = data(res)?.csrfToken ?? '';
  return res;
}

async function logout() {
  if (cookie) await request('POST', '/api/auth/logout').catch(() => {});
  cookie = '';
  csrf = '';
}

async function cleanupAlt() {
  for (const dn of cleanup.services.reverse()) await request('DELETE', `/api/services/${encodeURIComponent(dn)}`).catch(() => {});
  for (const dn of cleanup.groups.reverse()) await request('DELETE', `/api/groups/${encodeURIComponent(dn)}`).catch(() => {});
  for (const dn of cleanup.users.reverse()) await request('DELETE', `/api/users/${encodeURIComponent(dn)}`).catch(() => {});
  for (const dn of cleanup.ous.reverse()) await request('DELETE', `/api/ous/${encodeURIComponent(dn)}`).catch(() => {});
  cleanup.services = []; cleanup.groups = []; cleanup.users = []; cleanup.ous = [];
}

async function main() {
  console.log(`\nLumen 多连接集成测试 → ${CONSOLE}\n第二目录：${ALT_URL} · ${ALT_BASE}\n`);

  // ---- connect to the alternate directory with Base DN auto-discovery ----
  console.log('连接第二目录（自动探测 Base DN + 自动初始化容器）');
  let res = await login({
    dn: ALT_ADMIN,
    password: ALT_PASSWORD,
    connection: { name: ALT_NAME, url: ALT_URL, baseDn: '', autoProvision: true },
  });
  const altServer = data(res)?.server;
  check('手动连接第二目录成功', res.status === 200 && data(res)?.authenticated === true, JSON.stringify(res.json?.error));
  check('自动探测出第二目录 Base DN', altServer?.baseDn?.toLowerCase() === ALT_BASE.toLowerCase(), `actual=${altServer?.baseDn}`);
  check('连接名称/组织来自手动输入与 Base 条目', altServer?.connectionName === ALT_NAME && Boolean(altServer?.organization));
  check('第二目录不被误判为默认连接', altServer?.default === false && altServer?.ldapUrl?.includes('1389'));
  check('自动创建标准容器（ou=users / groups / services）', altServer?.usersBaseDn?.toLowerCase() === `ou=users,${ALT_BASE}`.toLowerCase() && altServer?.groupsBaseDn?.toLowerCase() === `ou=groups,${ALT_BASE}`.toLowerCase() && altServer?.servicesBaseDn?.toLowerCase() === `ou=services,${ALT_BASE}`.toLowerCase());
  check('第二目录产品信息可探测（非默认目标不冒充 OpenLDAP）', typeof altServer?.product === 'string' && altServer?.product.length > 0 && altServer?.protocol?.startsWith('LDAPv'));

  res = await request('GET', '/api/health');
  check('health 检测当前会话连接', res.status === 200 && data(res)?.ldap?.ok === true);
  res = await request('GET', '/api/auth/session');
  check('session 反映第二目录连接', data(res)?.server?.baseDn?.toLowerCase() === ALT_BASE.toLowerCase() && data(res)?.server?.connectionName === ALT_NAME);
  res = await request('GET', '/api/system');
  check('system 反映第二目录环境', data(res)?.server?.baseDn?.toLowerCase() === ALT_BASE.toLowerCase() && data(res)?.directory?.usersBaseDn?.toLowerCase() === `ou=users,${ALT_BASE}`.toLowerCase() && data(res)?.server?.online === true);

  // ---- CRUD on alternate directory ---------------------------------------
  console.log('\n第二目录数据操作');
  res = await request('GET', '/api/ous');
  const altTree = data(res);
  const usersBase = altTree?.usersBaseDn;
  const groupsBase = altTree?.groupsBaseDn;
  const servicesBase = altTree?.servicesBaseDn;

  res = await request('POST', '/api/ous', { name: `远程部-${TS}`, parentDn: usersBase, description: '第二目录测试部门' });
  let altOu = data(res)?.ou;
  if (altOu) cleanup.ous.push(altOu.dn);
  check('在第二目录创建部门', res.status === 201 && altOu?.dn?.toLowerCase().includes(ALT_BASE.toLowerCase()), JSON.stringify(res.json?.error));

  res = await request('POST', '/api/users', {
    uid: `alt${TS}`, cn: `远程用户${TS}`, sn: '远', mail: `alt${TS}@example.com`, password: 'AltUser@2026!', departmentDn: altOu?.dn,
  });
  let altUser = data(res)?.user;
  if (altUser) cleanup.users.push(altUser.dn);
  check('在第二目录创建用户', res.status === 201 && altUser?.uid === `alt${TS}`, JSON.stringify(res.json?.error));

  // A normal writable-less account on the second directory must not obtain a console session.
  {
    const savedCookie = cookie;
    const savedCsrf = csrf;
    cookie = '';
    csrf = '';
    const blocked = await request('POST', '/api/auth/login', {
      dn: altUser?.dn,
      password: 'AltUser@2026!',
      connection: { name: ALT_NAME, url: ALT_URL, baseDn: ALT_BASE, autoProvision: false },
    }, { withCsrf: false });
    check('第二目录普通用户被写权限校验拒绝', blocked.status === 403 && blocked.json?.error?.code === 'ADMIN_WRITE_REQUIRED', JSON.stringify(blocked.json?.error));
    check('被拒的普通用户不建立会话', !(blocked.headers.getSetCookie?.() ?? []).some((value) => value.startsWith('lumen_sid=') && !value.startsWith('lumen_sid=;')));
    cookie = savedCookie;
    csrf = savedCsrf;
  }

  res = await request('POST', '/api/groups', { cn: `远程组-${TS}`, description: '第二目录测试组', category: '项目', members: [altUser?.dn] });
  let altGroup = data(res)?.group;
  if (altGroup) cleanup.groups.push(altGroup.dn);
  check('在第二目录创建用户组', res.status === 201 && altGroup?.memberCount === 1, JSON.stringify(res.json?.error));

  res = await request('POST', '/api/services', { cn: `alt-svc-${TS}`, description: '第二目录服务账号', ownerDn: altUser?.dn });
  let altService = data(res)?.service;
  if (altService) cleanup.services.push(altService.dn);
  check('在第二目录创建服务账号', res.status === 201 && typeof data(res)?.generatedPassword === 'string', JSON.stringify(res.json?.error));

  res = await request('GET', '/api/export/ldif');
  const altLdif = res.text;
  check('LDIF 导出仅包含第二目录', res.status === 200 && altLdif.includes(`# Base DN: ${ALT_BASE}`) && altLdif.includes(`alt${TS}`) && !altLdif.includes('dc=test,dc=org'));

  res = await request('POST', '/api/users', { uid: 'x', cn: '', sn: '', password: '1' });
  check('第二目录失败写操作返回校验错误', res.status === 400);
  res = await request('GET', `/api/audit?q=${encodeURIComponent(ALT_NAME)}&pageSize=50`);
  const altAudit = data(res).items;
  check('第二目录审计带连接标识与失败记录', res.status === 200 && data(res).total > 0 && altAudit.every((e) => e.connection.includes(ALT_NAME)) && altAudit.some((e) => e.result === 'failure' && e.action === 'user.create'));
  const altWrites = altAudit.filter((e) => ['user.create', 'group.create', 'service.create', 'ou.create', 'system.export_ldif'].includes(e.action) && e.result === 'success');
  check('第二目录成功写/导出 actor 归属第二目录管理员', altWrites.length >= 5 && altWrites.every((e) => e.actor === ALT_ADMIN && e.actorName === 'admin'));
  const blockedLogin = altAudit.find((e) => e.action === 'auth.login_failed' && e.actor === altUser?.dn);
  check('被拒普通用户登录失败事件 actor 为尝试账号', Boolean(blockedLogin) && blockedLogin.actorName === '未登录用户');
  res = await request('GET', '/api/overview');
  check('第二目录概览的最近审计仅含当前连接', res.status === 200 && data(res).recentAudit.length > 0 && data(res).recentAudit.every((e) => e.connection.includes(ALT_NAME)));

  // ---- switch back to the default directory ------------------------------
  console.log('\n切换回默认目录（数据/导出/审计隔离）');
  await logout();
  res = await login({ dn: DEFAULT_ADMIN, password: DEFAULT_PASSWORD });
  const defaultServer = data(res)?.server;
  check('切回默认目录登录成功', res.status === 200 && data(res)?.authenticated === true, JSON.stringify(res.json?.error));
  check('默认连接字段恢复', defaultServer?.baseDn === 'dc=test,dc=org' && defaultServer?.default === true && defaultServer?.ldapUrl?.includes(':389'));

  res = await request('GET', '/api/users?pageSize=100');
  check('默认目录不包含第二目录用户', res.status === 200 && !data(res).items.some((u) => u.uid === `alt${TS}`));
  res = await request('GET', '/api/overview');
  check('概览按默认目录统计且在线', res.status === 200 && data(res)?.server?.baseDn === 'dc=test,dc=org' && data(res)?.server?.online === true);
  check('默认目录概览的最近审计不含第二目录', res.status === 200 && data(res).recentAudit.length > 0 && data(res).recentAudit.every((e) => !e.connection.includes(ALT_NAME)));
  res = await request('GET', '/api/export/ldif');
  check('默认目录 LDIF 不包含第二目录条目', res.status === 200 && res.text.includes('# Base DN: dc=test,dc=org') && !res.text.includes(`alt${TS}`));
  res = await request('GET', `/api/audit?q=${encodeURIComponent('Test Org')}&pageSize=50`);
  const defExport = data(res).items.find((e) => e.action === 'system.export_ldif' && e.connection.startsWith('Test Org ·'));
  check('默认目录导出 actor 归属默认管理员', Boolean(defExport) && defExport.actor === DEFAULT_ADMIN && defExport.actorName === '目录管理员');
  res = await request('GET', '/api/system');
  check('默认目录 system 不残留第二目录连接信息', data(res)?.server?.baseDn === 'dc=test,dc=org' && data(res)?.server?.ldapUrl?.includes(':389'));

  // ---- switch back to alt to clean up test entries -----------------------
  console.log('\n切换回第二目录并清理测试数据');
  await logout();
  res = await login({
    dn: ALT_ADMIN,
    password: ALT_PASSWORD,
    connection: { name: ALT_NAME, url: ALT_URL, baseDn: '', autoProvision: false },
  });
  check('再次连接第二目录（autoProvision=false 复用已建容器）', res.status === 200 && data(res)?.server?.baseDn?.toLowerCase() === ALT_BASE.toLowerCase(), JSON.stringify(res.json?.error));
  await cleanupAlt();
  res = await request('GET', `/api/users?q=${encodeURIComponent(`alt${TS}`)}`);
  check('第二目录测试用户已清理', res.status === 200 && data(res)?.total === 0);
  res = await request('GET', `/api/ous`);
  check('第二目录测试部门已清理', res.status === 200 && !data(res)?.tree?.some((n) => n.name === `远程部-${TS}`));
  await logout();
}

try {
  await main();
} catch (error) {
  console.error('\n✗ 测试异常终止：', error);
  fail += 1;
  failures.push(`uncaught: ${error.message}`);
} finally {
  if (cookie || csrf) {
    // Best-effort cleanup while still connected to the alternate directory.
    await cleanupAlt().catch(() => {});
    await logout().catch(() => {});
  }
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail > 0) {
  console.log('失败项：');
  for (const name of failures) console.log(`  - ${name}`);
  process.exitCode = 1;
}
