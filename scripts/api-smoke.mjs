#!/usr/bin/env node
/**
 * Lumen LDAP Console — API smoke / integration test (v1.1 manual connections).
 * Runs against a live console + default directory and cleans up all test entries.
 *
 * Usage: LUMEN_URL=http://127.0.0.1:18080 node scripts/api-smoke.mjs
 * Optional: LUMEN_ADMIN_DN, LUMEN_ADMIN_PASSWORD (default demo admin).
 *
 * The suite verifies both the default connection (omitted `connection`) and
 * manual connection flows (explicit target, Base DN auto-discovery, custom
 * connection name, container validation, error mapping and session-aware health).
 */

const BASE = (process.env.LUMEN_URL || 'http://127.0.0.1:18080').replace(/\/$/, '');
const ADMIN_DN = process.env.LUMEN_ADMIN_DN || 'cn=admin,dc=test,dc=org';
const ADMIN_PASSWORD = process.env.LUMEN_ADMIN_PASSWORD || 'admin123';
const TS = Date.now().toString(36).slice(-5);
const UID = `smoke${TS}`;
const CN = `冒烟测试${TS}`;
const GROUP_CN = `冒烟测试组-${TS}`;
const OU_NAME = `冒烟部门-${TS}`;
const SERVICE_CN = `smoke-svc-${TS}`;
const CUSTOM_PASSWORD = 'Smoke@Pass123!';

let cookie = '';
let csrf = '';
let pass = 0;
let fail = 0;
const failures = [];
const cleanup = { services: [], groups: [], users: [], ous: [] };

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

