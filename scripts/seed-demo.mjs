#!/usr/bin/env node
/**
 * Lumen LDAP Console — demo data seeder.
 *
 * Uses the public HTTP API so every operation is validated and recorded in the audit trail.
 * Idempotent: existing departments / users / groups / services are reused or skipped.
 *
 * Usage:
 *   node scripts/seed-demo.mjs                 # seed (default http://127.0.0.1:18080)
 *   node scripts/seed-demo.mjs --reset         # remove demo entries, then seed fresh
 *   node scripts/seed-demo.mjs --clear-demo    # remove demo entries only
 *
 * Env: LUMEN_URL, LUMEN_ADMIN_DN, LUMEN_ADMIN_PASSWORD, DEMO_USER_PASSWORD
 * Optional manual-connection target (otherwise the console's default connection):
 *   LUMEN_LDAP_URL, LUMEN_LDAP_BASE_DN, LUMEN_LDAP_USERS_BASE_DN,
 *   LUMEN_LDAP_GROUPS_BASE_DN, LUMEN_LDAP_SERVICES_BASE_DN,
 *   LUMEN_CONNECTION_NAME, LUMEN_AUTO_PROVISION=false
 */

const BASE = (process.env.LUMEN_URL || 'http://127.0.0.1:18080').replace(/\/$/, '');
const ADMIN_DN = process.env.LUMEN_ADMIN_DN || 'cn=admin,dc=test,dc=org';
const ADMIN_PASSWORD = process.env.LUMEN_ADMIN_PASSWORD || 'admin123';
const CONNECTION = {};
for (const [envKey, field] of [
  ['LUMEN_LDAP_URL', 'url'],
  ['LUMEN_LDAP_BASE_DN', 'baseDn'],
  ['LUMEN_LDAP_USERS_BASE_DN', 'usersBaseDn'],
  ['LUMEN_LDAP_GROUPS_BASE_DN', 'groupsBaseDn'],
  ['LUMEN_LDAP_SERVICES_BASE_DN', 'servicesBaseDn'],
  ['LUMEN_CONNECTION_NAME', 'name'],
]) {
  const value = process.env[envKey]?.trim();
  if (value) CONNECTION[field] = value;
}
if (process.env.LUMEN_AUTO_PROVISION === 'false') CONNECTION.autoProvision = false;
const LOGIN_PAYLOAD = {
  dn: ADMIN_DN,
  password: ADMIN_PASSWORD,
  ...(Object.keys(CONNECTION).length ? { connection: CONNECTION } : {}),
};
const USER_PASSWORD = process.env.DEMO_USER_PASSWORD || 'Lumen@2026!';
const args = new Set(process.argv.slice(2));
const DO_CLEAR = args.has('--reset') || args.has('--clear-demo');
const DO_SEED = !args.has('--clear-demo');

const DEPARTMENTS = [
  { name: '研发中心', description: '平台研发、架构演进与工程效能' },
  { name: '产品设计部', description: '产品规划、交互与视觉体验设计' },
  { name: '运维保障部', description: '基础设施、SRE 与安全合规' },
  { name: '市场运营部', description: '品牌增长、内容与用户运营' },
];

const USERS = [
  { uid: 'linchen', cn: '林辰', sn: '林', givenName: '辰', mail: 'lin.chen@test.org', phone: '13800010001', title: '研发总监', dept: '研发中心', employeeNo: 'T0001', description: '负责研发中心整体技术规划与架构评审。' },
  { uid: 'suwan', cn: '苏晚', sn: '苏', givenName: '晚', mail: 'su.wan@test.org', phone: '13800010002', title: '前端工程师', dept: '研发中心', employeeNo: 'T0002', description: '负责管理台与门户前端。' },
  { uid: 'zhouyi', cn: '周一', sn: '周', givenName: '一', mail: 'zhou.yi@test.org', phone: '13800010003', title: '后端工程师', dept: '研发中心', employeeNo: 'T0003', description: '负责目录服务与认证网关。' },
  { uid: 'hexi', cn: '何夕', sn: '何', givenName: '夕', mail: 'he.xi@test.org', phone: '13800010004', title: '平台架构师', dept: '研发中心', employeeNo: 'T0004', description: '负责统一身份与权限体系演进。' },
  { uid: 'shenqing', cn: '沈清', sn: '沈', givenName: '清', mail: 'shen.qing@test.org', phone: '13800010005', title: '产品经理', dept: '产品设计部', employeeNo: 'T0005', description: '负责运维产品线规划。' },
  { uid: 'guyan', cn: '顾言', sn: '顾', givenName: '言', mail: 'gu.yan@test.org', phone: '13800010006', title: '交互设计师', dept: '产品设计部', employeeNo: 'T0006', description: '负责管理端交互与可用性研究。' },
  { uid: 'xiaoman', cn: '夏满', sn: '夏', givenName: '满', mail: 'xia.man@test.org', phone: '13800010007', title: '视觉设计师', dept: '产品设计部', employeeNo: 'T0007', description: '负责品牌视觉与设计系统。' },
  { uid: 'qinlan', cn: '秦岚', sn: '秦', givenName: '岚', mail: 'qin.lan@test.org', phone: '13800010008', title: '运维负责人', dept: '运维保障部', employeeNo: 'T0008', description: '负责基础设施稳定性与应急响应。' },
  { uid: 'tangyu', cn: '唐宇', sn: '唐', givenName: '宇', mail: 'tang.yu@test.org', phone: '13800010009', title: 'SRE 工程师', dept: '运维保障部', employeeNo: 'T0009', description: '负责监控告警与自动化运维。' },
  { uid: 'luohe', cn: '罗河', sn: '罗', givenName: '河', mail: 'luo.he@test.org', phone: '13800010010', title: '安全工程师', dept: '运维保障部', employeeNo: 'T0010', description: '负责身份安全与合规审计。' },
  { uid: 'baiqing', cn: '白晴', sn: '白', givenName: '晴', mail: 'bai.qing@test.org', phone: '13800010011', title: '市场经理', dept: '市场运营部', employeeNo: 'T0011', description: '负责品牌传播与市场活动。' },
  { uid: 'jiangyu', cn: '江屿', sn: '江', givenName: '屿', mail: 'jiang.yu@test.org', phone: '13800010012', title: '运营专员', dept: '市场运营部', employeeNo: 'T0012', description: '负责用户增长与活动运营。' },
  { uid: 'yunshu', cn: '云舒', sn: '云', givenName: '舒', mail: 'yun.shu@test.org', phone: '13800010013', title: '内容运营', dept: '市场运营部', employeeNo: 'T0013', description: '负责技术内容与社区运营。' },
];

const GROUPS = [
  { cn: '研发团队', description: '负责平台研发与架构演进，拥有代码仓库与 CI 权限。', category: '团队', members: ['linchen', 'suwan', 'zhouyi', 'hexi'] },
  { cn: '产品设计团队', description: '负责产品规划、交互与视觉设计。', category: '团队', members: ['shenqing', 'guyan', 'xiaoman'] },
  { cn: '运维保障团队', description: '负责基础设施、监控告警与安全合规。', category: '团队', members: ['qinlan', 'tangyu', 'luohe'] },
  { cn: '市场运营团队', description: '负责品牌增长、内容与用户运营。', category: '团队', members: ['baiqing', 'jiangyu', 'yunshu'] },
  { cn: 'VPN 访问', description: '允许拨入内网 VPN 的成员，按季度复核。', category: '权限', members: ['linchen', 'shenqing', 'qinlan', 'tangyu'] },
  { cn: '目录管理员', description: '拥有目录管理权限的成员，仅限运维与平台负责人。', category: '权限', members: ['linchen', 'qinlan'] },
  { cn: 'GitLab 开发者', description: '代码仓库开发者权限，可创建分支与合并请求。', category: '权限', members: ['linchen', 'suwan', 'zhouyi', 'hexi'] },
];