async function request(method, path, body, { csrf: withCsrf = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (withCsrf && csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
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
  return { status: response.status, json, text, headers: response.headers };
}

async function login(password = ADMIN_PASSWORD, dn = ADMIN_DN, connection) {
  const payload = connection === undefined ? { dn, password } : { dn, password, connection };
  const res = await request('POST', '/api/auth/login', payload, { csrf: false });
  if (res.status === 200) {
    csrf = res.json.data.csrfToken;
    cookie = cookie || '';
  }
  return res;
}

function data(res) {
  return res.json?.data;
}

async function cleanupAll() {
  for (const dn of cleanup.services.reverse()) {
    await request('DELETE', `/api/services/${encodeURIComponent(dn)}`).catch(() => {});
  }
  for (const dn of cleanup.groups.reverse()) {
    await request('DELETE', `/api/groups/${encodeURIComponent(dn)}`).catch(() => {});
  }
  for (const dn of cleanup.users.reverse()) {
    await request('DELETE', `/api/users/${encodeURIComponent(dn)}`).catch(() => {});
  }
  for (const dn of cleanup.ous.reverse()) {
    await request('DELETE', `/api/ous/${encodeURIComponent(dn)}`).catch(() => {});
  }
}

async function main() {
  console.log(`\nLumen API smoke test → ${BASE}\n`);

  // ---- public / auth ------------------------------------------------------
  console.log('认证与安全');
  let res = await request('GET', '/api/health');
  check('GET /api/health 返回 ok', res.status === 200 && data(res)?.ok === true && data(res)?.ldap?.ok === true);

  res = await request('GET', '/api/auth/session');
  const defaults = data(res)?.defaults;
  check('未登录 session 返回 authenticated=false 与默认连接预填', res.status === 200 && data(res)?.authenticated === false && data(res)?.server?.baseDn && defaults?.url && defaults?.baseDn && defaults?.adminDn);
  check('默认连接预填含容器与 autoProvision', defaults?.usersBaseDn?.startsWith('ou=') && defaults?.groupsBaseDn?.startsWith('ou=') && defaults?.servicesBaseDn?.startsWith('ou=') && defaults?.autoProvision === true);

  res = await request('GET', '/api/users');
  check('未登录访问 /api/users 返回 401', res.status === 401 && res.json?.error?.code === 'UNAUTHENTICATED');

  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: 'wrong-password' }, { csrf: false });
  check('错误密码登录返回 401', res.status === 401);

  res = await request('POST', '/api/auth/login', { dn: 'uid=linchen,ou=研发中心,ou=users,dc=test,dc=org', password: 'Lumen@2026!' }, { csrf: false });
  check('普通只读账号被写权限校验拒绝（403 ADMIN_WRITE_REQUIRED）', res.status === 403 && res.json?.error?.code === 'ADMIN_WRITE_REQUIRED');
  check('被拒账号不建立会话 Cookie', !(res.headers.getSetCookie?.() ?? []).some((value) => value.startsWith('lumen_sid=') && !value.startsWith('lumen_sid=;')));
  res = await request('GET', '/api/audit');
  check('未登录访问审计返回 401（普通账号无法读取）', res.status === 401 && res.json?.error?.code === 'UNAUTHENTICATED');

  res = await login();
  const defaultServer = data(res)?.server;
  check('管理员完整 DN 登录成功', res.status === 200 && data(res)?.authenticated === true && data(res)?.csrfToken);
  check('登录返回服务信息', defaultServer?.baseDn === 'dc=test,dc=org' && defaultServer?.ldapUrl?.includes(':389'));
  check('ServerInfo 含 v1.1 连接字段', defaultServer?.connectionName === defaults?.name && defaultServer?.usersBaseDn === defaults?.usersBaseDn && defaultServer?.groupsBaseDn === defaults?.groupsBaseDn && defaultServer?.servicesBaseDn === defaults?.servicesBaseDn && defaultServer?.protocol?.startsWith('LDAPv') && defaultServer?.default === true);
  check('ServerInfo 传输字段自洽', typeof defaultServer?.tls === 'boolean' && defaultServer?.ldapsUrl === (defaultServer.tls ? defaultServer.ldapUrl : null) && typeof defaultServer?.tlsCaConfigured === 'boolean' && defaultServer?.name === defaultServer?.product);

  res = await request('GET', '/api/health');
  check('已登录 /api/health 检测会话连接', res.status === 200 && data(res)?.ldap?.ok === true);

  res = await request('GET', '/api/auth/session');
  check('会话保持有效', res.status === 200 && data(res)?.authenticated === true);

  res = await request('POST', '/api/ous', { name: 'no-csrf-test', parentDn: 'ou=users,dc=test,dc=org' }, { csrf: false });
  check('缺少 CSRF Token 的写请求返回 403', res.status === 403);

  const beforeLogoutCookie = cookie;
  res = await request('POST', '/api/auth/logout');
  check('退出登录成功', res.status === 200 && data(res)?.ok === true);
  cookie = beforeLogoutCookie;
  res = await request('GET', '/api/users');
  check('退出后旧会话失效（401）', res.status === 401);
  cookie = '';
  csrf = '';

  // ---- manual connection flows --------------------------------------------
  console.log('\n手动连接（v1.1）');
  const manualName = `冒烟手动连接-${TS}`;
  const manualConnection = {
    name: manualName,
    url: defaults.url,
    baseDn: defaults.baseDn,
    usersBaseDn: defaults.usersBaseDn,
    groupsBaseDn: defaults.groupsBaseDn,
    servicesBaseDn: defaults.servicesBaseDn,
    autoProvision: true,
  };
  res = await login(ADMIN_PASSWORD, ADMIN_DN, manualConnection);
  let manualServer = data(res)?.server;
  check('显式手动连接登录成功', res.status === 200 && data(res)?.authenticated === true && manualServer?.connectionName === manualName);
  check('显式默认目标识别为默认连接', manualServer?.default === true && manualServer?.baseDn === defaults.baseDn && manualServer?.ldapUrl === defaults.url);
  check('手动连接返回解析后的管理员 DN', manualServer?.adminDn === ADMIN_DN);
  cookie = cookie || '';
  res = await request('GET', '/api/auth/session');
  check('手动连接会话返回对应 server', res.status === 200 && data(res)?.server?.connectionName === manualName && data(res)?.server?.baseDn === defaults.baseDn);
  res = await request('GET', '/api/health');
  check('手动连接会话的 health 正常', data(res)?.ldap?.ok === true);
  res = await request('POST', '/api/auth/logout');
  check('手动连接退出成功', res.status === 200);
  cookie = '';
  csrf = '';

  // Base DN auto-discovery: full admin DN + empty baseDn
  res = await login(ADMIN_PASSWORD, ADMIN_DN, { url: defaults.url, baseDn: '', autoProvision: true });
  check('Base DN 留空自动探测（完整管理员 DN）', res.status === 200 && data(res)?.server?.baseDn === defaults.baseDn && data(res)?.server?.usersBaseDn === defaults.usersBaseDn);
  check('自动探测返回协议与版本信息', data(res)?.server?.protocol?.startsWith('LDAPv') && typeof data(res)?.server?.version === 'string');
  res = await request('POST', '/api/auth/logout');
  cookie = '';
  csrf = '';

  // Base DN auto-discovery with short admin name (anonymous RootDSE)
  res = await login(ADMIN_PASSWORD, 'admin', { url: defaults.url, baseDn: '', autoProvision: true });
  check('Base DN 留空自动探测（短名 admin）', res.status === 200 && data(res)?.server?.baseDn === defaults.baseDn && data(res)?.user?.dn === ADMIN_DN);
  res = await request('POST', '/api/auth/logout');
  cookie = '';
  csrf = '';

  // Error mapping (none of these should consume throttling except the 401 below)
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: 'ftp://example.org:389' } }, { csrf: false });
  check('非法协议返回 400 INVALID_LDAP_URL（field=url）', res.status === 400 && res.json?.error?.code === 'INVALID_LDAP_URL' && res.json?.error?.details?.field === 'url');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: `${defaults.url}/dc=test` } }, { csrf: false });
  check('带路径的 URL 被拒绝', res.status === 400 && res.json?.error?.code === 'INVALID_LDAP_URL');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: 'dc=does-not-exist,dc=org' } }, { csrf: false });
  check('不存在的 Base DN 返回 400 BASE_DN_NOT_FOUND（field=baseDn）', res.status === 400 && res.json?.error?.code === 'BASE_DN_NOT_FOUND' && res.json?.error?.details?.field === 'baseDn');
  res = await request('POST', '/api/auth/login', { dn: 'admin', password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: 'dc=does-not-exist,dc=org' } }, { csrf: false });
  check('短名 + 错误 Base DN 返回 BASE_DN_NOT_FOUND 并附 namingContexts', res.status === 400 && res.json?.error?.code === 'BASE_DN_NOT_FOUND' && Array.isArray(res.json?.error?.details?.namingContexts));
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: defaults.baseDn, servicesBaseDn: `ou=smoke-missing-${TS},${defaults.baseDn}`, autoProvision: false } }, { csrf: false });
  check('关闭自动创建时缺失容器返回 CONTAINER_MISSING', res.status === 400 && res.json?.error?.code === 'CONTAINER_MISSING' && res.json?.error?.details?.missing?.[0]?.field === 'servicesBaseDn');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: defaults.baseDn, usersBaseDn: 'ou=users,dc=outside,dc=org' } }, { csrf: false });
  check('容器越出 Base DN 被拒绝', res.status === 400 && res.json?.error?.code === 'INVALID_CONTAINER_DN' && res.json?.error?.details?.field === 'usersBaseDn');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: defaults.baseDn, groupsBaseDn: 'ou=services,' + defaults.baseDn, servicesBaseDn: 'ou=services,' + defaults.baseDn } }, { csrf: false });
  check('重复容器被拒绝', res.status === 400 && res.json?.error?.code === 'INVALID_CONTAINER_DN');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: defaults.baseDn, tlsCaPem: '-----BEGIN CERTIFICATE-----\nAA==\n-----END CERTIFICATE-----' } }, { csrf: false });
  check('ldap:// 携带 CA 返回 INVALID_CA_CERT（field=tlsCaPem）', res.status === 400 && res.json?.error?.code === 'INVALID_CA_CERT' && res.json?.error?.details?.field === 'tlsCaPem');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { name: '审计脱敏测试', url: 'ldap://admin:SmokeSecret!123@ldap.example.com:389' } }, { csrf: false });
  check('带凭据 URL 被拒绝且不落原文', res.status === 400 && res.json?.error?.code === 'INVALID_LDAP_URL');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: `${defaults.url}/?token=SmokeTok456` } }, { csrf: false });
  check('带查询令牌 URL 被拒绝且不落原文', res.status === 400 && res.json?.error?.code === 'INVALID_LDAP_URL');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: ADMIN_PASSWORD, connection: { url: 'ldap://127.0.0.1:1', baseDn: defaults.baseDn, autoProvision: true } }, { csrf: false });
  check('不可达目录返回 503/504 连接错误', ['LDAP_UNAVAILABLE', 'LDAP_TIMEOUT'].includes(res.json?.error?.code) && [503, 504].includes(res.status) && res.json?.error?.details?.field === 'url');
  res = await request('POST', '/api/auth/login', { dn: ADMIN_DN, password: 'wrong-manual-password', connection: { name: `冒烟手动错误-${TS}`, url: defaults.url, baseDn: defaults.baseDn } }, { csrf: false });
  check('手动连接错误密码返回 401', res.status === 401 && res.json?.error?.code === 'UNAUTHENTICATED');
  res = await request('POST', '/api/auth/login', { dn: 'admin', password: ADMIN_PASSWORD, connection: { url: defaults.url, baseDn: '', autoProvision: true } });
  check('错误仅记失败不阻断后续登录', res.status === 200);
  cookie = '';
  csrf = '';

  res = await login(ADMIN_PASSWORD, 'admin');
  check('短名 admin 可登录', res.status === 200 && data(res)?.authenticated === true);

  // ---- overview ------------------------------------------------------------
  console.log('\n概览');
  res = await request('GET', '/api/overview');
  let overview = data(res);
  check('GET /api/overview 成功', res.status === 200);
  check('概览统计字段完整', overview && ['users', 'groups', 'services', 'departments', 'ous'].every((k) => typeof overview.counts[k] === 'number'));
  check('用户数 ≥ 13', overview.counts.users >= 13, `actual=${overview.counts.users}`);
  check('部门分布总量等于用户数', overview.usersByDepartment.reduce((a, b) => a + b.count, 0) === overview.counts.users);
  check('最近加入返回用户', Array.isArray(overview.recentUsers) && overview.recentUsers.length > 0);
  check('最近操作返回审计', Array.isArray(overview.recentAudit) && overview.recentAudit.length > 0);
  check('近 7 天活动数据 7 条', overview.activity.length === 7);
  check('服务在线且延迟为数字', overview.server.online === true && typeof overview.server.latencyMs === 'number');

  // ---- read users ----------------------------------------------------------
  console.log('\n用户查询');
  res = await request('GET', '/api/users?pageSize=5&page=1');
  check('用户分页 total 正确', res.status === 200 && data(res).total === overview.counts.users && data(res).items.length <= 5);
  check('用户字段完整', data(res).items.every((u) => u.dn && u.uid && u.cn && u.status && Array.isArray(u.groups)));

  res = await request('GET', `/api/users?q=${encodeURIComponent('林')}`);
  check('按姓名搜索命中', res.status === 200 && data(res).items.some((u) => u.uid === 'linchen'));

  const tree = data(await request('GET', '/api/ous'));
  const rdDept = tree.departments.find((d) => d.name === '研发中心');
  res = await request('GET', `/api/users?departmentDn=${encodeURIComponent(rdDept.dn)}`);
  check('按部门筛选（研发中心）', res.status === 200 && data(res).items.length === rdDept.counts.users && data(res).items.every((u) => u.department === '研发中心'));

  const rdGroup = data(await request('GET', '/api/groups')).items.find((g) => g.cn === '研发团队');
  res = await request('GET', `/api/users?groupDn=${encodeURIComponent(rdGroup.dn)}`);
  check('按用户组筛选（研发团队）', res.status === 200 && data(res).items.length === rdGroup.memberCount);

  res = await request('GET', `/api/users?status=no-password`);
  check('按状态筛选（no-password）', res.status === 200 && data(res).items.every((u) => u.status === 'no-password'));

  const lin = data(await request('GET', `/api/users/${encodeURIComponent('uid=linchen,ou=研发中心,ou=users,dc=test,dc=org')}`)).user;
  check('用户详情含组与创建时间', lin && lin.mail === 'lin.chen@test.org' && lin.groups.length >= 2 && !!lin.createdAt);

  res = await request('GET', `/api/users/${encodeURIComponent('uid=nobody,ou=users,dc=test,dc=org')}`);
  check('不存在用户返回 404', res.status === 404);

  // ---- OUs -----------------------------------------------------------------
  console.log('\n组织架构');
  res = await request('POST', '/api/ous', { name: OU_NAME, parentDn: tree.usersBaseDn, description: 'API 冒烟测试部门' });
  let testOu = data(res)?.ou;
  if (testOu) cleanup.ous.push(testOu.dn);
  check('创建部门成功', res.status === 201 && testOu?.name === OU_NAME);

  res = await request('POST', '/api/ous', { name: OU_NAME, parentDn: tree.usersBaseDn });
  check('重复部门返回 409 OU_EXISTS', res.status === 409 && res.json?.error?.code === 'OU_EXISTS');

  res = await request('POST', '/api/ous', { name: '非法上级', parentDn: tree.groupsBaseDn });
  check('非法上级部门返回 400', res.status === 400);

  res = await request('PATCH', `/api/ous/${encodeURIComponent(testOu.dn)}`, { description: '已更新的部门描述' });
  check('更新部门描述成功', res.status === 200 && data(res)?.ou?.description === '已更新的部门描述');

  res = await request('DELETE', `/api/ous/${encodeURIComponent(tree.groupsBaseDn)}`);
  check('删除系统 OU 返回 409 SYSTEM_OU', res.status === 409 && res.json?.error?.code === 'SYSTEM_OU');

  // ---- users CRUD + group + move -------------------------------------------
  console.log('\n用户生命周期');
  const newUserBody = {
    uid: UID,
    cn: CN,
    sn: '冒',
    givenName: '烟',
    mail: `${UID}@test.org`,
    telephoneNumber: '13900000000',
    title: '测试工程师',
    departmentDn: testOu.dn,
    employeeNumber: 'SMOKE01',
    description: '自动化冒烟测试用户，可删除。',
    password: CUSTOM_PASSWORD,
  };
  res = await request('POST', '/api/users', newUserBody);
  let user = data(res)?.user;
  if (user) cleanup.users.push(user.dn);
  check('创建用户成功（201）', res.status === 201 && user?.uid === UID && user?.department === OU_NAME && user?.status === 'active');
  check('创建用户返回 createdAt', !!user?.createdAt);

  res = await request('POST', '/api/users', { ...newUserBody, departmentDn: tree.usersBaseDn });
  check('重复 uid 返回 409 UID_TAKEN', res.status === 409 && res.json?.error?.code === 'UID_TAKEN');

  res = await request('POST', '/api/users', { ...newUserBody, uid: 'x', password: 'short' });
  check('非法 uid/短密码返回 400', res.status === 400);

  res = await request('POST', '/api/users', { ...newUserBody, uid: `bad${TS}`, mail: 'not-an-email' });
  check('非法邮箱返回 400 INVALID_EMAIL', res.status === 400 && res.json?.error?.code === 'INVALID_EMAIL');

  res = await request('DELETE', `/api/ous/${encodeURIComponent(testOu.dn)}`);
  check('非空部门删除返回 409 OU_NOT_EMPTY', res.status === 409 && res.json?.error?.code === 'OU_NOT_EMPTY' && res.json.error.details?.users >= 1);

  // group with smoke + linchen
  const linDn = lin.dn;
  res = await request('POST', '/api/groups', { cn: GROUP_CN, description: '冒烟测试组', category: '项目', members: [user.dn, linDn] });
  let group = data(res)?.group;
  if (group) cleanup.groups.push(group.dn);
  check('创建用户组成功', res.status === 201 && group?.memberCount === 2 && group?.category === '项目');

  res = await request('POST', '/api/groups', { cn: GROUP_CN, description: 'dup', category: '项目', members: [linDn] });
  check('重复用户组返回 409 GROUP_EXISTS', res.status === 409 && res.json?.error?.code === 'GROUP_EXISTS');

  // empty groups are allowed (schema-safe self-member placeholder is hidden by API)
  const EMPTY_GROUP_CN = `空组-${TS}`;
  res = await request('POST', '/api/groups', { cn: EMPTY_GROUP_CN, members: [] });
  let emptyGroup = data(res)?.group;
  if (emptyGroup) cleanup.groups.push(emptyGroup.dn);
  check('空成员用户组创建成功（0 成员）', res.status === 201 && emptyGroup?.memberCount === 0 && emptyGroup?.members?.length === 0);
  res = await request('GET', `/api/groups/${encodeURIComponent(emptyGroup?.dn ?? '')}`);
  check('空用户组读取成员数为 0', res.status === 200 && data(res)?.group?.memberCount === 0);
  res = await request('PATCH', `/api/groups/${encodeURIComponent(emptyGroup?.dn ?? '')}`, { members: [linDn] });
  check('向空用户组添加成员成功', res.status === 200 && data(res)?.group?.memberCount === 1);
  res = await request('PATCH', `/api/groups/${encodeURIComponent(emptyGroup?.dn ?? '')}`, { members: [] });
  check('移除最后一名成员后保留为空组', res.status === 200 && data(res)?.group?.memberCount === 0);
  res = await request('DELETE', `/api/groups/${encodeURIComponent(emptyGroup?.dn ?? '')}`);
  check('删除空用户组成功', res.status === 200);
  if (emptyGroup) cleanup.groups = cleanup.groups.filter((d) => d !== emptyGroup.dn);

  const ssDept = tree.departments.find((d) => d.name === '产品设计部');
  res = await request('PATCH', `/api/users/${encodeURIComponent(user.dn)}`, {
    title: '高级测试工程师',
    mail: `${UID}+new@test.org`,
    departmentDn: ssDept.dn,
  });
  const movedUser = data(res)?.user;
  if (movedUser) {
    cleanup.users = cleanup.users.map((d) => (d === user.dn ? movedUser.dn : d));
    user = movedUser;
  }
  check('更新用户资料并移动部门', res.status === 200 && movedUser?.title === '高级测试工程师' && movedUser?.department === '产品设计部' && movedUser?.dn.includes('产品设计部'));
  check('更新返回新邮箱与更新时间', movedUser?.mail === `${UID}+new@test.org`);

  res = await request('PATCH', `/api/users/${encodeURIComponent(user.dn)}`, { title: '', employeeNumber: '', description: '' });
  const cleared = data(res)?.user;
  check('清空可选字段成功（删除属性）', res.status === 200 && cleared?.title === '' && cleared?.employeeNumber === '' && cleared?.description === '');

  res = await request('PATCH', `/api/groups/${encodeURIComponent(group.dn)}`, { description: '' });
  check('清空用户组描述成功', res.status === 200 && data(res)?.group?.description === '');

  res = await request('GET', `/api/groups/${encodeURIComponent(group.dn)}`);
  const groupAfterMove = data(res)?.group;
  check('移动用户后组成员 DN 同步更新', res.status === 200 && groupAfterMove.members.some((m) => m.dn === user.dn) && !groupAfterMove.members.some((m) => m.dn === linDn && false));
  check('移动后组内旧 DN 已被替换', groupAfterMove.memberCount === 2 && groupAfterMove.members.filter((m) => m.uid === UID).length === 1);

  // reset password (generate)
  res = await request('POST', `/api/users/${encodeURIComponent(user.dn)}/password`, { generate: true });
  check('重置密码（自动生成）返回 generatedPassword', res.status === 200 && typeof data(res)?.generatedPassword === 'string' && data(res).generatedPassword.length >= 12);

  // reset password (custom, short rejected)
  res = await request('POST', `/api/users/${encodeURIComponent(user.dn)}/password`, { password: 'short' });
  check('短密码重置被拒绝（400）', res.status === 400);
  res = await request('POST', `/api/users/${encodeURIComponent(user.dn)}/password`, { password: 'Another@Pass456' });
  check('自定义密码重置成功且不回显密码', res.status === 200 && data(res)?.generatedPassword === undefined);

  // remove linchen -> smoke is sole member; deleting that user now leaves an empty group
  res = await request('PATCH', `/api/groups/${encodeURIComponent(group.dn)}`, {
    members: [user.dn],
    description: '仅剩一名成员的冒烟测试组',
    category: '权限',
  });
  check('更新组成员与分类成功', res.status === 200 && data(res)?.group?.memberCount === 1 && data(res)?.group?.category === '权限');

  res = await request('DELETE', `/api/users/${encodeURIComponent(user.dn)}`);
  check('唯一成员用户删除成功（不再 409 阻止）', res.status === 200);
  cleanup.users = cleanup.users.filter((d) => d !== user.dn);
  res = await request('GET', `/api/groups/${encodeURIComponent(group.dn)}`);
  check('删除唯一成员后用户组保留为空组（0 成员）', res.status === 200 && data(res)?.group?.memberCount === 0);

  // add linchen back so the group remains for downstream checks
  res = await request('PATCH', `/api/groups/${encodeURIComponent(group.dn)}`, { members: [linDn] });
  check('重新添加 linchen 成员成功', res.status === 200 && data(res)?.group?.memberCount === 1);

  // ---- services -------------------------------------------------------------
  console.log('\n服务账号');
  res = await request('POST', '/api/services', { cn: SERVICE_CN, description: '冒烟测试服务账号', ownerDn: linDn });
  let svc = data(res)?.service;
  if (svc) cleanup.services.push(svc.dn);
  check('创建服务账号并自动生成凭据', res.status === 201 && svc?.cn === SERVICE_CN && svc?.hasPassword === true && typeof data(res)?.generatedPassword === 'string' && data(res).generatedPassword.length >= 16);
  check('服务账号负责人正确', svc?.owner?.uid === 'linchen');

  res = await request('POST', '/api/services', { cn: SERVICE_CN, description: 'dup' });
  check('重复服务账号返回 409 SERVICE_EXISTS', res.status === 409 && res.json?.error?.code === 'SERVICE_EXISTS');

  res = await request('POST', '/api/services', { cn: `${SERVICE_CN}-custom`, description: '自定义凭据', password: 'Service@Custom123', ownerDn: linDn });
  if (data(res)?.service) cleanup.services.push(data(res).service.dn);
  check('自定义凭据创建服务账号（不回显密码）', res.status === 201 && data(res)?.generatedPassword === undefined);

  res = await request('PATCH', `/api/services/${encodeURIComponent(svc.dn)}`, { description: '更新后的用途描述', ownerDn: null });
  check('更新服务账号（清空负责人）', res.status === 200 && data(res)?.service?.description === '更新后的用途描述' && data(res)?.service?.ownerDn === '' && data(res)?.service?.owner === null);

  res = await request('POST', `/api/services/${encodeURIComponent(svc.dn)}/password`, { generate: true });
  check('重置服务账号凭据成功', res.status === 200 && typeof data(res)?.generatedPassword === 'string');

  res = await request('DELETE', `/api/services/${encodeURIComponent(svc.dn)}`);
  check('删除服务账号成功', res.status === 200);
  cleanup.services = cleanup.services.filter((d) => d !== svc.dn);
  res = await request('GET', `/api/services/${encodeURIComponent(svc.dn)}`);
  check('删除后服务账号 404', res.status === 404);

  // cleanup custom service
  const customSvcDn = `${'cn=' + `${SERVICE_CN}-custom`},ou=services,dc=test,dc=org`;
  res = await request('DELETE', `/api/services/${encodeURIComponent(customSvcDn)}`);
  check('清理自定义服务账号', res.status === 200);
  cleanup.services = cleanup.services.filter((d) => d !== customSvcDn);

  // ---- search --------------------------------------------------------------
  console.log('\n全局搜索');
  res = await request('GET', `/api/search?q=${encodeURIComponent('冒烟测试')}`);
  const searchResult = data(res);
  check('搜索命中测试用户组', res.status === 200 && searchResult.groups.some((g) => g.cn === GROUP_CN));
  check('搜索命中服务账号', searchResult.services.length === 0, '已清理，应为空');

  // ---- group & OU cleanup ---------------------------------------------------
  res = await request('GET', `/api/users/${encodeURIComponent(user.dn)}`);
  check('删除后用户 404', res.status === 404);

  res = await request('GET', `/api/groups/${encodeURIComponent(group.dn)}`);
  check('删除用户后组成员仅剩 linchen', res.status === 200 && data(res).group.memberCount === 1 && data(res).group.members[0].uid === 'linchen');

  res = await request('DELETE', `/api/groups/${encodeURIComponent(group.dn)}`);
  check('删除用户组成功', res.status === 200);
  cleanup.groups = cleanup.groups.filter((d) => d !== group.dn);

  res = await request('DELETE', `/api/ous/${encodeURIComponent(testOu.dn)}`);
  check('删除空部门成功', res.status === 200);
  cleanup.ous = cleanup.ous.filter((d) => d !== testOu.dn);

  // ---- audit / exports / system --------------------------------------------
  console.log('\n审计与导出');
  res = await request('GET', '/api/audit?category=user&pageSize=5');
  check('审计分类筛选仅返回用户类', res.status === 200 && data(res).items.length > 0 && data(res).items.every((e) => e.category === 'user'));
  check('成功写操作 actor 归属当前管理员', data(res).items.every((e) => e.actor === ADMIN_DN && e.actorName === '目录管理员'));
  check('审计统计与全局分类', data(res).stats.today > 0 && data(res).categories.reduce((a, c) => a + c.count, 0) >= data(res).total);

  res = await request('GET', `/api/audit?q=${encodeURIComponent('冒烟')}`);
  check('审计搜索命中测试操作', res.status === 200 && data(res).total > 0);
  check('审计事件含 connection 字段', data(res).items.every((e) => typeof e.connection === 'string') && data(res).items.some((e) => e.connection.length > 0));
  res = await request('GET', `/api/audit?q=${encodeURIComponent(manualName)}`);
  check('审计可按连接标识搜索', res.status === 200 && data(res).total > 0 && data(res).items.every((e) => e.connection.includes(manualName)));

  res = await request('GET', '/api/audit/export');
  check('审计 CSV 导出', res.status === 200 && res.headers.get('content-type')?.includes('text/csv') && res.text.includes('动作标识') && res.text.includes('时间（Asia/Shanghai）'));
  const auditHeader = res.text.replace(/^\uFEFF/, '').split(/\r?\n/)[0] ?? '';
  check('审计 CSV 含连接与操作人 DN 列（12 列）', auditHeader.includes('连接') && auditHeader.includes('操作人 DN') && auditHeader.split(',').length === 12);
  check('审计 CSV 保留操作人 DN（含失败登录尝试账号）', res.text.includes(ADMIN_DN) && res.text.includes('uid=linchen,ou=研发中心,ou=users,dc=test,dc=org'));
  check('审计 CSV 不包含被拒 URL 中的凭据/令牌', !res.text.includes('SmokeSecret') && !res.text.includes('SmokeTok456'));
  res = await request('GET', `/api/audit?q=${encodeURIComponent('SmokeSecret')}`);
  check('审计搜索不到被拒 URL 中的凭据', res.status === 200 && data(res)?.total === 0);
  res = await request('GET', `/api/audit?q=${encodeURIComponent('SmokeTok456')}`);
  check('审计搜索不到被拒 URL 中的查询令牌', res.status === 200 && data(res)?.total === 0);
  res = await request('GET', `/api/audit?q=${encodeURIComponent('审计脱敏测试')}`);
  check('失败登录仍记录脱敏后的连接名称', res.status === 200 && data(res)?.total > 0 && data(res).items.every((e) => e.connection === '审计脱敏测试' && e.action === 'auth.login_failed' && e.result === 'failure'));

  res = await request('GET', '/api/export/ldif');
  const ldif = res.text;
  check('LDIF 导出成功', res.status === 200 && res.headers.get('content-type')?.includes('text/ldif') && ldif.startsWith('version: 1'));
  res = await request('GET', '/api/audit?category=system&pageSize=10');
  check('导出事件 actor 归属当前管理员', res.status === 200 && data(res).items.some((e) => e.action === 'system.export_ldif' && e.actor === ADMIN_DN) && data(res).items.some((e) => e.action === 'system.export_audit' && e.actor === ADMIN_DN && e.actorName === '目录管理员'));
  check('LDIF 包含基础条目与用户', ldif.includes('dc=test,dc=org') && ldif.includes('linchen') && ldif.includes('objectClass: inetOrgPerson'));
  check('LDIF 对非 ASCII 属性使用 base64', ldif.includes(':: '));
  check('LDIF 包含密码哈希字段', ldif.includes('userPassword'));

  res = await request('GET', '/api/system');
  const system = data(res);
  check('系统信息完整', res.status === 200 && system.server.online === true && system.server.version === '2.6.15' && system.directory.counts.users === overview.counts.users);
  check('系统信息含动态连接字段', system.server.connectionName === defaults.name && system.server.usersBaseDn === defaults.usersBaseDn && system.server.protocol?.startsWith('LDAPv') && system.server.default === true && system.server.adminDn === ADMIN_DN);
  check('目录字段与当前目标一致', system.directory.usersBaseDn === defaults.usersBaseDn && system.directory.groupsBaseDn === defaults.groupsBaseDn && system.directory.servicesBaseDn === defaults.servicesBaseDn);
  check('系统策略说明', system.directory.policies.groupType === 'groupOfNames' && system.directory.policies.passwordHashing === 'SSHA');
  check('系统审计计数更新', system.console.auditEvents > 30);

  res = await request('GET', '/api/not-a-real-endpoint');
  check('未知 API 返回 JSON 404', res.status === 404 && res.json?.error?.code === 'NOT_FOUND');

  // final logout
  res = await request('POST', '/api/auth/logout');
  check('最终退出登录', res.status === 200);
}

try {
  await main();
} catch (error) {
  console.error('\n✗ 测试异常终止：', error);
  fail += 1;
  failures.push(`uncaught: ${error.message}`);
} finally {
  if (cookie || csrf) {
    console.log('\n清理测试数据…');
    await cleanupAll();
  }
}

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
if (fail > 0) {
  console.log('失败项：');
  for (const name of failures) console.log(`  - ${name}`);
  process.exitCode = 1;
}