const SERVICES = [
  { cn: 'jenkins-bind', description: 'Jenkins CI 持续集成流水线的 LDAP 绑定账号，用于同步用户与用户组。', owner: 'linchen' },
  { cn: 'gitlab-sync', description: 'GitLab 用户同步服务账号，定时将目录成员与用户组同步到 GitLab。', owner: 'qinlan' },
  { cn: 'monitor-probe', description: '监控探针只读绑定账号，用于目录可用性与延迟探测。', owner: 'tangyu' },
];

let cookie = '';
let csrf = '';
const generatedCredentials = [];

function log(message) {
  console.log(message);
}

async function rawRequest(method, path, body, { withCsrf = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (withCsrf && csrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookies = response.headers.getSetCookie?.() ?? [];
  for (const value of setCookies) {
    if (value.startsWith('lumen_sid=')) {
      cookie = value.split(';')[0];
    }
  }
  const text = await response.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json, response };
}

async function api(method, path, body, options) {
  const result = await rawRequest(method, path, body, options);
  if (result.status === 401 && path !== '/api/auth/login') {
    await login();
    return api(method, path, body, options);
  }
  if (result.status >= 400) {
    const error = result.json?.error || result.json || {};
    const err = new Error(`${method} ${path} -> ${result.status} ${error.code || ''} ${error.message || ''}`);
    err.status = result.status;
    err.payload = result.json;
    throw err;
  }
  return result.json?.data;
}

async function login() {
  const result = await rawRequest('POST', '/api/auth/login', LOGIN_PAYLOAD, { withCsrf: false });
  if (result.status !== 200) {
    const message = result.json?.error?.message || `HTTP ${result.status}`;
    throw new Error(`登录失败：${message}（请检查 LUMEN_URL / LUMEN_ADMIN_DN / LUMEN_ADMIN_PASSWORD / LUMEN_LDAP_* 连接参数）`);
  }
  csrf = result.json.data.csrfToken;
}

async function listUsers() {
  const data = await api('GET', '/api/users?pageSize=100');
  return data.items;
}

async function clearDemo() {
  log('清除演示数据…');
  const { items: services } = await api('GET', '/api/services');
  for (const service of services) {
    if (SERVICES.some((s) => s.cn === service.cn)) {
      await api('DELETE', `/api/services/${encodeURIComponent(service.dn)}`);
      log(`  - 删除服务账号 ${service.cn}`);
    }
  }
  const { items: groups } = await api('GET', '/api/groups');
  for (const group of groups) {
    if (GROUPS.some((g) => g.cn === group.cn)) {
      await api('DELETE', `/api/groups/${encodeURIComponent(group.dn)}`);
      log(`  - 删除用户组 ${group.cn}`);
    }
  }
  const users = await listUsers();
  for (const user of users) {
    if (USERS.some((u) => u.uid === user.uid)) {
      await api('DELETE', `/api/users/${encodeURIComponent(user.dn)}`);
      log(`  - 删除用户 ${user.uid}`);
    }
  }
  const tree = await api('GET', '/api/ous');
  const departments = [...tree.departments].sort((a, b) => b.dn.length - a.dn.length);
  for (const dept of departments) {
    if (DEPARTMENTS.some((d) => d.name === dept.name)) {
      try {
        await api('DELETE', `/api/ous/${encodeURIComponent(dept.dn)}`);
        log(`  - 删除部门 ${dept.name}`);
      } catch (error) {
        log(`  ! 跳过部门 ${dept.name}：${error.message}`);
      }
    }
  }
}

async function seed() {
  log(`连接 ${BASE}，以 ${ADMIN_DN} 登录…`);
  await login();
  log(`登录成功，开始写入演示数据（用户初始密码：${USER_PASSWORD}）`);

  // Departments
  let tree = await api('GET', '/api/ous');
  const deptDn = {};
  for (const dept of DEPARTMENTS) {
    const existing = tree.departments.find((d) => d.name === dept.name && d.parentDn === tree.usersBaseDn);
    if (existing) {
      deptDn[dept.name] = existing.dn;
      log(`  = 部门已存在：${dept.name}`);
      continue;
    }
    const created = await api('POST', '/api/ous', {
      name: dept.name,
      parentDn: tree.usersBaseDn,
      description: dept.description,
    });
    deptDn[dept.name] = created.ou.dn;
    log(`  + 创建部门：${dept.name}`);
  }

  // Users
  const existingUsers = await listUsers();
  const userDn = {};
  for (const user of USERS) {
    const existing = existingUsers.find((u) => u.uid === user.uid);
    if (existing) {
      userDn[user.uid] = existing.dn;
      log(`  = 用户已存在：${user.uid} (${user.cn})`);
      continue;
    }
    const created = await api('POST', '/api/users', {
      uid: user.uid,
      cn: user.cn,
      sn: user.sn,
      givenName: user.givenName,
      mail: user.mail,
      telephoneNumber: user.phone,
      title: user.title,
      departmentDn: deptDn[user.dept],
      employeeNumber: user.employeeNo,
      description: user.description,
      password: USER_PASSWORD,
    });
    userDn[user.uid] = created.user.dn;
    log(`  + 创建用户：${user.cn} (${user.uid}) · ${user.dept}`);
  }

  // Groups
  const existingGroups = (await api('GET', '/api/groups')).items;
  for (const group of GROUPS) {
    const existing = existingGroups.find((g) => g.cn === group.cn);
    if (existing) {
      log(`  = 用户组已存在：${group.cn}`);
      continue;
    }
    const members = group.members.map((uid) => userDn[uid]).filter(Boolean);
    await api('POST', '/api/groups', {
      cn: group.cn,
      description: group.description,
      category: group.category,
      members,
    });
    log(`  + 创建用户组：${group.cn}（${members.length} 人）`);
  }

  // Services
  const existingServices = (await api('GET', '/api/services')).items;
  for (const service of SERVICES) {
    const existing = existingServices.find((s) => s.cn === service.cn);
    if (existing) {
      log(`  = 服务账号已存在：${service.cn}`);
      continue;
    }
    const created = await api('POST', '/api/services', {
      cn: service.cn,
      description: service.description,
      ownerDn: userDn[service.owner],
    });
    if (created.generatedPassword) {
      generatedCredentials.push({ cn: service.cn, dn: created.service.dn, password: created.generatedPassword });
    }
    log(`  + 创建服务账号：${service.cn}（负责人 ${service.owner}，凭据已自动生成）`);
  }

  const overview = await api('GET', '/api/overview');
  log('');
  log('演示数据准备完成：');
  log(`  用户 ${overview.counts.users} · 用户组 ${overview.counts.groups} · 服务账号 ${overview.counts.services} · 部门 ${overview.counts.departments}`);
  log(`  用户初始密码：${USER_PASSWORD}`);
  if (generatedCredentials.length > 0) {
    log('  服务账号自动生成凭据（仅本次显示，请立即保存或稍后在控制台重置）：');
    for (const cred of generatedCredentials) {
      log(`    ${cred.cn}: ${cred.password}`);
      log(`      bind DN: ${cred.dn}`);
    }
  }
}

try {
  if (DO_CLEAR) await clearDemo();
  if (DO_SEED) await seed();
  if (!DO_SEED) log('演示数据已清除。');
} catch (error) {
  console.error(`\n✗ ${error.message}`);
  if (error.payload) console.error(JSON.stringify(error.payload, null, 2));
  process.exitCode = 1;
}
