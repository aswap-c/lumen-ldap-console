import { randomBytes, randomInt, createHash } from 'node:crypto';
import { Attribute, Change, Client, ResultCodeError } from 'ldapts';
import type { Entry } from 'ldapts';
import { config } from './config.js';
import {
  buildDefaultTarget,
  buildServerInfo,
  connectionLabel,
  defaultDiscovered,
  defaultRequestContext,
  normalizeTlsCaPem,
  parseLdapUrl,
} from './connection.js';
import { getContextPassword, getDiscovered, getTarget, runWithContext, updateContext } from './context.js';
import {
  AppError,
  badRequest,
  conflict,
  escapeFilter,
  escapeRdnValue,
  isDnInSubtree,
  normalizeDn,
  notFound,
  parentDn,
  rdnAttribute,
  rdnValue,
  splitDn,
  translateLdapError,
} from './errors.js';
import type {
  ConnectionInput,
  ConnectionTarget,
  DiscoveredInfo,
  Group,
  GroupMember,
  OrgTree,
  OuNode,
  PasswordPolicyStatus,
  RootCounts,
  ServerInfo,
  Service,
  User,
  UserGroupRef,
  UserSummary,
} from './types.js';

export interface Credentials {
  dn: string;
  password: string;
}

interface RawUser {
  entry: Entry;
  dn: string;
  uid: string;
  summary: UserSummary;
}

interface Snapshot {
  baseEntry: Entry | null;
  users: RawUser[];
  groupsRaw: Entry[];
  servicesRaw: Entry[];
  ousRaw: Entry[];
}

interface UserListParams {
  q?: string;
  departmentDn?: string;
  groupDn?: string;
  status?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

interface CreateUserInput {
  uid: string;
  cn: string;
  sn?: string;
  givenName?: string;
  mail?: string;
  telephoneNumber?: string;
  mobile?: string;
  title?: string;
  departmentDn?: string;
  employeeNumber?: string;
  description?: string;
  password: string;
}

interface UpdateUserInput {
  cn?: string;
  sn?: string;
  givenName?: string;
  mail?: string;
  telephoneNumber?: string;
  mobile?: string;
  title?: string;
  departmentDn?: string;
  employeeNumber?: string;
  description?: string;
}

interface CreateGroupInput {
  cn: string;
  description?: string;
  category?: string;
  members: string[];
}

interface UpdateGroupInput {
  description?: string;
  category?: string;
  members?: string[];
}

interface CreateServiceInput {
  cn: string;
  description?: string;
  ownerDn?: string | null;
  password?: string;
}

interface UpdateServiceInput {
  description?: string;
  ownerDn?: string | null;
}

interface CreateOuInput {
  name: string;
  parentDn?: string;
  description?: string;
}

const POLICY_ATTRS = ['lumenPwdChangedAt', 'lumenPwdMustChange', 'lumenPwdExpiresAt'] as const;

const USER_ATTRS = [
  'objectClass',
  'uid',
  'cn',
  'displayName',
  'sn',
  'givenName',
  'mail',
  'telephoneNumber',
  'mobile',
  'title',
  'description',
  'employeeNumber',
  'userPassword',
  'pwdAccountLockedTime',
  ...POLICY_ATTRS,
  'createTimestamp',
  'modifyTimestamp',
];


const GROUP_ATTRS = [
  'objectClass',
  'cn',
  'description',
  'businessCategory',
  'member',
  'uniqueMember',
  'createTimestamp',
  'modifyTimestamp',
];

const SERVICE_ATTRS = [
  'objectClass',
  'cn',
  'description',
  'roleOccupant',
  'userPassword',
  'createTimestamp',
  'modifyTimestamp',
];

const OU_ATTRS = ['objectClass', 'ou', 'description', 'createTimestamp', 'modifyTimestamp'];

const USER_OBJECT_FILTER = '(objectClass=inetOrgPerson)';
const GROUP_OBJECT_FILTER = '(|(objectClass=groupOfNames)(objectClass=groupOfUniqueNames))';
const SERVICE_OBJECT_FILTER = '(objectClass=organizationalRole)';
const OU_OBJECT_FILTER = '(objectClass=organizationalUnit)';
const UID_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{1,31}$/;
const SERVICE_CN_PATTERN = /^[a-zA-Z][a-zA-Z0-9._-]{1,31}$/;
const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const PHONE_PATTERN = /^[0-9+()\- ]{3,32}$/;

const tgt = (): ConnectionTarget => getTarget();
const disc = (): DiscoveredInfo => getDiscovered();

/** Build a client for the current request target, or an explicit login candidate. */
function newClient(override?: Pick<ConnectionTarget, 'url' | 'tlsCaPem'>): Client {
  const target = getTarget();
  const url = override?.url ?? target.url;
  const caPem = override?.tlsCaPem ?? target.tlsCaPem;
  const tlsOptions = url.startsWith('ldaps://') && caPem ? { ca: [caPem] } : undefined;
  return new Client({
    url,
    timeout: config.ldapTimeoutMs,
    connectTimeout: Math.min(config.ldapTimeoutMs, 5000),
    ...(tlsOptions ? { tlsOptions } : {}),
  });
}

async function closeClient(client: Client): Promise<void> {
  try {
    await client.unbind();
  } catch {
    // ignore
  }
}

export async function withClient<T>(creds: Credentials | null, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = newClient();
  try {
    if (creds) {
      await client.bind(creds.dn, creds.password);
    }
    return await fn(client);
  } catch (error) {
    throw translateLdapError(error);
  } finally {
    await closeClient(client);
  }
}

function attrKey(entry: Entry, name: string): string | undefined {
  const needle = name.toLowerCase();
  return Object.keys(entry).find((key) => key.toLowerCase() === needle);
}

function getAll(entry: Entry, name: string): string[] {
  const key = attrKey(entry, name);
  if (!key) return [];
  const raw = entry[key];
  if (raw === undefined) return [];
  const values = Array.isArray(raw) ? raw : [raw];
  return values
    .filter((value) => value !== undefined && value !== null)
    .map((value) => (Buffer.isBuffer(value) ? value.toString('utf8') : String(value)))
    .filter((value) => value.length > 0);
}

function getFirst(entry: Entry, name: string): string {
  return getAll(entry, name)[0] ?? '';
}

function getRaw(entry: Entry, name: string): string | Buffer | Array<string | Buffer> | undefined {
  const key = attrKey(entry, name);
  return key ? entry[key] : undefined;
}

function hasAttr(entry: Entry, name: string): boolean {
  return getAll(entry, name).length > 0;
}

function hasObjectClass(entry: Entry, objectClass: string): boolean {
  const needle = objectClass.toLowerCase();
  return getAll(entry, 'objectClass').some((value) => value.toLowerCase() === needle);
}

function parseLdapTime(value: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d+))?Z$/.exec(value.trim());
  if (!m) return null;
  const ms = (m[7] ?? '0').slice(0, 3).padEnd(3, '0');
  const date = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${ms}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function createdAt(entry: Entry): string | null {
  return parseLdapTime(getFirst(entry, 'createTimestamp'));
}

function updatedAt(entry: Entry): string | null {
  return parseLdapTime(getFirst(entry, 'modifyTimestamp'));
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(8);
  const hash = createHash('sha1').update(Buffer.concat([Buffer.from(password, 'utf8'), salt])).digest();
  return `{SSHA}${Buffer.concat([hash, salt]).toString('base64')}`;
}

export function generatePassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#%+';
  const all = upper + lower + digits + symbols;
  const chars: string[] = [
    upper[randomInt(upper.length)]!,
    lower[randomInt(lower.length)]!,
    digits[randomInt(digits.length)]!,
    symbols[randomInt(symbols.length)]!,
  ];
  while (chars.length < length) {
    chars.push(all[randomInt(all.length)]!);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

function validatePassword(password: string): string {
  const min = Math.max(8, config.passwordMinLength);
  if (typeof password !== 'string' || password.length < min) {
    throw badRequest(`密码至少需要 ${min} 位字符`, 'WEAK_PASSWORD');
  }
  if (password.length > 128) {
    throw badRequest('密码长度不能超过 128 位', 'WEAK_PASSWORD');
  }
  if (/[\u0000-\u001f\u007f]/.test(password)) {
    throw badRequest('密码不能包含控制字符', 'WEAK_PASSWORD');
  }
  return password;
}

function validateNewPassword(newPassword: string, currentPassword: string): string {
  const valid = validatePassword(newPassword);
  if (valid === currentPassword) {
    throw badRequest('新密码不能与当前密码相同', 'WEAK_PASSWORD');
  }
  return valid;
}

function validateServicePassword(password: string): string {
  if (typeof password !== 'string' || password.length < 12) {
    throw badRequest('服务账号凭据至少需要 12 位字符', 'WEAK_PASSWORD');
  }
  if (password.length > 128) {
    throw badRequest('服务账号凭据长度不能超过 128 位', 'WEAK_PASSWORD');
  }
  return password;
}

function validateEmail(email: string): string {
  if (email && (!EMAIL_PATTERN.test(email) || email.length > 254)) {
    throw badRequest('邮箱格式不正确（仅支持 ASCII 字符）', 'INVALID_EMAIL');
  }
  return email;
}

/* ------------------------------------------------------------------------- */
/*  Password policy (Lumen directory metadata) & delegated LDAP admins       */
/* ------------------------------------------------------------------------- */

function formatGeneralizedTime(date: Date): string {
  return date.toISOString().replace(/[-:T]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function passwordPolicyStatus(entry: Entry | null | undefined): PasswordPolicyStatus {
  if (!entry) {
    return {
      mustChangePassword: false,
      passwordExpired: false,
      passwordChangedAt: null,
      passwordExpiresAt: null,
    };
  }
  const changedAt = parseLdapTime(getFirst(entry, 'lumenPwdChangedAt'));
  let expiresAt = parseLdapTime(getFirst(entry, 'lumenPwdExpiresAt'));
  if (!expiresAt && changedAt) {
    expiresAt = new Date(Date.parse(changedAt) + config.passwordMaxAgeDays * 86400000).toISOString();
  }
  const flagRaw = getFirst(entry, 'lumenPwdMustChange').trim().toLowerCase();
  const flag = flagRaw === 'true' || flagRaw === '1';
  const expired = Boolean(expiresAt && Date.parse(expiresAt) <= Date.now());
  return {
    mustChangePassword: flag || expired,
    passwordExpired: expired,
    passwordChangedAt: changedAt,
    passwordExpiresAt: expiresAt,
  };
}

function ldapAdminGroupCn(): string {
  return (config.ldapAdminGroup || '').trim();
}

function ldapAdminGroupDn(): string {
  const cn = ldapAdminGroupCn();
  if (!cn) return '';
  return `cn=${escapeRdnValue(cn)},${tgt().groupsBaseDn}`;
}

function userIsLdapAdmin(groups: UserGroupRef[]): boolean {
  const dn = ldapAdminGroupDn();
  if (!dn) return false;
  return groups.some((group) => normalizeDn(group.dn) === normalizeDn(dn));
}

function policyChanges(entry: Entry, mode: 'reset' | 'changed' | 'expire'): Change[] {
  const changes: Change[] = [];
  const ocs = getAll(entry, 'objectClass').map((value) => value.toLowerCase());
  if (!ocs.includes('lumenpasswordpolicy')) {
    changes.push(
      new Change({
        operation: 'add',
        modification: new Attribute({ type: 'objectClass', values: ['lumenPasswordPolicy'] }),
      }),
    );
  }
  if (mode === 'expire') {
    changes.push(
      new Change({
        operation: 'replace',
        modification: new Attribute({ type: 'lumenPwdMustChange', values: ['TRUE'] }),
      }),
    );
    return changes;
  }
  const now = new Date();
  changes.push(
    new Change({
      operation: 'replace',
      modification: new Attribute({ type: 'lumenPwdChangedAt', values: [formatGeneralizedTime(now)] }),
    }),
  );
  changes.push(
    new Change({
      operation: 'replace',
      modification: new Attribute({
        type: 'lumenPwdExpiresAt',
        values: [formatGeneralizedTime(new Date(now.getTime() + config.passwordMaxAgeDays * 86400000))],
      }),
    }),
  );
  if (mode === 'reset') {
    changes.push(
      new Change({
        operation: 'replace',
        modification: new Attribute({ type: 'lumenPwdMustChange', values: ['TRUE'] }),
      }),
    );
  } else if (hasAttr(entry, 'lumenPwdMustChange')) {
    changes.push(
      new Change({
        operation: 'delete',
        modification: new Attribute({ type: 'lumenPwdMustChange', values: [] }),
      }),
    );
  }
  return changes;
}

/**
 * Best-effort password-policy metadata update. Directories without the
 * optional Lumen schema/ACL simply keep working as before (policy disabled).
 */
async function applyPasswordPolicy(
  client: Client,
  dn: string,
  entry: Entry,
  mode: 'reset' | 'changed' | 'expire',
): Promise<boolean> {
  try {
    await client.modify(dn, policyChanges(entry, mode));
    return true;
  } catch (error) {
    const code = error instanceof ResultCodeError ? error.code : undefined;
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[password-policy] ${mode} update failed for ${dn} (code=${code ?? '?'}): ${message}`);
    return false;
  }
}

function serviceAccountForTarget(target: ConnectionTarget): { dn: string; password: string } | null {
  if (!config.serviceDn || !config.servicePassword) return null;
  const def = buildDefaultTarget();
  // Never send the service credential to a manually supplied third-party target.
  if (!def.url || !target.url || normalizeDn(target.url) !== normalizeDn(def.url)) return null;
  return { dn: config.serviceDn, password: config.servicePassword };
}

async function openServiceClient(target: ConnectionTarget): Promise<Client | null> {
  const account = serviceAccountForTarget(target);
  if (!account) return null;
  const client = newClient({ url: target.url, tlsCaPem: target.tlsCaPem });
  try {
    await client.bind(account.dn, account.password);
    return client;
  } catch (error) {
    await closeClient(client);
    const mapped = translateLdapError(error);
    console.warn(`[password-policy] service account bind failed: ${mapped.message}`);
    return null;
  }
}

function validatePhone(phone: string, label = '手机号'): string {
  if (phone && !PHONE_PATTERN.test(phone)) {
    throw badRequest(`${label}格式不正确，仅支持数字、空格及 + - ( )`, 'INVALID_PHONE');
  }
  return phone;
}

function validateLength(value: string, label: string, max: number): string {
  if (value.length > max) {
    throw badRequest(`${label}长度不能超过 ${max} 个字符`, 'VALIDATION_ERROR');
  }
  return value;
}

function cleanName(value: unknown, label: string, max = 64): string {
  if (typeof value !== 'string') throw badRequest(`${label}不能为空`, 'VALIDATION_ERROR');
  if (value.includes('\u0000')) throw badRequest(`${label}包含非法字符`, 'VALIDATION_ERROR');
  const trimmed = value.trim();
  if (!trimmed) throw badRequest(`${label}不能为空`, 'VALIDATION_ERROR');
  if (trimmed.length > max) throw badRequest(`${label}长度不能超过 ${max} 个字符`, 'VALIDATION_ERROR');
  return trimmed;
}

function cleanOptional(value: unknown, label: string, max = 128): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw badRequest(`${label}格式不正确`, 'VALIDATION_ERROR');
  if (value.includes('\u0000')) throw badRequest(`${label}包含非法字符`, 'VALIDATION_ERROR');
  const trimmed = value.trim();
  if (trimmed.length > max) throw badRequest(`${label}长度不能超过 ${max} 个字符`, 'VALIDATION_ERROR');
  return trimmed;
}

function assertSafeDn(dn: string, label = 'DN'): string {
  if (typeof dn !== 'string' || !dn.trim()) throw badRequest(`${label}不能为空`, 'VALIDATION_ERROR');
  if (dn.length > 512) throw badRequest(`${label}过长`, 'VALIDATION_ERROR');
  if (dn.includes('\0') || dn.includes('\n') || dn.includes('\r')) {
    throw badRequest(`${label}包含非法字符`, 'VALIDATION_ERROR');
  }
  return dn.trim();
}

function assertInSubtree(dn: string, base: string, label: string): string {
  const trimmed = assertSafeDn(dn, label);
  if (!isDnInSubtree(trimmed, base)) {
    throw notFound(`${label}不存在`);
  }
  return trimmed;
}

function toSummaryEntry(entry: Entry): UserSummary {
  const dn = entry.dn;
  const parent = parentDn(dn);
  const directParent = !parent || normalizeDn(parent) === tgt().usersBaseDnLower;
  const department = directParent ? '未分组' : rdnValue(splitDn(parent)[0] ?? '');
  return {
    dn,
    uid: getFirst(entry, 'uid') || rdnValue(splitDn(dn)[0] ?? ''),
    cn: getFirst(entry, 'cn') || getFirst(entry, 'uid') || dn,
    mail: getFirst(entry, 'mail'),
    title: getFirst(entry, 'title'),
    department,
  };
}

function mapUser(entry: Entry, groupsByUser: Map<string, UserGroupRef[]>): User {
  const summary = toSummaryEntry(entry);
  const dn = entry.dn;
  const parent = parentDn(dn);
  const isDirect = !parent || normalizeDn(parent) === tgt().usersBaseDnLower;
  const departmentDn = parent || tgt().usersBaseDn;
  const department = isDirect ? '未分组' : rdnValue(splitDn(parent)[0] ?? '');
  const hasPassword = hasAttr(entry, 'userPassword');
  const locked = hasAttr(entry, 'pwdAccountLockedTime');
  const status: User['status'] = locked ? 'locked' : hasPassword ? 'active' : 'no-password';
  const groups = groupsByUser.get(normalizeDn(dn)) ?? [];
  const policy = passwordPolicyStatus(entry);
  return {
    dn,
    uid: summary.uid,
    cn: summary.cn,
    sn: getFirst(entry, 'sn'),
    givenName: getFirst(entry, 'givenName'),
    mail: summary.mail,
    telephoneNumber: getFirst(entry, 'telephoneNumber'),
    mobile: getFirst(entry, 'mobile'),
    title: summary.title,
    department,
    departmentDn,
    description: getFirst(entry, 'description'),
    employeeNumber: getFirst(entry, 'employeeNumber'),
    groups,
    hasPassword,
    locked,
    status,
    ldapAdmin: userIsLdapAdmin(groups),
    ...policy,
    createdAt: createdAt(entry),
    updatedAt: updatedAt(entry),
  };
}

function groupMemberAttr(entry: Entry): 'member' | 'uniqueMember' {
  if (getAll(entry, 'member').length > 0) return 'member';
  if (hasAttr(entry, 'uniqueMember')) return 'uniqueMember';
  return 'member';
}

function groupMembersRaw(entry: Entry): string[] {
  const attr = attrKey(entry, 'member') ? 'member' : attrKey(entry, 'uniqueMember') ? 'uniqueMember' : 'member';
  return getAll(entry, attr);
}

function mapGroup(entry: Entry, usersByDn: Map<string, UserSummary>): Group {
  // groupOfNames requires at least one `member`; empty groups are stored with
  // the group's own DN as a placeholder, which is hidden from API/UI results.
  const selfDn = normalizeDn(entry.dn);
  const rawMembers = dedupeDns(groupMembersRaw(entry)).filter((dn) => normalizeDn(dn) !== selfDn);
  const members: GroupMember[] = rawMembers.map((dn) => {
    const known = usersByDn.get(normalizeDn(dn));
    if (known) return known;
    const first = splitDn(dn)[0] ?? '';
    return {
      dn,
      uid: rdnValue(first),
      cn: rdnValue(first) || dn,
      mail: '',
      title: '',
      department: '',
    };
  });
  return {
    dn: entry.dn,
    cn: getFirst(entry, 'cn') || rdnValue(splitDn(entry.dn)[0] ?? ''),
    description: getFirst(entry, 'description'),
    category: getFirst(entry, 'businessCategory') || '未分类',
    members,
    memberCount: members.length,
    createdAt: createdAt(entry),
    updatedAt: updatedAt(entry),
  };
}

function mapService(entry: Entry, usersByDn: Map<string, UserSummary>): Service {
  const ownerDn = getFirst(entry, 'roleOccupant');
  return {
    dn: entry.dn,
    cn: getFirst(entry, 'cn') || rdnValue(splitDn(entry.dn)[0] ?? ''),
    description: getFirst(entry, 'description'),
    ownerDn,
    owner: ownerDn ? usersByDn.get(normalizeDn(ownerDn)) ?? null : null,
    hasPassword: hasAttr(entry, 'userPassword'),
    createdAt: createdAt(entry),
    updatedAt: updatedAt(entry),
  };
}

function dedupeDns(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = normalizeDn(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

async function getEntry(client: Client, dn: string, attributes: string[]): Promise<Entry | null> {
  try {
    const result = await client.search(dn, {
      scope: 'base',
      filter: '(objectClass=*)',
      attributes,
      sizeLimit: 1,
      timeLimit: 10,
    });
    return result.searchEntries[0] ?? null;
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 32) return null;
    throw translateLdapError(error);
  }
}

async function searchEntries(client: Client, base: string, filter: string, attributes: string[]): Promise<Entry[]> {
  const result = await client.search(base, {
    scope: 'sub',
    filter,
    attributes,
    sizeLimit: 10000,
    timeLimit: 20,
  });
  return result.searchEntries;
}

async function fetchRawUsers(client: Client, base = tgt().usersBaseDn, filter = USER_OBJECT_FILTER): Promise<RawUser[]> {
  const entries = await searchEntries(client, base, filter, USER_ATTRS);
  return entries.map((entry) => ({
    entry,
    dn: entry.dn,
    uid: getFirst(entry, 'uid') || rdnValue(splitDn(entry.dn)[0] ?? ''),
    summary: toSummaryEntry(entry),
  }));
}

async function fetchRawGroups(client: Client, filter = GROUP_OBJECT_FILTER): Promise<Entry[]> {
  return searchEntries(client, tgt().groupsBaseDn, filter, GROUP_ATTRS);
}

async function fetchRawServices(client: Client, filter = SERVICE_OBJECT_FILTER): Promise<Entry[]> {
  return searchEntries(client, tgt().servicesBaseDn, filter, SERVICE_ATTRS);
}

async function fetchRawOus(client: Client): Promise<Entry[]> {
  return searchEntries(client, tgt().baseDn, OU_OBJECT_FILTER, OU_ATTRS);
}

async function fetchUserIndex(client: Client): Promise<Map<string, UserSummary>> {
  const users = await fetchRawUsers(client);
  const map = new Map<string, UserSummary>();
  for (const user of users) map.set(normalizeDn(user.dn), user.summary);
  return map;
}

async function fetchSnapshot(client: Client): Promise<Snapshot> {
  const baseEntry = await getEntry(client, tgt().baseDn, ['o', 'description', 'dc']);
  const [users, groupsRaw, servicesRaw, ousRaw] = [
    await fetchRawUsers(client),
    await fetchRawGroups(client),
    await fetchRawServices(client),
    await fetchRawOus(client),
  ];
  return { baseEntry, users, groupsRaw, servicesRaw, ousRaw };
}

async function fetchUserMapped(client: Client, dn: string): Promise<{ user: User; entry: Entry }> {
  const entry = await getEntry(client, dn, USER_ATTRS);
  if (!entry) throw notFound('用户不存在或已被删除');
  if (!hasObjectClass(entry, 'inetOrgPerson')) throw notFound('用户不存在或已被删除');
  const groupsRaw = await fetchRawGroups(client);
  const groupsByUser = new Map<string, UserGroupRef[]>();
  for (const groupEntry of groupsRaw) {
    const ref: UserGroupRef = {
      dn: groupEntry.dn,
      cn: getFirst(groupEntry, 'cn') || rdnValue(splitDn(groupEntry.dn)[0] ?? ''),
      category: getFirst(groupEntry, 'businessCategory') || '未分类',
    };
    for (const rawMember of groupMembersRaw(groupEntry)) {
      const key = normalizeDn(rawMember);
      const list = groupsByUser.get(key) ?? [];
      list.push(ref);
      groupsByUser.set(key, list);
    }
  }
  const user = mapUser(entry, groupsByUser);
  return { user, entry };
}

async function validateDepartment(client: Client, departmentDn?: string): Promise<string> {
  if (!departmentDn || !departmentDn.trim()) return tgt().usersBaseDn;
  const dn = departmentDn.trim();
  if (normalizeDn(dn) === tgt().usersBaseDnLower) return tgt().usersBaseDn;
  if (!isDnInSubtree(dn, tgt().usersBaseDn)) {
    throw badRequest('部门必须位于用户组织单元下', 'INVALID_DEPARTMENT');
  }
  const entry = await getEntry(client, dn, ['objectClass', 'ou']);
  if (!entry || !hasObjectClass(entry, 'organizationalUnit')) {
    throw badRequest('所选部门不存在，请刷新后重试', 'INVALID_DEPARTMENT');
  }
  return entry.dn;
}

async function validateOwner(client: Client, ownerDn: string | null | undefined): Promise<string | null> {
  if (ownerDn === undefined || ownerDn === null || ownerDn.trim() === '') return null;
  const dn = ownerDn.trim();
  if (!isDnInSubtree(dn, tgt().usersBaseDn)) {
    throw badRequest('负责人必须是一名目录用户', 'INVALID_OWNER');
  }
  const entry = await getEntry(client, dn, ['objectClass']);
  if (!entry || !hasObjectClass(entry, 'inetOrgPerson')) {
    throw badRequest('所选负责人不存在，请刷新后重试', 'INVALID_OWNER');
  }
  return entry.dn;
}

async function validateGroupMembers(client: Client, members: string[]): Promise<string[]> {
  // Empty membership is supported: groupOfNames requires a member at the
  // schema level, so create/update stores the group's own DN as a hidden
  // placeholder and mapGroup filters it out (memberCount reflects real members).
  if (!Array.isArray(members) || members.length === 0) return [];
  const unique = dedupeDns(members.map((m) => assertSafeDn(m, '成员 DN')));
  if (unique.length !== members.length) {
    // Dedupe rather than reject duplicate input.
  }
  const users = await fetchRawUsers(client);
  const byDn = new Map(users.map((u) => [normalizeDn(u.dn), u]));
  const resolved: string[] = [];
  for (const memberDn of unique) {
    const found = byDn.get(normalizeDn(memberDn));
    if (!found) {
      throw badRequest(`所选成员不存在或已被删除：${memberDn}`, 'INVALID_MEMBER');
    }
    resolved.push(found.dn);
  }
  return resolved;
}

function ensureUniqueDn(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = normalizeDn(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

async function verifyBindInternal(dn: string, password: string): Promise<boolean> {
  const client = newClient();
  try {
    await client.bind(dn, password);
    return true;
  } catch {
    return false;
  } finally {
    await closeClient(client);
  }
}

export async function verifyBind(dn: string, password: string): Promise<boolean> {
  if (!password) return false;
  return verifyBindInternal(dn, password);
}

export interface LoginInput {
  dn: string;
  password: string;
  connection?: ConnectionInput;
}

export interface LoginResult {
  dn: string;
  name: string;
  initials: string;
  password: string;
  target: ConnectionTarget;
  discovered: DiscoveredInfo;
  canAdmin: boolean;
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordExpiresAt: string | null;
}

function initialsFromName(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'LD';
  if (/[\u3400-\u9fff]/.test(cleaned)) return cleaned.slice(0, 1);
  const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
  return cleaned.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'LD';
}

function loginFieldError(
  status: number,
  code: string,
  message: string,
  field?: string,
  extra?: Record<string, unknown>,
): AppError {
  return new AppError(status, code, message, { ...(field ? { field } : {}), ...(extra ?? {}) });
}

function attachField(error: unknown, field: string): AppError {
  if (error instanceof AppError) {
    const details =
      error.details && typeof error.details === 'object' ? { ...(error.details as Record<string, unknown>) } : {};
    if (!details.field) details.field = field;
    return new AppError(error.status, error.code, error.message, details);
  }
  const mapped = translateLdapError(error);
  return new AppError(mapped.status, mapped.code, mapped.message, {
    ...(mapped.details && typeof mapped.details === 'object' ? (mapped.details as Record<string, unknown>) : {}),
    field,
  });
}

function namingContextsOf(entry: Entry | null): string[] {
  if (!entry) return [];
  return dedupeDns(getAll(entry, 'namingContexts')).filter((dn) => !/^cn=config$/i.test(dn.trim()));
}

async function searchRootDse(client: Client): Promise<Entry | null> {
  try {
    const result = await client.search('', {
      scope: 'base',
      filter: '(objectClass=*)',
      attributes: ['namingContexts', 'supportedLDAPVersion', 'vendorName', 'vendorVersion'],
      sizeLimit: 1,
      timeLimit: 6,
    });
    return result.searchEntries[0] ?? null;
  } catch {
    return null;
  }
}

async function probeRootDseAnonymous(url: string, tlsCaPem: string): Promise<Entry | null> {
  const client = newClient({ url, tlsCaPem });
  try {
    const result = await client.search('', {
      scope: 'base',
      filter: '(objectClass=*)',
      attributes: ['namingContexts', 'supportedLDAPVersion', 'vendorName', 'vendorVersion'],
      sizeLimit: 1,
      timeLimit: 6,
    });
    return result.searchEntries[0] ?? null;
  } catch (error) {
    // The server answered but refused anonymous RootDSE access: no discovery.
    if (error instanceof ResultCodeError) return null;
    const mapped = translateLdapError(error);
    if (isConnectivityError(mapped)) throw mapped;
    return null;
  } finally {
    await closeClient(client);
  }
}

function isConnectivityError(error: AppError): boolean {
  return ['LDAP_UNAVAILABLE', 'LDAP_TIMEOUT', 'LDAP_TLS_ERROR', 'LDAP_ERROR'].includes(error.code);
}

/**
 * Verify that the bound account can actually write to the directory before
 * granting a console session (audit/export/hash access is only appropriate for
 * directory managers). We send a modify that MUST be rejected by schema on any
 * standards-compliant server — deleting `objectClass` — so no data is changed:
 *  - OpenLDAP checks the write ACL first: unauthorized accounts get
 *    insufficientAccessRights (50); authorized accounts reach schema validation
 *    and receive an object class violation (65) without modifying the entry.
 *  - Servers that validate schema before ACLs will reject it for everyone; the
 *    probe then cannot distinguish privileges (documented limitation). Set
 *    LDAP_SKIP_WRITE_CHECK=true only for such directories.
 * The successful (unexpected) case is defensively restored and denied.
 */
async function probeDirectoryWriteAccess(
  client: Client,
  baseDn: string,
  baseEntry: Entry | null,
): Promise<boolean> {
  if (config.ldapSkipWriteCheck) return true;
  let removedObjectClass = false;
  try {
    await client.modify(baseDn, [
      new Change({
        operation: 'delete',
        modification: new Attribute({ type: 'objectClass', values: [] }),
      }),
    ]);
    removedObjectClass = true;
  } catch (error) {
    if (error instanceof ResultCodeError) {
      // 50: authenticated but not authorised to write the base entry.
      if (error.code === 50) return false;
      // Other server-side rejection (schema: objectClass is required, etc.)
      // means the ACL check passed and the entry was not changed.
      return true;
    }
    const mapped = translateLdapError(error);
    if (isConnectivityError(mapped)) throw attachField(mapped, 'url');
    throw mapped;
  }
  if (removedObjectClass) {
    const original = baseEntry ? getAll(baseEntry, 'objectClass') : [];
    if (original.length > 0) {
      await client
        .modify(baseDn, [
          new Change({
            operation: 'replace',
            modification: new Attribute({ type: 'objectClass', values: original }),
          }),
        ])
        .catch(() => {});
    }
    throw loginFieldError(
      403,
      'ADMIN_CHECK_UNSUPPORTED',
      '目录未按标准校验权限，无法确认管理员写权限；请更换目录或管理员账号后重试',
    );
  }
  return true;
}

async function verifyDirectoryWriteAccess(client: Client, baseDn: string, baseEntry: Entry): Promise<void> {
  const canWrite = await probeDirectoryWriteAccess(client, baseDn, baseEntry);
  if (!canWrite) {
    throw loginFieldError(
      403,
      'ADMIN_WRITE_REQUIRED',
      '该账号可以绑定目录，但没有目录管理写权限；如需修改本人密码，请前往「自助改密」页面（/account）；管理员请使用具备写权限的账号连接',
    );
  }
}

/**
 * Resolve a short administrator login name to a user DN. The classic short-name
 * convention is `uid=<name>,ou=users,<base>` (direct children). When the default
 * target has the limited policy service account configured, also search the
 * whole users subtree so delegated administrators living in department OUs can
 * still sign in with just their username.
 */
async function resolveShortAdminDn(
  adminInput: string,
  fallbackUsersBase: string,
  url: string,
  caPem: string,
): Promise<string> {
  const directDn = `uid=${escapeRdnValue(adminInput)},${fallbackUsersBase}`;
  const def = buildDefaultTarget();
  if (!config.serviceDn || !config.servicePassword || !def.url || normalizeDn(def.url) !== normalizeDn(url)) {
    return directDn;
  }
  const svc = newClient({ url, tlsCaPem: caPem });
  try {
    await svc.bind(config.serviceDn, config.servicePassword);
    const entries = await searchEntries(svc, fallbackUsersBase, `(uid=${escapeFilter(adminInput)})`, ['uid']);
    if (entries.length > 1) {
      throw new AppError(409, 'UID_AMBIGUOUS', '用户名不唯一，请填写完整 DN 登录');
    }
    return entries[0]?.dn ?? directDn;
  } catch (error) {
    if (error instanceof AppError) throw error;
    // Service lookup is best-effort; direct short names still work without it.
    return directDn;
  } finally {
    await closeClient(svc);
  }
}

/**
 * Connect to the LDAP directory described by the login request, bind with the
 * supplied credentials, discover the Base DN / vendor when needed, verify (or
 * optionally auto-create) the user / group / service containers, and return
 * the resolved connection target. Updates the async request context so all
 * downstream helpers and audit records use this target.
 */
export async function loginToDirectory(input: LoginInput): Promise<LoginResult> {
  const raw = input.connection;
  const usingDefault = raw === undefined;
  const def = buildDefaultTarget();

  let parsedUrl;
  try {
    parsedUrl = parseLdapUrl(raw?.url?.trim() || def.url);
  } catch (error) {
    throw attachField(error, 'url');
  }

  let caPem: string;
  try {
    caPem = normalizeTlsCaPem(raw?.tlsCaPem);
  } catch (error) {
    throw attachField(error, 'tlsCaPem');
  }
  if (caPem && !parsedUrl.tls) {
    throw loginFieldError(
      400,
      'INVALID_CA_CERT',
      'TLS CA 证书仅在使用 ldaps:// 连接时有效；ldap:// 明文连接无需 CA',
      'tlsCaPem',
    );
  }

  let baseInput = (usingDefault ? def.baseDn : (raw?.baseDn ?? '')).trim();
  const adminInput = (input.dn ?? '').trim();
  if (!adminInput || !input.password) {
    throw new AppError(401, 'UNAUTHENTICATED', '请输入管理员 DN 与密码');
  }
  if (adminInput.length > 512 || input.password.length > 256) {
    throw new AppError(401, 'UNAUTHENTICATED', '账号或密码不正确');
  }

  const adminIsDn = adminInput.includes('=');
  let bindDn = '';
  if (adminIsDn) {
    bindDn = adminInput;
  } else if (baseInput) {
    bindDn = `cn=${escapeRdnValue(adminInput)},${baseInput}`;
  } else {
    // Short admin name with no Base DN: try anonymous RootDSE discovery first so
    // `admin` + default URL still works on directories that expose namingContexts.
    let probeEntry: Entry | null = null;
    try {
      probeEntry = await probeRootDseAnonymous(parsedUrl.url, caPem);
    } catch (error) {
      const mapped = translateLdapError(error);
      if (isConnectivityError(mapped)) {
        throw attachField(mapped, mapped.code === 'LDAP_TLS_ERROR' ? 'tlsCaPem' : 'url');
      }
    }
    const probeContexts = namingContextsOf(probeEntry);
    if (probeContexts.length === 1) {
      baseInput = probeContexts[0]!;
      bindDn = `cn=${escapeRdnValue(adminInput)},${baseInput}`;
    } else if (probeContexts.length > 1) {
      throw loginFieldError(
        400,
        'BASE_DN_REQUIRED',
        `检测到多个 Base DN：${probeContexts.join('、')}；请填写要管理的 Base DN 后再登录`,
        'baseDn',
        { namingContexts: probeContexts },
      );
    } else {
      throw loginFieldError(
        400,
        'ADMIN_DN_REQUIRED',
        '使用短名登录时请填写 Base DN，或填写完整管理员 DN（例如 cn=admin,dc=example,dc=com）',
        'baseDn',
      );
    }
  }

  const fallbackUsersBase =
    (raw?.usersBaseDn ?? '').trim() ||
    (usingDefault ? def.usersBaseDn : '') ||
    (baseInput ? `ou=users,${baseInput}` : '');
  const client = newClient({ url: parsedUrl.url, tlsCaPem: caPem });
  try {
    try {
      await client.bind(bindDn, input.password);
    } catch (error) {
      const code = (error as { code?: number }).code;
      let recovered = false;
      // Short names normally mean cn=<name>,<base>; also accept a directory
      // user's uid (registered as an LDAP administrator via the admin group).
      if (code === 49 && !adminIsDn && fallbackUsersBase) {
        const fallbackDn = await resolveShortAdminDn(adminInput, fallbackUsersBase, parsedUrl.url, caPem);
        try {
          await client.bind(fallbackDn, input.password);
          bindDn = fallbackDn;
          recovered = true;
        } catch (fallbackError) {
          const fallbackCode = (fallbackError as { code?: number }).code;
          if (fallbackCode !== 49 && fallbackCode !== 34) {
            const mappedFallback = translateLdapError(fallbackError);
            throw attachField(mappedFallback, mappedFallback.code === 'LDAP_TLS_ERROR' ? 'tlsCaPem' : 'url');
          }
        }
      }
      if (code === 49 && !recovered) {
        if (!adminIsDn) {
          let probeEntry: Entry | null = null;
          try {
            probeEntry = await probeRootDseAnonymous(parsedUrl.url, caPem);
          } catch {
            probeEntry = null;
          }
          const contexts = namingContextsOf(probeEntry);
          if (contexts.length > 0 && !contexts.some((dn) => normalizeDn(dn) === normalizeDn(baseInput))) {
            throw loginFieldError(
              400,
              'BASE_DN_NOT_FOUND',
              `Base DN 不存在：${baseInput}（目录可用 Base DN：${contexts.join('、')}）`,
              'baseDn',
              { namingContexts: contexts },
            );
          }
        }
        throw new AppError(
          401,
          'UNAUTHENTICATED',
          '账号或密码不正确，或该账号不允许绑定；若使用短名登录，请确认 Base DN 与管理员 DN 正确',
        );
      }
      if (!recovered) {
        if (code === 34) {
          throw adminIsDn
            ? loginFieldError(400, 'INVALID_DN', '管理员 DN 格式不正确，请检查后重试', 'dn')
            : loginFieldError(400, 'INVALID_DN', 'Base DN 格式不正确，无法组成有效管理员 DN，请检查后重试', 'baseDn');
        }
        const mapped = translateLdapError(error);
        throw attachField(mapped, mapped.code === 'LDAP_TLS_ERROR' ? 'tlsCaPem' : 'url');
      }
    }

    // RootDSE is used for Base DN auto-discovery and vendor/protocol hints.
    const rootEntry = await searchRootDse(client);
    const rootData = rootEntry ?? ({} as Entry);
    const namingContexts = namingContextsOf(rootEntry);

    let baseDn = baseInput;
    if (!baseDn) {
      if (namingContexts.length === 1) {
        baseDn = namingContexts[0]!;
      } else if (namingContexts.length > 1) {
        throw loginFieldError(
          400,
          'BASE_DN_REQUIRED',
          `检测到多个 Base DN：${namingContexts.join('、')}；请填写要管理的 Base DN`,
          'baseDn',
          { namingContexts },
        );
      } else {
        throw loginFieldError(400, 'BASE_DN_REQUIRED', '无法自动探测 Base DN，请手动填写要管理的 Base DN', 'baseDn', {
          namingContexts: [],
        });
      }
    }

    let baseEntry: Entry | null;
    try {
      baseEntry = await getEntry(client, baseDn, ['o', 'description', 'dc', 'objectClass']);
    } catch (error) {
      const mapped = error instanceof AppError ? error : translateLdapError(error);
      if (mapped.code === 'INVALID_DN') {
        throw loginFieldError(400, 'INVALID_DN', `Base DN 格式不正确：${baseDn}`, 'baseDn');
      }
      throw attachField(mapped, 'baseDn');
    }
    if (!baseEntry) {
      throw loginFieldError(400, 'BASE_DN_NOT_FOUND', `Base DN 不存在或当前账号无权访问：${baseDn}`, 'baseDn');
    }
    baseDn = baseEntry.dn;

    // Require directory write access before granting a console session.
    await verifyDirectoryWriteAccess(client, baseDn, baseEntry);

    // Resolve and validate the three containers.
    const containers: Record<'users' | 'groups' | 'services', { field: string; label: string; dn: string }> = {
      users: {
        field: 'usersBaseDn',
        label: '用户容器',
        dn: (raw?.usersBaseDn ?? '').trim() || (usingDefault ? def.usersBaseDn : `ou=users,${baseDn}`),
      },
      groups: {
        field: 'groupsBaseDn',
        label: '用户组容器',
        dn: (raw?.groupsBaseDn ?? '').trim() || (usingDefault ? def.groupsBaseDn : `ou=groups,${baseDn}`),
      },
      services: {
        field: 'servicesBaseDn',
        label: '服务账号容器',
        dn: (raw?.servicesBaseDn ?? '').trim() || (usingDefault ? def.servicesBaseDn : `ou=services,${baseDn}`),
      },
    };
    const seenContainers: string[] = [];
    for (const key of ['users', 'groups', 'services'] as const) {
      const c = containers[key];
      try {
        assertSafeDn(c.dn, c.label);
      } catch (error) {
        throw attachField(error, c.field);
      }
      if (!isDnInSubtree(c.dn, baseDn) || normalizeDn(c.dn) === normalizeDn(baseDn)) {
        throw loginFieldError(
          400,
          'INVALID_CONTAINER_DN',
          `${c.label}必须是 Base DN 下的组织单元（例如 ou=users,${baseDn}），且不能等于 Base DN`,
          c.field,
        );
      }
      if (seenContainers.includes(normalizeDn(c.dn))) {
        throw loginFieldError(
          400,
          'INVALID_CONTAINER_DN',
          `${c.label}与其它容器重复：${c.dn}；三个容器必须互不相同`,
          c.field,
        );
      }
      seenContainers.push(normalizeDn(c.dn));
    }

    const autoProvision = usingDefault ? true : raw?.autoProvision !== false;
    const missing: Array<{ field: string; label: string; dn: string }> = [];
    const toCreate: Array<{ field: string; label: string; dn: string; ouValue: string }> = [];
    for (const key of ['users', 'groups', 'services'] as const) {
      const c = containers[key];
      let existing: Entry | null = null;
      try {
        existing = await getEntry(client, c.dn, ['objectClass', 'ou']);
      } catch (error) {
        const mapped = error instanceof AppError ? error : translateLdapError(error);
        if (mapped.code === 'INVALID_DN') {
          throw loginFieldError(400, 'INVALID_CONTAINER_DN', `${c.label} DN 格式不正确：${c.dn}`, c.field);
        }
        throw attachField(mapped, c.field);
      }
      if (existing) {
        if (!hasObjectClass(existing, 'organizationalUnit')) {
          throw loginFieldError(
            400,
            'CONTAINER_NOT_OU',
            `${c.label}不是组织单元（organizationalUnit）：${c.dn}`,
            c.field,
          );
        }
        c.dn = existing.dn;
        continue;
      }
      if (!autoProvision) {
        missing.push({ field: c.field, label: c.label, dn: c.dn });
        continue;
      }
      const firstRdn = splitDn(c.dn)[0] ?? '';
      if (rdnAttribute(firstRdn).toLowerCase() !== 'ou' || !rdnValue(firstRdn)) {
        throw loginFieldError(
          400,
          'INVALID_CONTAINER_DN',
          `${c.label}需为 ou=... 形式的组织单元：${c.dn}`,
          c.field,
        );
      }
      const parent = parentDn(c.dn);
      if (normalizeDn(parent) !== normalizeDn(baseDn)) {
        let parentEntry: Entry | null = null;
        try {
          parentEntry = await getEntry(client, parent, ['objectClass']);
        } catch (error) {
          throw attachField(error, c.field);
        }
        if (!parentEntry || !hasObjectClass(parentEntry, 'organizationalUnit')) {
          throw loginFieldError(
            400,
            'CONTAINER_PARENT_MISSING',
            `${c.label}的上级组织单元不存在（${parent}）；请先创建上级 OU 或改用直接位于 Base DN 下的容器`,
            c.field,
          );
        }
      }
      toCreate.push({ field: c.field, label: c.label, dn: c.dn, ouValue: rdnValue(firstRdn) });
    }
    if (missing.length > 0) {
      throw loginFieldError(
        400,
        'CONTAINER_MISSING',
        `缺少以下目录容器：${missing.map((m) => `${m.label}（${m.dn}）`).join('、')}；请填写正确容器、勾选「自动创建缺失的容器」，或先手动创建`,
        missing[0]!.field,
        {
          fields: missing.map((m) => m.field),
          missing,
          containers: {
            usersBaseDn: containers.users.dn,
            groupsBaseDn: containers.groups.dn,
            servicesBaseDn: containers.services.dn,
          },
        },
      );
    }
    // All validation passed: create missing containers, rolling back on failure.
    const createdDns: string[] = [];
    for (const item of toCreate) {
      try {
        await client.add(item.dn, {
          objectClass: ['top', 'organizationalUnit'],
          ou: item.ouValue,
          description: '由 Lumen 自动初始化',
        });
        createdDns.push(item.dn);
      } catch (error) {
        const code = (error as { code?: number }).code;
        if (code === 68) {
          const again = await getEntry(client, item.dn, ['objectClass']).catch(() => null);
          if (again && hasObjectClass(again, 'organizationalUnit')) continue;
        }
        for (const created of createdDns.reverse()) {
          await client.del(created).catch(() => {});
        }
        if (code === 50) {
          throw loginFieldError(
            403,
            'LDAP_INSUFFICIENT_ACCESS',
            `当前账号没有写入权限，无法自动创建${item.label}（${item.dn}）；请手动创建、关闭自动创建或更换管理员账号`,
            item.field,
          );
        }
        throw attachField(error, item.field);
      }
    }

    const vendorName = getFirst(rootData, 'vendorName');
    const vendorVersion = getFirst(rootData, 'vendorVersion');
    const supportedVersions = getAll(rootData, 'supportedLDAPVersion')
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value));
    const maxVersion = supportedVersions.length > 0 ? Math.max(...supportedVersions) : 3;
    const urlMatchesDefault = parsedUrl.url === def.url;
    const product = vendorName || (urlMatchesDefault ? config.defaultConnection.product : 'LDAP');
    const version = vendorVersion || (urlMatchesDefault ? config.defaultConnection.version : '');

    const usingDefaultAdmin = normalizeDn(bindDn) === normalizeDn(config.defaultConnection.adminDn);
    const organization =
      getFirst(baseEntry, 'o') ||
      getFirst(baseEntry, 'description') ||
      (usingDefault ? config.defaultConnection.organization : '') ||
      (raw?.name ?? '').trim() ||
      parsedUrl.host;
    const connName = (usingDefault ? def.name : (raw?.name ?? '').trim()) || organization || parsedUrl.host;
    const isDefault =
      urlMatchesDefault &&
      normalizeDn(baseDn) === normalizeDn(def.baseDn) &&
      normalizeDn(bindDn) === normalizeDn(def.adminDn) &&
      normalizeDn(containers.users.dn) === normalizeDn(def.usersBaseDn) &&
      normalizeDn(containers.groups.dn) === normalizeDn(def.groupsBaseDn) &&
      normalizeDn(containers.services.dn) === normalizeDn(def.servicesBaseDn);

    const target: ConnectionTarget = {
      name: connName,
      url: parsedUrl.url,
      baseDn,
      adminDn: bindDn,
      usersBaseDn: containers.users.dn,
      groupsBaseDn: containers.groups.dn,
      servicesBaseDn: containers.services.dn,
      baseDnLower: baseDn.toLowerCase(),
      usersBaseDnLower: containers.users.dn.toLowerCase(),
      groupsBaseDnLower: containers.groups.dn.toLowerCase(),
      servicesBaseDnLower: containers.services.dn.toLowerCase(),
      host: parsedUrl.host,
      port: parsedUrl.port,
      tls: parsedUrl.tls,
      tlsCaPem: caPem,
      isDefault,
      autoProvision,
    };
    const discovered: DiscoveredInfo = {
      organization,
      product,
      version,
      protocol: `LDAPv${maxVersion}`,
    };
    const selfEntry = await getEntry(client, bindDn, [
      'objectClass',
      'uid',
      'cn',
      'displayName',
      ...POLICY_ATTRS,
    ]).catch(() => null);
    const isDirectoryUser = Boolean(selfEntry && hasObjectClass(selfEntry, 'inetOrgPerson'));
    const policy = passwordPolicyStatus(isDirectoryUser ? selfEntry : null);
    if (isDirectoryUser && policy.mustChangePassword) {
      throw new AppError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        policy.passwordExpired
          ? '密码已过期，请先前往「自助改密」页面修改密码'
          : '首次登录或密码已重置，请先前往「自助改密」页面修改密码',
        {
          next: '/account',
          mustChangePassword: true,
          passwordExpired: policy.passwordExpired,
          passwordExpiresAt: policy.passwordExpiresAt,
        },
      );
    }
    let adminName = usingDefaultAdmin
      ? config.adminDisplayName
      : rdnValue(splitDn(bindDn)[0] ?? '') || '目录管理员';
    if (isDirectoryUser && selfEntry) {
      adminName = getFirst(selfEntry, 'displayName') || getFirst(selfEntry, 'cn') || adminName;
    }
    const initials = isDirectoryUser ? initialsFromName(adminName) : usingDefaultAdmin ? 'AD' : initialsFromName(adminName);
    updateContext({ target, discovered, password: input.password, connectionLabel: connectionLabel(target) });
    return {
      dn: bindDn,
      name: adminName,
      initials,
      password: input.password,
      target,
      discovered,
      canAdmin: true,
      mustChangePassword: false,
      passwordExpired: false,
      passwordExpiresAt: policy.passwordExpiresAt,
    };
  } finally {
    await closeClient(client);
  }
}

export interface UserLoginInput {
  username: string;
  password: string;
}

export interface PasswordChangeResult {
  dn: string;
  uid: string;
  cn: string;
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordChangedAt: string | null;
  passwordExpiresAt: string | null;
  policyApplied: boolean;
}

export interface UserLoginResult extends LoginResult {}

async function resolveUserForSelfService(
  input: string,
): Promise<{ dn: string; target: ConnectionTarget; entry: Entry | null }> {
  const target = getTarget();
  if (!target.url) {
    throw badRequest('尚未配置默认 LDAP 连接，无法使用用户自助服务', 'LDAP_NOT_CONFIGURED');
  }
  const raw = (input ?? '').trim();
  if (!raw || raw.length > 512 || /[\u0000-\u001f\u007f]/.test(raw)) {
    throw new AppError(401, 'UNAUTHENTICATED', '用户名或密码不正确');
  }
  if (raw.includes('=')) {
    let dn = '';
    try {
      dn = assertInSubtree(raw, target.usersBaseDn, '用户');
    } catch {
      throw new AppError(401, 'UNAUTHENTICATED', '用户名或密码不正确');
    }
    return { dn, target, entry: null };
  }
  const service = await openServiceClient(target);
  if (service) {
    try {
      const entries = await searchEntries(service, target.usersBaseDn, `(uid=${escapeFilter(raw)})`, USER_ATTRS);
      if (entries.length === 0) throw new AppError(401, 'UNAUTHENTICATED', '用户名或密码不正确');
      if (entries.length > 1) {
        throw new AppError(409, 'UID_AMBIGUOUS', '用户名不唯一，请使用完整 DN 登录');
      }
      return { dn: entries[0]!.dn, target, entry: entries[0]! };
    } finally {
      await closeClient(service);
    }
  }
  const dn = `uid=${escapeRdnValue(raw)},${target.usersBaseDn}`;
  return { dn, target, entry: null };
}

/**
 * Self-service sign-in: username (uid, resolved across the users subtree with
 * the policy service account) or a full user DN + current password.
 * A normal user receives a self-service-only session; a member of the LDAP
 * admin group passes the write probe and receives an administrator session.
 */
export async function loginDirectoryUser(input: UserLoginInput): Promise<UserLoginResult> {
  const username = (input.username ?? '').trim();
  const password = input.password ?? '';
  if (!username || !password) {
    throw new AppError(401, 'UNAUTHENTICATED', '请输入用户名和密码');
  }
  if (password.length > 256) throw new AppError(401, 'UNAUTHENTICATED', '用户名或密码不正确');
  const { dn, target, entry: preEntry } = await resolveUserForSelfService(username);
  const client = newClient({ url: target.url, tlsCaPem: target.tlsCaPem });
  try {
    try {
      await client.bind(dn, password);
    } catch (error) {
      const code = error instanceof ResultCodeError ? error.code : (error as { code?: number }).code;
      if (code === 49) throw new AppError(401, 'UNAUTHENTICATED', '用户名或密码不正确');
      const mapped = translateLdapError(error);
      throw mapped;
    }
    let entry = preEntry;
    if (!entry) {
      entry = await getEntry(client, dn, USER_ATTRS).catch(() => null);
    }
    if (!entry || !hasObjectClass(entry, 'inetOrgPerson')) {
      throw new AppError(401, 'UNAUTHENTICATED', '用户名或密码不正确');
    }
    const policy = passwordPolicyStatus(entry);
    const baseEntry = await getEntry(client, target.baseDn, ['objectClass', 'o', 'dc']).catch(() => null);
    const canAdmin = await probeDirectoryWriteAccess(client, target.baseDn, baseEntry);
    const fallbackName =
      getFirst(entry, 'displayName') ||
      getFirst(entry, 'cn') ||
      rdnValue(splitDn(dn)[0] ?? '') ||
      username;
    const initials = initialsFromName(fallbackName);
    const discovered = defaultDiscovered();
    return {
      dn,
      name: fallbackName,
      initials,
      password,
      target,
      discovered,
      canAdmin,
      ...policy,
    };
  } finally {
    await closeClient(client);
  }
}

async function performPasswordChange(
  dn: string,
  currentPassword: string,
  newPassword: string,
): Promise<PasswordChangeResult> {
  if (!currentPassword || currentPassword.length > 256) {
    throw new AppError(401, 'INVALID_CREDENTIALS', '当前密码不正确');
  }
  validateNewPassword(newPassword, currentPassword);
  const target = getTarget();
  if (!target.url) throw badRequest('尚未配置默认 LDAP 连接', 'LDAP_NOT_CONFIGURED');
  const client = newClient({ url: target.url, tlsCaPem: target.tlsCaPem });
  try {
    try {
      await client.bind(dn, currentPassword);
    } catch (error) {
      const code = error instanceof ResultCodeError ? error.code : (error as { code?: number }).code;
      if (code === 49) throw new AppError(401, 'INVALID_CREDENTIALS', '当前密码不正确或账号不存在');
      throw translateLdapError(error);
    }
    const current = await getEntry(client, dn, USER_ATTRS);
    if (!current || !hasObjectClass(current, 'inetOrgPerson')) {
      throw new AppError(401, 'INVALID_CREDENTIALS', '当前密码不正确或账号不存在');
    }
    const uid = getFirst(current, 'uid') || rdnValue(splitDn(dn)[0] ?? '');
    const cn = getFirst(current, 'cn') || uid;
    const oldValues = getAll(current, 'userPassword');
    await client.modify(dn, [
      new Change({
        operation: 'replace',
        modification: new Attribute({ type: 'userPassword', values: [hashPassword(newPassword)] }),
      }),
    ]);
    const rebound = await verifyBindInternal(dn, newPassword);
    if (!rebound) {
      if (oldValues.length > 0) {
        await client
          .modify(dn, [
            new Change({
              operation: 'replace',
              modification: new Attribute({ type: 'userPassword', values: oldValues }),
            }),
          ])
          .catch(() => undefined);
      }
      throw new AppError(500, 'LDAP_ERROR', '密码修改后校验失败，已尝试恢复原密码，请稍后重试');
    }
    const now = new Date();
    let policyApplied = false;
    const service = await openServiceClient(target);
    try {
      if (service) {
        policyApplied = await applyPasswordPolicy(service, dn, current, 'changed');
      } else {
        policyApplied = await applyPasswordPolicy(client, dn, current, 'changed');
      }
    } finally {
      if (service) await closeClient(service);
    }
    const expiresAt = policyApplied
      ? new Date(now.getTime() + config.passwordMaxAgeDays * 86400000).toISOString()
      : null;
    const oldStatus = passwordPolicyStatus(current);
    return {
      dn,
      uid,
      cn,
      mustChangePassword: policyApplied ? false : oldStatus.mustChangePassword,
      passwordExpired: false,
      passwordChangedAt: policyApplied ? now.toISOString() : oldStatus.passwordChangedAt,
      passwordExpiresAt: expiresAt,
      policyApplied,
    };
  } finally {
    await closeClient(client);
  }
}

/** Public self-service API: change own password with username/DN + current password. */
export async function changePasswordSelf(input: {
  username: string;
  currentPassword: string;
  newPassword: string;
}): Promise<PasswordChangeResult> {
  const { dn } = await resolveUserForSelfService(input.username);
  return performPasswordChange(dn, input.currentPassword, input.newPassword);
}

/** Session-based self-service change (allowed while a forced change is pending). */
export async function changePasswordForSession(
  dn: string,
  currentPassword: string,
  newPassword: string,
): Promise<PasswordChangeResult> {
  return performPasswordChange(dn, currentPassword, newPassword);
}

/**
 * Grant/revoke delegated LDAP administrator rights by adding/removing the user
 * from the configured admin group. The directory ACL grants write access to
 * that group; an empty group retains the schema-safe self placeholder.
 */
export async function setUserLdapAdmin(
  creds: Credentials,
  dn: string,
  enabled: boolean,
): Promise<{ user: User; enabled: boolean; groupDn: string }> {
  return withClient(creds, async (client) => {
    const groupCn = ldapAdminGroupCn();
    if (!groupCn) {
      throw badRequest('当前连接未启用 LDAP 管理员授权（未配置 LDAP_ADMIN_GROUP）', 'LDAP_ADMIN_DISABLED');
    }
    const safeDn = assertInSubtree(dn, tgt().usersBaseDn, '用户');
    const { user } = await fetchUserMapped(client, safeDn);
    const groupDn = `cn=${escapeRdnValue(groupCn)},${tgt().groupsBaseDn}`;
    if (!enabled && normalizeDn(creds.dn) === normalizeDn(safeDn)) {
      throw badRequest('不能移除当前登录账号自身的 LDAP 管理员权限，请由其他管理员操作', 'SELF_DEMOTE');
    }
    const groupEntry = await getEntry(client, groupDn, GROUP_ATTRS);
    if (enabled) {
      if (!groupEntry) {
        await client.add(groupDn, {
          objectClass: ['top', 'groupOfNames'],
          cn: groupCn,
          description: 'LDAP 管理员（可管理目录）',
          businessCategory: '权限',
          member: [safeDn],
        });
      } else if (hasObjectClass(groupEntry, 'groupOfNames') || hasObjectClass(groupEntry, 'groupOfUniqueNames')) {
        const attr = groupMemberAttr(groupEntry);
        const current = dedupeDns(groupMembersRaw(groupEntry)).filter(
          (member) => normalizeDn(member) !== normalizeDn(groupEntry.dn),
        );
        if (!current.some((member) => normalizeDn(member) === normalizeDn(safeDn))) {
          await client.modify(groupEntry.dn, [
            new Change({
              operation: 'replace',
              modification: new Attribute({ type: attr, values: [...current, safeDn] }),
            }),
          ]);
        }
      } else {
        throw badRequest('LDAP 管理员组不是有效的 groupOfNames 用户组', 'INVALID_ADMIN_GROUP');
      }
    } else if (groupEntry) {
      const attr = groupMemberAttr(groupEntry);
      const remaining = dedupeDns(groupMembersRaw(groupEntry)).filter(
        (member) =>
          normalizeDn(member) !== normalizeDn(safeDn) && normalizeDn(member) !== normalizeDn(groupEntry.dn),
      );
      const values = remaining.length > 0 ? remaining : [groupEntry.dn];
      await client.modify(groupEntry.dn, [
        new Change({
          operation: 'replace',
          modification: new Attribute({ type: attr, values }),
        }),
      ]);
    }
    const updated = (await fetchUserMapped(client, safeDn)).user;
    return { user: updated, enabled, groupDn };
  });
}

/**
 * Mark accounts whose password age exceeded the configured maximum as
 * "must change" so that LDAP-based gates (Jenkins user filter) apply too.
 * Runs only when a policy service account is configured for the default target.
 */
export async function sweepExpiredPasswordPolicies(): Promise<{
  checked: number;
  marked: number;
  skipped: string | null;
}> {
  return runWithContext(defaultRequestContext(), async () => {
    const target = getTarget();
    const account = serviceAccountForTarget(target);
    if (!account || !target.url) return { checked: 0, marked: 0, skipped: 'service-not-configured' };
    const client = newClient({ url: target.url, tlsCaPem: target.tlsCaPem });
    try {
      await client.bind(account.dn, account.password);
      const attrs = ['objectClass', 'uid', 'cn', 'displayName', ...POLICY_ATTRS];
      const entries = await searchEntries(client, target.usersBaseDn, USER_OBJECT_FILTER, attrs);
      let marked = 0;
      for (const entry of entries) {
        const status = passwordPolicyStatus(entry);
        const flag = getFirst(entry, 'lumenPwdMustChange').trim().toLowerCase() === 'true';
        if (status.passwordExpired && !flag) {
          const ok = await applyPasswordPolicy(client, entry.dn, entry, 'expire');
          if (ok) marked += 1;
        }
      }
      return { checked: entries.length, marked, skipped: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[password-policy] expiry sweep failed: ${message}`);
      return { checked: 0, marked: 0, skipped: 'sweep-error' };
    } finally {
      await closeClient(client);
    }
  });
}

export function getServerInfo(): ServerInfo {
  return buildServerInfo(getTarget(), getDiscovered());
}

export async function checkLdapHealth(): Promise<{ ok: boolean; latencyMs: number | null }> {
  const target = tgt();
  if (!target.url) return { ok: false, latencyMs: null };
  const started = performance.now();
  const client = newClient();
  try {
    const password = getContextPassword();
    if (password) await client.bind(tgt().adminDn, password);
    await client.search('', {
      scope: 'base',
      filter: '(objectClass=*)',
      attributes: ['supportedLDAPVersion'],
      sizeLimit: 1,
      timeLimit: 4,
    });
    return { ok: true, latencyMs: Math.round((performance.now() - started) * 10) / 10 };
  } catch {
    return { ok: false, latencyMs: null };
  } finally {
    await closeClient(client);
  }
}

// ---------------------------------------------------------------------------
// Organization tree
// ---------------------------------------------------------------------------

const SYSTEM_OU_LABELS: Record<'users' | 'groups' | 'services', string> = {
  users: '用户',
  groups: '用户组',
  services: '服务账号',
};

const SYSTEM_OU_DESCRIPTIONS: Record<'users' | 'groups' | 'services', string> = {
  users: '目录用户账户与部门组织',
  groups: '团队与访问权限用户组',
  services: '应用与自动化任务的绑定账号',
};

function ouKindOf(dn: string): OuNode['kind'] {
  const lower = normalizeDn(dn);
  if (lower === tgt().usersBaseDnLower) return 'users';
  if (lower === tgt().groupsBaseDnLower) return 'groups';
  if (lower === tgt().servicesBaseDnLower) return 'services';
  return isDnInSubtree(dn, tgt().usersBaseDn) ? 'department' : 'other';
}

function ouDisplayName(entry: Entry, kind: OuNode['kind']): string {
  if (kind === 'users' || kind === 'groups' || kind === 'services') return SYSTEM_OU_LABELS[kind];
  return getFirst(entry, 'ou') || rdnValue(splitDn(entry.dn)[0] ?? '');
}

function ouDisplayDescription(entry: Entry, kind: OuNode['kind']): string {
  const raw = getFirst(entry, 'description');
  if (raw) return raw;
  if (kind === 'users' || kind === 'groups' || kind === 'services') return SYSTEM_OU_DESCRIPTIONS[kind];
  return '';
}

function buildOrgTree(snapshot: Snapshot): OrgTree {
  const nodeMap = new Map<string, OuNode>();
  const directUsers = new Map<string, number>();
  const directGroups = new Map<string, number>();
  const directServices = new Map<string, number>();

  for (const entry of snapshot.ousRaw) {
    const dn = entry.dn;
    const lower = normalizeDn(dn);
    const kind = ouKindOf(dn);
    const isSystem = kind === 'users' || kind === 'groups' || kind === 'services';
    nodeMap.set(lower, {
      dn,
      name: ouDisplayName(entry, kind),
      description: ouDisplayDescription(entry, kind),
      parentDn: parentDn(dn),
      kind,
      isSystem,
      counts: { users: 0, groups: 0, services: 0, ous: 0 },
      children: [],
    });
  }

  for (const user of snapshot.users) {
    const parent = normalizeDn(parentDn(user.dn));
    if (nodeMap.has(parent)) directUsers.set(parent, (directUsers.get(parent) ?? 0) + 1);
  }
  const groupsParent = normalizeDn(tgt().groupsBaseDn);
  const servicesParent = normalizeDn(tgt().servicesBaseDn);
  directGroups.set(groupsParent, snapshot.groupsRaw.length);
  directServices.set(servicesParent, snapshot.servicesRaw.length);

  const tree: OuNode[] = [];
  const rootChildren: OuNode[] = [];
  for (const node of nodeMap.values()) {
    const parentLower = normalizeDn(node.parentDn);
    const parentNode = nodeMap.get(parentLower);
    if (parentNode) parentNode.children.push(node);
    else rootChildren.push(node);
  }

  const sortByName = (a: OuNode, b: OuNode): number => a.name.localeCompare(b.name, 'zh-CN');
  const kindRank = (node: OuNode): number =>
    node.kind === 'users' ? 0 : node.kind === 'groups' ? 1 : node.kind === 'services' ? 2 : 3;

  function aggregate(node: OuNode): void {
    node.children.sort((a, b) => kindRank(a) - kindRank(b) || sortByName(a, b));
    let users = directUsers.get(normalizeDn(node.dn)) ?? 0;
    let groups = directGroups.get(normalizeDn(node.dn)) ?? 0;
    let services = directServices.get(normalizeDn(node.dn)) ?? 0;
    for (const child of node.children) {
      aggregate(child);
      users += child.counts.users;
      groups += child.counts.groups;
      services += child.counts.services;
    }
    node.counts = { users, groups, services, ous: node.children.length };
  }

  rootChildren.sort((a, b) => kindRank(a) - kindRank(b) || sortByName(a, b));
  for (const node of rootChildren) aggregate(node);
  // Preserve desired top-level ordering (users -> groups -> services -> others).
  tree.push(...rootChildren);

  const departments: OuNode[] = [];
  const walk = (nodes: OuNode[]): void => {
    for (const node of nodes) {
      if (node.kind === 'department') departments.push(node);
      if (node.children.length) walk(node.children);
    }
  };
  walk(tree);
  departments.sort(sortByName);

  const totalOus = nodeMap.size;
  const root: OrgTree['root'] = {
    dn: tgt().baseDn,
    name: getFirst(snapshot.baseEntry ?? ({} as Entry), 'o') || disc().organization,
    description: getFirst(snapshot.baseEntry ?? ({} as Entry), 'description'),
    counts: {
      users: snapshot.users.length,
      groups: snapshot.groupsRaw.length,
      services: snapshot.servicesRaw.length,
      ous: totalOus,
    },
  };

  return {
    baseDn: tgt().baseDn,
    usersBaseDn: tgt().usersBaseDn,
    groupsBaseDn: tgt().groupsBaseDn,
    servicesBaseDn: tgt().servicesBaseDn,
    organization: disc().organization,
    root,
    tree,
    departments,
  };
}

export async function getOrgTree(creds: Credentials): Promise<OrgTree> {
  return withClient(creds, async (client) => buildOrgTree(await fetchSnapshot(client)));
}

async function findOuNode(client: Client, dn: string): Promise<{ tree: OrgTree; node: OuNode | null }> {
  const tree = buildOrgTree(await fetchSnapshot(client));
  const wanted = normalizeDn(dn);
  let found: OuNode | null = null;
  const walk = (nodes: OuNode[]): void => {
    for (const node of nodes) {
      if (normalizeDn(node.dn) === wanted) found = node;
      if (node.children.length) walk(node.children);
    }
  };
  walk(tree.tree);
  return { tree, node: found };
}

function flattenNodes(tree: OrgTree): OuNode[] {
  const out: OuNode[] = [];
  const walk = (nodes: OuNode[]): void => {
    for (const node of nodes) {
      out.push(node);
      if (node.children.length) walk(node.children);
    }
  };
  walk(tree.tree);
  return out;
}

// ---------------------------------------------------------------------------
// Overview & system
// ---------------------------------------------------------------------------

export async function getOverview(creds: Credentials): Promise<Record<string, unknown>> {
  const health = await checkLdapHealth();
  const server = {
    ...getServerInfo(),
    online: health.ok,
    latencyMs: health.latencyMs,
    checkedAt: new Date().toISOString(),
  };
  if (!health.ok) {
    return {
      counts: { users: 0, groups: 0, services: 0, departments: 0, ous: 0 },
      usersByDepartment: [],
      groupSizes: [],
      recentUsers: [],
      passwordCoverage: { withPassword: 0, total: 0 },
      server,
    };
  }
  return withClient(creds, async (client) => {
    const snapshot = await fetchSnapshot(client);
    const tree = buildOrgTree(snapshot);
    const usersByDept = new Map<string, { name: string; dn: string; count: number }>();
    for (const node of tree.departments) {
      usersByDept.set(normalizeDn(node.dn), { name: node.name, dn: node.dn, count: 0 });
    }
    const allUsers = snapshot.users.map((u) => mapUser(u.entry, new Map()));
    for (const user of allUsers) {
      if (user.department === '未分组') {
        const key = normalizeDn(tgt().usersBaseDn);
        const current = usersByDept.get(key) ?? { name: '未分组', dn: tgt().usersBaseDn, count: 0 };
        current.count += 1;
        usersByDept.set(key, current);
      } else {
        const key = normalizeDn(user.departmentDn);
        const current = usersByDept.get(key);
        if (current) current.count += 1;
      }
    }
    const departmentRows = [...usersByDept.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'),
    );

    const usersByDn = new Map(snapshot.users.map((u) => [normalizeDn(u.dn), u.summary]));
    const groups = snapshot.groupsRaw.map((entry) => mapGroup(entry, usersByDn));
    const groupSizes = groups
      .map((g) => ({ dn: g.dn, cn: g.cn, category: g.category, count: g.memberCount }))
      .sort((a, b) => b.count - a.count || a.cn.localeCompare(b.cn, 'zh-CN'))
      .slice(0, 6);

    const recentUsers = [...allUsers]
      .sort((a, b) => {
        const bt = b.createdAt ? Date.parse(b.createdAt) : 0;
        const at = a.createdAt ? Date.parse(a.createdAt) : 0;
        return bt - at || a.uid.localeCompare(b.uid);
      })
      .slice(0, 5);

    const withPassword = allUsers.filter((u) => u.hasPassword).length;
    return {
      counts: {
        users: allUsers.length,
        groups: groups.length,
        services: snapshot.servicesRaw.length,
        departments: tree.departments.length,
        ous: tree.root.counts.ous,
      },
      usersByDepartment: departmentRows,
      groupSizes,
      recentUsers,
      passwordCoverage: { withPassword, total: allUsers.length },
      server,
    };
  });
}

export async function getSystemInfo(creds: Credentials, auditEvents: number): Promise<Record<string, unknown>> {
  const health = await checkLdapHealth();
  let info: { counts: { users: number; groups: number; services: number; departments: number; ous: number } } = {
    counts: { users: 0, groups: 0, services: 0, departments: 0, ous: 0 },
  };
  if (health.ok) {
    info = await withClient(creds, async (client) => {
      const snapshot = await fetchSnapshot(client);
      const tree = buildOrgTree(snapshot);
      const usersByDn = new Map(snapshot.users.map((u) => [normalizeDn(u.dn), u.summary]));
      const groups = snapshot.groupsRaw.map((entry) => mapGroup(entry, usersByDn));
      return {
        counts: {
          users: snapshot.users.length,
          groups: groups.length,
          services: snapshot.servicesRaw.length,
          departments: tree.departments.length,
          ous: tree.root.counts.ous,
        },
      };
    });
  }
  return {
    server: {
      ...getServerInfo(),
      online: health.ok,
      latencyMs: health.latencyMs,
      checkedAt: new Date().toISOString(),
    },
    directory: {
      usersBaseDn: tgt().usersBaseDn,
      groupsBaseDn: tgt().groupsBaseDn,
      servicesBaseDn: tgt().servicesBaseDn,
      counts: info.counts,
      policies: {
        groupType: 'groupOfNames',
        userType: 'inetOrgPerson',
        serviceType: 'organizationalRole + simpleSecurityObject',
        passwordHashing: 'SSHA',
      },
    },
    console: {
      name: config.appName,
      version: config.appVersion,
      port: config.port,
      sessionTtlHours: Math.round(config.sessionTtlMs / 3600000),
      startedAt: STARTED_AT,
      auditEvents,
      ldifExport: true,
    },
  };
}

const STARTED_AT = new Date().toISOString();

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

function buildGroupsByUser(groupsRaw: Entry[]): Map<string, UserGroupRef[]> {
  const map = new Map<string, UserGroupRef[]>();
  for (const groupEntry of groupsRaw) {
    const ref: UserGroupRef = {
      dn: groupEntry.dn,
      cn: getFirst(groupEntry, 'cn') || rdnValue(splitDn(groupEntry.dn)[0] ?? ''),
      category: getFirst(groupEntry, 'businessCategory') || '未分类',
    };
    for (const rawMember of groupMembersRaw(groupEntry)) {
      const key = normalizeDn(rawMember);
      const list = map.get(key) ?? [];
      list.push(ref);
      map.set(key, list);
    }
  }
  return map;
}

export async function listUsers(creds: Credentials, params: UserListParams): Promise<Record<string, unknown>> {
  return withClient(creds, async (client) => {
    const q = (params.q ?? '').trim();
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 10));
    const page = Math.max(1, params.page ?? 1);
    let searchBase = tgt().usersBaseDn;
    if (params.departmentDn && params.departmentDn.trim()) {
      const dept = params.departmentDn.trim();
      if (normalizeDn(dept) === tgt().usersBaseDnLower) {
        searchBase = tgt().usersBaseDn;
      } else if (isDnInSubtree(dept, tgt().usersBaseDn)) {
        const deptEntry = await getEntry(client, dept, ['objectClass', 'ou']);
        if (deptEntry && hasObjectClass(deptEntry, 'organizationalUnit')) searchBase = deptEntry.dn;
        else {
          return { items: [], total: 0, page, pageSize, totalPages: 0 };
        }
      } else {
        return { items: [], total: 0, page, pageSize, totalPages: 0 };
      }
    }
    let filter = USER_OBJECT_FILTER;
    if (q) {
      const escaped = escapeFilter(q);
      filter = `(&${USER_OBJECT_FILTER}(|(uid=*${escaped}*)(cn=*${escaped}*)(mail=*${escaped}*)(title=*${escaped}*)(telephoneNumber=*${escaped}*)))`;
    }
    const rawEntries = await searchEntries(client, searchBase, filter, USER_ATTRS);
    let rawUsers = rawEntries.map((entry) => ({
      entry,
      dn: entry.dn,
      uid: getFirst(entry, 'uid') || rdnValue(splitDn(entry.dn)[0] ?? ''),
      summary: toSummaryEntry(entry),
    }));

    // "未分组" means direct children of ou=users only.
    if (params.departmentDn && normalizeDn(params.departmentDn) === tgt().usersBaseDnLower) {
      rawUsers = rawUsers.filter((u) => normalizeDn(parentDn(u.dn)) === tgt().usersBaseDnLower);
    }

    const groupsRaw = await fetchRawGroups(client);
    const groupsByUser = buildGroupsByUser(groupsRaw);
    let users = rawUsers.map((u) => mapUser(u.entry, groupsByUser));

    if (params.groupDn && params.groupDn.trim()) {
      const groupDn = params.groupDn.trim();
      const groupEntry = groupsRaw.find((g) => normalizeDn(g.dn) === normalizeDn(groupDn));
      if (!groupEntry) return { items: [], total: 0, page, pageSize, totalPages: 0 };
      const memberSet = new Set(groupMembersRaw(groupEntry).map(normalizeDn));
      users = users.filter((u) => memberSet.has(normalizeDn(u.dn)));
    }
    if (params.status && params.status !== 'all') {
      users = users.filter((u) => u.status === params.status);
    }

    const sort = params.sort ?? 'name';
    users.sort((a, b) => {
      if (sort === 'created') {
        return (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0) || a.cn.localeCompare(b.cn, 'zh-CN');
      }
      if (sort === 'uid') return a.uid.localeCompare(b.uid);
      return a.cn.localeCompare(b.cn, 'zh-CN') || a.uid.localeCompare(b.uid);
    });

    const total = users.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);
    const safePage = total === 0 ? 1 : Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return {
      items: users.slice(start, start + pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
    };
  });
}

export async function getUser(creds: Credentials, dn: string): Promise<User> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().usersBaseDn, '用户');
    const { user } = await fetchUserMapped(client, safeDn);
    return user;
  });
}

export async function createUser(creds: Credentials, input: CreateUserInput): Promise<User> {
  const uid = cleanName(input.uid, '用户名', 32);
  if (!UID_PATTERN.test(uid)) {
    throw badRequest('用户名需以字母开头，仅可包含字母、数字、点、下划线和连字符（2–32 位）', 'INVALID_UID');
  }
  const cn = cleanName(input.cn, '姓名', 128);
  const sn = cleanName(input.sn || cn, '姓氏', 128);
  const givenName = cleanOptional(input.givenName, '名字', 128) ?? '';
  const mail = validateEmail(cleanOptional(input.mail, '邮箱', 254) ?? '');
  const telephoneNumber = validatePhone(cleanOptional(input.telephoneNumber, '手机号', 64) ?? '');
  const mobile = validatePhone(cleanOptional(input.mobile, '手机号', 64) ?? '');
  const title = cleanOptional(input.title, '职位', 128) ?? '';
  const description = cleanOptional(input.description, '备注', 500) ?? '';
  const employeeNumber = cleanOptional(input.employeeNumber, '工号', 64) ?? '';
  const password = validatePassword(input.password);

  return withClient(creds, async (client) => {
    const deptDn = await validateDepartment(client, input.departmentDn);
    const dn = `uid=${escapeRdnValue(uid)},${deptDn}`;
    const existing = await getEntry(client, dn, ['uid']);
    if (existing) throw conflict('UID_TAKEN', `用户名 ${uid} 已被占用，请更换`);
    const byUid = await searchEntries(client, tgt().usersBaseDn, `(uid=${escapeFilter(uid)})`, ['uid']);
    if (byUid.length > 0) throw conflict('UID_TAKEN', `用户名 ${uid} 已被占用，请更换`);

    const attrs: Record<string, string | string[]> = {
      objectClass: ['top', 'person', 'organizationalPerson', 'inetOrgPerson'],
      uid,
      cn,
      sn,
      displayName: cn,
      userPassword: hashPassword(password),
    };
    if (givenName) attrs.givenName = givenName;
    if (mail) attrs.mail = mail;
    if (telephoneNumber) attrs.telephoneNumber = telephoneNumber;
    if (mobile) attrs.mobile = mobile;
    if (title) attrs.title = title;
    if (description) attrs.description = description;
    if (employeeNumber) attrs.employeeNumber = employeeNumber;
    await client.add(dn, attrs);
    const bound = await verifyBindInternal(dn, password);
    if (!bound) {
      await client.del(dn).catch(() => undefined);
      throw new AppError(500, 'LDAP_ERROR', '用户已创建但初始密码校验失败，已回滚，请稍后重试');
    }
    const createdEntry = await getEntry(client, dn, USER_ATTRS);
    if (createdEntry) await applyPasswordPolicy(client, dn, createdEntry, 'reset');
    return (await fetchUserMapped(client, dn)).user;
  });
}

function userAttrChanges(
  current: Entry,
  updates: Array<{ field: string; attr: string; value?: string; required?: boolean; label: string }>,
): Change[] {
  const changes: Change[] = [];
  for (const update of updates) {
    const { attr, value, required, label } = update;
    const existing = getAll(current, attr);
    if (value === undefined) continue;
    const trimmed = value.trim();
    if (required && !trimmed) {
      throw badRequest(`${label}不能为空`, 'VALIDATION_ERROR');
    }
    if (!trimmed) {
      if (existing.length > 0) {
        changes.push(new Change({ operation: 'delete', modification: new Attribute({ type: attr, values: [] }) }));
      }
      continue;
    }
    if (existing.length === 1 && existing[0] === trimmed) continue;
    changes.push(new Change({ operation: 'replace', modification: new Attribute({ type: attr, values: [trimmed] }) }));
  }
  return changes;
}

export async function updateUser(creds: Credentials, dn: string, input: UpdateUserInput): Promise<User> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().usersBaseDn, '用户');
    const current = await getEntry(client, safeDn, USER_ATTRS);
    if (!current || !hasObjectClass(current, 'inetOrgPerson')) throw notFound('用户不存在或已被删除');
    const uid = getFirst(current, 'uid') || rdnValue(splitDn(current.dn)[0] ?? '');
    const oldParent = parentDn(current.dn);

    const cnInput = cleanOptional(input.cn, '姓名', 128);
    const cn = cnInput === undefined ? undefined : cnInput || undefined;
    if (input.cn !== undefined && !cnInput) throw badRequest('姓名不能为空', 'VALIDATION_ERROR');
    const snInput = cleanOptional(input.sn, '姓氏', 128);
    if (input.sn !== undefined && !snInput) throw badRequest('姓氏不能为空', 'VALIDATION_ERROR');
    const givenName = cleanOptional(input.givenName, '名字', 128);
    const mailRaw = cleanOptional(input.mail, '邮箱', 254);
    const mail = mailRaw === undefined ? undefined : validateEmail(mailRaw);
    const telephoneNumber = cleanOptional(input.telephoneNumber, '手机号', 64);
    const mobile = cleanOptional(input.mobile, '手机号', 64);
    const title = cleanOptional(input.title, '职位', 128);
    const description = cleanOptional(input.description, '备注', 500);
    const employeeNumber = cleanOptional(input.employeeNumber, '工号', 64);

    let targetDept: string | null = null;
    if (input.departmentDn !== undefined) {
      targetDept = await validateDepartment(client, input.departmentDn);
    }
    const moveNeeded = targetDept !== null && normalizeDn(targetDept) !== normalizeDn(oldParent);
    if (moveNeeded && targetDept !== null) {
      const newDn = `uid=${escapeRdnValue(uid)},${targetDept}`;
      if (normalizeDn(newDn) !== normalizeDn(current.dn)) {
        const clash = await getEntry(client, newDn, ['uid']);
        if (clash) throw conflict('UID_TAKEN', '目标部门下已存在同名用户，无法移动');
      }
    }

    const updates: Array<{ field: string; attr: string; value?: string; required?: boolean; label: string }> = [];
    if (cn !== undefined) updates.push({ field: 'cn', attr: 'cn', value: cn, required: true, label: '姓名' });
    if (snInput !== undefined) updates.push({ field: 'sn', attr: 'sn', value: snInput, required: true, label: '姓氏' });
    if (givenName !== undefined) updates.push({ field: 'givenName', attr: 'givenName', value: givenName, label: '名字' });
    if (mail !== undefined) updates.push({ field: 'mail', attr: 'mail', value: mail, label: '邮箱' });
    if (telephoneNumber !== undefined) {
      updates.push({ field: 'telephoneNumber', attr: 'telephoneNumber', value: telephoneNumber, label: '手机号' });
    }
    if (mobile !== undefined) updates.push({ field: 'mobile', attr: 'mobile', value: mobile, label: '手机号' });
    if (title !== undefined) updates.push({ field: 'title', attr: 'title', value: title, label: '职位' });
    if (description !== undefined) updates.push({ field: 'description', attr: 'description', value: description, label: '备注' });
    if (employeeNumber !== undefined) updates.push({ field: 'employeeNumber', attr: 'employeeNumber', value: employeeNumber, label: '工号' });
    const changes = userAttrChanges(current, updates);
    if (cn !== undefined) {
      const currentDisplay = getFirst(current, 'displayName');
      if (currentDisplay !== cn) {
        changes.push(new Change({ operation: 'replace', modification: new Attribute({ type: 'displayName', values: [cn] }) }));
      }
    }

    if (!moveNeeded && changes.length === 0) {
      return (await fetchUserMapped(client, current.dn)).user;
    }

    let workingDn = current.dn;
    let newDn = current.dn;
    let moved = false;
    let affects: Array<{ dn: string; attr: 'member' | 'uniqueMember'; values: string[] }> = [];
    let serviceAffects: Array<{ dn: string; owner: string }> = [];

    if (moveNeeded && targetDept) {
      newDn = `uid=${escapeRdnValue(uid)},${targetDept}`;
      const groupsRaw = await fetchRawGroups(client);
      for (const groupEntry of groupsRaw) {
        const members = groupMembersRaw(groupEntry);
        if (members.some((m) => normalizeDn(m) === normalizeDn(current.dn))) {
          const next = ensureUniqueDn(members.map((m) => (normalizeDn(m) === normalizeDn(current.dn) ? newDn : m)));
          affects.push({ dn: groupEntry.dn, attr: groupMemberAttr(groupEntry), values: next });
        }
      }
      const servicesRaw = await fetchRawServices(client);
      for (const serviceEntry of servicesRaw) {
        const owner = getFirst(serviceEntry, 'roleOccupant');
        if (owner && normalizeDn(owner) === normalizeDn(current.dn)) {
          serviceAffects.push({ dn: serviceEntry.dn, owner });
        }
      }
      try {
        await client.modifyDN(current.dn, newDn);
        moved = true;
        workingDn = newDn;
        for (const affect of affects) {
          await client.modify(affect.dn, [
            new Change({ operation: 'replace', modification: new Attribute({ type: affect.attr, values: affect.values }) }),
          ]);
        }
        for (const service of serviceAffects) {
          await client.modify(service.dn, [
            new Change({ operation: 'replace', modification: new Attribute({ type: 'roleOccupant', values: [newDn] }) }),
          ]);
        }
        if (changes.length > 0) await client.modify(workingDn, changes);
      } catch (error) {
        // Best-effort rollback: restore references, then move the user back.
        for (const affect of affects) {
          const original = await getEntry(client, affect.dn, [affect.attr]);
          if (original) {
            const currentMembers = getAll(original, affect.attr);
            const restored = ensureUniqueDn(
              currentMembers.map((m) => (normalizeDn(m) === normalizeDn(newDn) ? current.dn : m)),
            );
            if (restored.length > 0) {
              await client
                .modify(affect.dn, [
                  new Change({ operation: 'replace', modification: new Attribute({ type: affect.attr, values: restored }) }),
                ])
                .catch(() => undefined);
            }
          }
        }
        for (const service of serviceAffects) {
          await client
            .modify(service.dn, [
              new Change({ operation: 'replace', modification: new Attribute({ type: 'roleOccupant', values: [service.owner] }) }),
            ])
            .catch(() => undefined);
        }
        if (moved) await client.modifyDN(newDn, current.dn).catch(() => undefined);
        throw translateLdapError(error);
      }
      return (await fetchUserMapped(client, newDn)).user;
    }

    await client.modify(current.dn, changes);
    return (await fetchUserMapped(client, current.dn)).user;
  });
}

export async function deleteUser(
  creds: Credentials,
  dn: string,
): Promise<{ dn: string; uid: string; cn: string }> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().usersBaseDn, '用户');
    const current = await getEntry(client, safeDn, USER_ATTRS);
    if (!current || !hasObjectClass(current, 'inetOrgPerson')) throw notFound('用户不存在或已被删除');
    const uid = getFirst(current, 'uid') || rdnValue(splitDn(current.dn)[0] ?? '');
    const cn = getFirst(current, 'cn') || uid;

    const groupsRaw = await fetchRawGroups(client);
    const userKey = normalizeDn(current.dn);
    const affecting: Array<{ entry: Entry; members: string[] }> = [];
    for (const groupEntry of groupsRaw) {
      const selfKey = normalizeDn(groupEntry.dn);
      const members = groupMembersRaw(groupEntry).filter((m) => normalizeDn(m) !== selfKey);
      if (members.some((m) => normalizeDn(m) === userKey)) {
        affecting.push({ entry: groupEntry, members });
      }
    }

    const servicesRaw = await fetchRawServices(client);
    const ownedServices = servicesRaw.filter((entry) => normalizeDn(getFirst(entry, 'roleOccupant')) === userKey);

    for (const affect of affecting) {
      const next = affect.members.filter((m) => normalizeDn(m) !== userKey);
      // Removing the last real member leaves a valid empty group (self placeholder).
      const values = next.length > 0 ? next : [affect.entry.dn];
      await client.modify(affect.entry.dn, [
        new Change({
          operation: 'replace',
          modification: new Attribute({ type: groupMemberAttr(affect.entry), values }),
        }),
      ]);
    }
    for (const service of ownedServices) {
      await client.modify(service.dn, [
        new Change({ operation: 'delete', modification: new Attribute({ type: 'roleOccupant', values: [] }) }),
      ]);
    }
    await client.del(current.dn);
    return { dn: current.dn, uid, cn };
  });
}

export async function resetUserPassword(
  creds: Credentials,
  dn: string,
  options: { password?: string; generate?: boolean },
): Promise<{ generatedPassword?: string; updatedAt: string; mustChangePassword: boolean }> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().usersBaseDn, '用户');
    const current = await getEntry(client, safeDn, USER_ATTRS);
    if (!current || !hasObjectClass(current, 'inetOrgPerson')) throw notFound('用户不存在或已被删除');
    const generate = options.generate === true || !options.password;
    // User passwords are always at least 8 characters; generated resets use the
    // same strong generator as before. (Service credentials keep their own rule.)
    const password = generate ? generatePassword(16) : validatePassword(options.password ?? '');
    const oldValues = getAll(current, 'userPassword');
    await client.modify(current.dn, [
      new Change({ operation: 'replace', modification: new Attribute({ type: 'userPassword', values: [hashPassword(password)] }) }),
    ]);
    const bound = await verifyBindInternal(current.dn, password);
    if (!bound) {
      if (oldValues.length > 0) {
        await client
          .modify(current.dn, [
            new Change({ operation: 'replace', modification: new Attribute({ type: 'userPassword', values: oldValues }) }),
          ])
          .catch(() => undefined);
      }
      throw new AppError(500, 'LDAP_ERROR', '密码写入后校验失败，已尝试恢复原密码，请稍后重试');
    }
    const fresh = await getEntry(client, current.dn, USER_ATTRS);
    const policyApplied = fresh ? await applyPasswordPolicy(client, current.dn, fresh, 'reset') : false;
    return {
      ...(generate ? { generatedPassword: password } : {}),
      updatedAt: new Date().toISOString(),
      mustChangePassword: policyApplied,
    };
  });
}

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

export async function listGroups(
  creds: Credentials,
  params: { q?: string; category?: string },
): Promise<{ items: Group[]; total: number }> {
  return withClient(creds, async (client) => {
    const groupsRaw = await fetchRawGroups(client);
    const usersByDn = await fetchUserIndex(client);
    const q = (params.q ?? '').trim().toLowerCase();
    const category = (params.category ?? '').trim();
    let groups = groupsRaw.map((entry) => mapGroup(entry, usersByDn));
    if (q) {
      groups = groups.filter(
        (g) => g.cn.toLowerCase().includes(q) || g.description.toLowerCase().includes(q),
      );
    }
    if (category && category !== 'all') {
      groups = groups.filter((g) => g.category === category);
    }
    groups.sort((a, b) => a.cn.localeCompare(b.cn, 'zh-CN'));
    return { items: groups, total: groups.length };
  });
}

export async function getGroup(creds: Credentials, dn: string): Promise<Group> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().groupsBaseDn, '用户组');
    const entry = await getEntry(client, safeDn, GROUP_ATTRS);
    if (!entry || !(hasObjectClass(entry, 'groupOfNames') || hasObjectClass(entry, 'groupOfUniqueNames'))) {
      throw notFound('用户组不存在或已被删除');
    }
    const usersByDn = await fetchUserIndex(client);
    return mapGroup(entry, usersByDn);
  });
}

function validateGroupCn(value: string): string {
  const cn = cleanName(value, '用户组名称', 64);
  if (/[\\,=+"<>;/\0]/.test(cn) || /[\r\n]/.test(cn) || cn.startsWith('#') || cn.endsWith(' ')) {
    throw badRequest('用户组名称不能包含 , = + " \\ < > ; / 等特殊字符', 'INVALID_GROUP_NAME');
  }
  return cn;
}

function validateCategory(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 32) throw badRequest('分类长度不能超过 32 个字符', 'VALIDATION_ERROR');
  return trimmed;
}

export async function createGroup(creds: Credentials, input: CreateGroupInput): Promise<Group> {
  const cn = validateGroupCn(input.cn);
  const description = cleanOptional(input.description, '描述', 500) ?? '';
  const category = validateCategory(input.category) || '未分类';
  const rawMembers = Array.isArray(input.members) ? input.members : [];
  return withClient(creds, async (client) => {
    const members = await validateGroupMembers(client, rawMembers);
    const dn = `cn=${escapeRdnValue(cn)},${tgt().groupsBaseDn}`;
    const existing = await getEntry(client, dn, ['cn']);
    if (existing) throw conflict('GROUP_EXISTS', `用户组「${cn}」已存在`);
    const attrs: Record<string, string | string[]> = {
      objectClass: ['top', 'groupOfNames'],
      cn,
      // Schema-safe empty group: self DN as placeholder, filtered by mapGroup.
      member: members.length > 0 ? members : [dn],
      businessCategory: category,
    };
    if (description) attrs.description = description;
    await client.add(dn, attrs);
    const usersByDn = await fetchUserIndex(client);
    const entry = await getEntry(client, dn, GROUP_ATTRS);
    if (!entry) throw new AppError(500, 'INTERNAL', '用户组创建后读取失败');
    return mapGroup(entry, usersByDn);
  });
}

export async function updateGroup(creds: Credentials, dn: string, input: UpdateGroupInput): Promise<Group> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().groupsBaseDn, '用户组');
    const current = await getEntry(client, safeDn, GROUP_ATTRS);
    if (!current || !(hasObjectClass(current, 'groupOfNames') || hasObjectClass(current, 'groupOfUniqueNames'))) {
      throw notFound('用户组不存在或已被删除');
    }
    const changes: Change[] = [];
    if (input.description !== undefined) {
      const description = cleanOptional(input.description, '描述', 500) ?? '';
      if (description) {
        changes.push(new Change({ operation: 'replace', modification: new Attribute({ type: 'description', values: [description] }) }));
      } else if (hasAttr(current, 'description')) {
        changes.push(new Change({ operation: 'delete', modification: new Attribute({ type: 'description', values: [] }) }));
      }
    }
    if (input.category !== undefined) {
      const category = validateCategory(input.category) ?? '';
      if (category && category !== '未分类') {
        if (getFirst(current, 'businessCategory') !== category) {
          changes.push(
            new Change({ operation: 'replace', modification: new Attribute({ type: 'businessCategory', values: [category] }) }),
          );
        }
      } else if (hasAttr(current, 'businessCategory')) {
        changes.push(new Change({ operation: 'delete', modification: new Attribute({ type: 'businessCategory', values: [] }) }));
      }
    }
    if (input.members !== undefined) {
      const members = await validateGroupMembers(client, input.members);
      const attr = groupMemberAttr(current);
      const values = members.length > 0 ? members : [current.dn];
      changes.push(new Change({ operation: 'replace', modification: new Attribute({ type: attr, values }) }));
    }
    if (changes.length > 0) await client.modify(current.dn, changes);
    const usersByDn = await fetchUserIndex(client);
    const updated = await getEntry(client, current.dn, GROUP_ATTRS);
    if (!updated) throw new AppError(500, 'INTERNAL', '用户组更新后读取失败');
    return mapGroup(updated, usersByDn);
  });
}

export async function deleteGroup(creds: Credentials, dn: string): Promise<{ dn: string; cn: string }> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().groupsBaseDn, '用户组');
    const entry = await getEntry(client, safeDn, ['cn', 'objectClass']);
    if (!entry || !(hasObjectClass(entry, 'groupOfNames') || hasObjectClass(entry, 'groupOfUniqueNames'))) {
      throw notFound('用户组不存在或已被删除');
    }
    const cn = getFirst(entry, 'cn') || rdnValue(splitDn(entry.dn)[0] ?? '');
    const adminGroupDn = ldapAdminGroupDn();
    if (adminGroupDn && normalizeDn(entry.dn) === normalizeDn(adminGroupDn)) {
      throw badRequest('LDAP 管理员组用于目录委托授权，不能删除；可先移除组内成员或保留该组', 'ADMIN_GROUP_PROTECTED');
    }
    await client.del(entry.dn);
    return { dn: entry.dn, cn };
  });
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export async function listServices(creds: Credentials, params: { q?: string }): Promise<{ items: Service[]; total: number }> {
  return withClient(creds, async (client) => {
    const servicesRaw = await fetchRawServices(client);
    const usersByDn = await fetchUserIndex(client);
    const q = (params.q ?? '').trim().toLowerCase();
    let services = servicesRaw.map((entry) => mapService(entry, usersByDn));
    if (q) {
      services = services.filter(
        (s) => s.cn.toLowerCase().includes(q) || s.description.toLowerCase().includes(q) || (s.owner?.cn ?? '').toLowerCase().includes(q),
      );
    }
    services.sort((a, b) => a.cn.localeCompare(b.cn));
    return { items: services, total: services.length };
  });
}

export async function getService(creds: Credentials, dn: string): Promise<Service> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().servicesBaseDn, '服务账号');
    const entry = await getEntry(client, safeDn, SERVICE_ATTRS);
    if (!entry || !hasObjectClass(entry, 'organizationalRole')) throw notFound('服务账号不存在或已被删除');
    const usersByDn = await fetchUserIndex(client);
    return mapService(entry, usersByDn);
  });
}

function validateServiceCn(value: string): string {
  const cn = cleanName(value, '服务账号名称', 32);
  if (!SERVICE_CN_PATTERN.test(cn)) {
    throw badRequest('服务账号名称需以字母开头，仅可包含字母、数字、点、下划线和连字符（2–32 位）', 'INVALID_SERVICE_NAME');
  }
  return cn;
}

export async function createService(
  creds: Credentials,
  input: CreateServiceInput,
): Promise<{ service: Service; generatedPassword?: string }> {
  const cn = validateServiceCn(input.cn);
  const description = cleanOptional(input.description, '用途描述', 500) ?? '';
  const generate = !input.password;
  const password = generate ? generatePassword(16) : validateServicePassword(input.password ?? '');
  return withClient(creds, async (client) => {
    const ownerDn = await validateOwner(client, input.ownerDn);
    const dn = `cn=${escapeRdnValue(cn)},${tgt().servicesBaseDn}`;
    const existing = await getEntry(client, dn, ['cn']);
    if (existing) throw conflict('SERVICE_EXISTS', `服务账号「${cn}」已存在`);
    const attrs: Record<string, string | string[]> = {
      objectClass: ['top', 'organizationalRole', 'simpleSecurityObject'],
      cn,
      userPassword: hashPassword(password),
    };
    if (description) attrs.description = description;
    if (ownerDn) attrs.roleOccupant = ownerDn;
    await client.add(dn, attrs);
    const bound = await verifyBindInternal(dn, password);
    if (!bound) {
      await client.del(dn).catch(() => undefined);
      throw new AppError(500, 'LDAP_ERROR', '服务账号创建后凭据校验失败，已回滚，请稍后重试');
    }
    const usersByDn = await fetchUserIndex(client);
    const entry = await getEntry(client, dn, SERVICE_ATTRS);
    if (!entry) throw new AppError(500, 'INTERNAL', '服务账号创建后读取失败');
    return {
      service: mapService(entry, usersByDn),
      ...(generate ? { generatedPassword: password } : {}),
    };
  });
}

export async function updateService(creds: Credentials, dn: string, input: UpdateServiceInput): Promise<Service> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().servicesBaseDn, '服务账号');
    const current = await getEntry(client, safeDn, SERVICE_ATTRS);
    if (!current || !hasObjectClass(current, 'organizationalRole')) throw notFound('服务账号不存在或已被删除');
    const changes: Change[] = [];
    if (input.description !== undefined) {
      const description = cleanOptional(input.description, '用途描述', 500) ?? '';
      if (description) {
        changes.push(new Change({ operation: 'replace', modification: new Attribute({ type: 'description', values: [description] }) }));
      } else if (hasAttr(current, 'description')) {
        changes.push(new Change({ operation: 'delete', modification: new Attribute({ type: 'description', values: [] }) }));
      }
    }
    if (input.ownerDn !== undefined) {
      const ownerDn = await validateOwner(client, input.ownerDn);
      if (ownerDn) {
        changes.push(new Change({ operation: 'replace', modification: new Attribute({ type: 'roleOccupant', values: [ownerDn] }) }));
      } else if (hasAttr(current, 'roleOccupant')) {
        changes.push(new Change({ operation: 'delete', modification: new Attribute({ type: 'roleOccupant', values: [] }) }));
      }
    }
    if (changes.length > 0) await client.modify(current.dn, changes);
    const usersByDn = await fetchUserIndex(client);
    const updated = await getEntry(client, current.dn, SERVICE_ATTRS);
    if (!updated) throw new AppError(500, 'INTERNAL', '服务账号更新后读取失败');
    return mapService(updated, usersByDn);
  });
}

export async function resetServicePassword(
  creds: Credentials,
  dn: string,
  options: { password?: string; generate?: boolean },
): Promise<{ generatedPassword?: string; updatedAt: string }> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().servicesBaseDn, '服务账号');
    const current = await getEntry(client, safeDn, SERVICE_ATTRS);
    if (!current || !hasObjectClass(current, 'organizationalRole')) throw notFound('服务账号不存在或已被删除');
    const generate = options.generate === true || !options.password;
    const password = generate ? generatePassword(16) : validateServicePassword(options.password ?? '');
    const oldValues = getAll(current, 'userPassword');
    await client.modify(current.dn, [
      new Change({ operation: 'replace', modification: new Attribute({ type: 'userPassword', values: [hashPassword(password)] }) }),
    ]);
    const bound = await verifyBindInternal(current.dn, password);
    if (!bound) {
      if (oldValues.length > 0) {
        await client
          .modify(current.dn, [
            new Change({ operation: 'replace', modification: new Attribute({ type: 'userPassword', values: oldValues }) }),
          ])
          .catch(() => undefined);
      }
      throw new AppError(500, 'LDAP_ERROR', '凭据写入后校验失败，已尝试恢复原凭据，请稍后重试');
    }
    return {
      ...(generate ? { generatedPassword: password } : {}),
      updatedAt: new Date().toISOString(),
    };
  });
}

export async function deleteService(creds: Credentials, dn: string): Promise<{ dn: string; cn: string }> {
  return withClient(creds, async (client) => {
    const safeDn = assertInSubtree(dn, tgt().servicesBaseDn, '服务账号');
    const entry = await getEntry(client, safeDn, ['cn', 'objectClass']);
    if (!entry || !hasObjectClass(entry, 'organizationalRole')) throw notFound('服务账号不存在或已被删除');
    const cn = getFirst(entry, 'cn') || rdnValue(splitDn(entry.dn)[0] ?? '');
    await client.del(entry.dn);
    return { dn: entry.dn, cn };
  });
}

// ---------------------------------------------------------------------------
// OUs
// ---------------------------------------------------------------------------

function validateOuName(value: string): string {
  const name = cleanName(value, '部门名称', 64);
  if (/[\\,=+"<>;/\0]/.test(name) || /[\r\n]/.test(name) || name.startsWith('#') || name.endsWith(' ')) {
    throw badRequest('部门名称不能包含 , = + " \\ < > ; / 等特殊字符', 'INVALID_OU_NAME');
  }
  return name;
}

export async function createOu(creds: Credentials, input: CreateOuInput): Promise<OuNode> {
  const name = validateOuName(input.name);
  const description = cleanOptional(input.description, '描述', 500) ?? '';
  return withClient(creds, async (client) => {
    let parent = tgt().usersBaseDn;
    if (input.parentDn && input.parentDn.trim()) {
      parent = input.parentDn.trim();
      if (!isDnInSubtree(parent, tgt().usersBaseDn)) {
        throw badRequest('上级部门必须是用户组织单元或其子部门', 'INVALID_PARENT');
      }
      if (normalizeDn(parent) !== tgt().usersBaseDnLower) {
        const parentEntry = await getEntry(client, parent, ['objectClass', 'ou']);
        if (!parentEntry || !hasObjectClass(parentEntry, 'organizationalUnit')) {
          throw badRequest('上级部门不存在，请刷新后重试', 'INVALID_PARENT');
        }
        parent = parentEntry.dn;
      }
    }
    const dn = `ou=${escapeRdnValue(name)},${parent}`;
    const existing = await getEntry(client, dn, ['ou']);
    if (existing) throw conflict('OU_EXISTS', `该上级部门下已存在「${name}」`);
    const dup = await searchEntries(client, parent, `(&(objectClass=organizationalUnit)(ou=${escapeFilter(name)}))`, ['ou']);
    if (dup.length > 0) throw conflict('OU_EXISTS', `该上级部门下已存在「${name}」`);
    const attrs: Record<string, string | string[]> = {
      objectClass: ['top', 'organizationalUnit'],
      ou: name,
    };
    if (description) attrs.description = description;
    await client.add(dn, attrs);
    const { node } = await findOuNode(client, dn);
    if (!node) throw new AppError(500, 'INTERNAL', '部门创建后读取失败');
    return node;
  });
}

export async function updateOu(
  creds: Credentials,
  dn: string,
  input: { description?: string },
): Promise<OuNode> {
  return withClient(creds, async (client) => {
    const safeDn = assertSafeDn(dn, '部门');
    if (!isDnInSubtree(safeDn, tgt().baseDn)) throw notFound('部门不存在');
    const entry = await getEntry(client, safeDn, ['objectClass', 'description', 'ou']);
    if (!entry || !hasObjectClass(entry, 'organizationalUnit')) throw notFound('部门不存在或已被删除');
    if (input.description !== undefined) {
      const description = cleanOptional(input.description, '描述', 500) ?? '';
      if (description) {
        await client.modify(entry.dn, [
          new Change({ operation: 'replace', modification: new Attribute({ type: 'description', values: [description] }) }),
        ]);
      } else if (hasAttr(entry, 'description')) {
        await client.modify(entry.dn, [
          new Change({ operation: 'delete', modification: new Attribute({ type: 'description', values: [] }) }),
        ]);
      }
    }
    const { node } = await findOuNode(client, entry.dn);
    if (!node) throw notFound('部门不存在或已被删除');
    return node;
  });
}

export async function deleteOu(creds: Credentials, dn: string): Promise<{ dn: string; name: string }> {
  return withClient(creds, async (client) => {
    const safeDn = assertSafeDn(dn, '部门');
    if (!isDnInSubtree(safeDn, tgt().baseDn)) throw notFound('部门不存在');
    const { node } = await findOuNode(client, safeDn);
    if (!node) throw notFound('部门不存在或已被删除');
    if (node.isSystem || !isDnInSubtree(node.dn, tgt().usersBaseDn)) {
      throw conflict('SYSTEM_OU', '系统组织单元（用户 / 用户组 / 服务账号）不可删除');
    }
    if (node.counts.users > 0 || node.counts.ous > 0 || node.counts.groups > 0 || node.counts.services > 0) {
      throw conflict('OU_NOT_EMPTY', '该部门下仍有用户或子部门，请先移出后再删除', {
        users: node.counts.users,
        ous: node.counts.ous,
      });
    }
    await client.del(node.dn);
    return { dn: node.dn, name: node.name };
  });
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export async function searchDirectory(creds: Credentials, rawQuery: string): Promise<Record<string, unknown>> {
  const q = (rawQuery ?? '').trim().toLowerCase();
  const empty = { query: rawQuery ?? '', users: [], groups: [], services: [], ous: [] };
  if (!q) return empty;
  return withClient(creds, async (client) => {
    const snapshot = await fetchSnapshot(client);
    const usersByDn = new Map(snapshot.users.map((u) => [normalizeDn(u.dn), u.summary]));
    const users = snapshot.users
      .filter(({ summary }) =>
        [summary.uid, summary.cn, summary.mail, summary.title, summary.department].some((v) => v.toLowerCase().includes(q)),
      )
      .slice(0, 6)
      .map(({ summary }) => summary);
    const groups = snapshot.groupsRaw
      .map((entry) => mapGroup(entry, usersByDn))
      .filter((g) => [g.cn, g.description, g.category].some((v) => v.toLowerCase().includes(q)))
      .slice(0, 6)
      .map((g) => ({ dn: g.dn, cn: g.cn, description: g.description, category: g.category, memberCount: g.memberCount }));
    const services = snapshot.servicesRaw
      .map((entry) => mapService(entry, usersByDn))
      .filter((s) => [s.cn, s.description, s.owner?.cn ?? ''].some((v) => v.toLowerCase().includes(q)))
      .slice(0, 6)
      .map((s) => ({ dn: s.dn, cn: s.cn, description: s.description }));
    const ous = snapshot.ousRaw
      .map((entry) => {
        const dn = entry.dn;
        const kind = ouKindOf(dn);
        return {
          dn,
          name: ouDisplayName(entry, kind),
          rawName: getFirst(entry, 'ou') || rdnValue(splitDn(dn)[0] ?? ''),
          description: ouDisplayDescription(entry, kind),
          kind,
        };
      })
      .filter((o) => [o.name, o.rawName, o.description].some((v) => v.toLowerCase().includes(q)))
      .slice(0, 6)
      .map(({ rawName: _rawName, ...rest }) => rest);
    return { query: rawQuery, users, groups, services, ous };
  });
}

// ---------------------------------------------------------------------------
// LDIF export
// ---------------------------------------------------------------------------

function foldLdifLine(line: string): string {
  if (line.length <= 76) return line;
  const parts: string[] = [];
  let remaining = line;
  let first = true;
  while (remaining.length > 0) {
    const size = first ? 76 : 75;
    parts.push((first ? '' : ' ') + remaining.slice(0, size));
    remaining = remaining.slice(size);
    first = false;
  }
  return parts.join('\n');
}

function isSafeLdifValue(value: string): boolean {
  if (value.length === 0) return false;
  if (!/^[\x20-\x7E]*$/.test(value)) return false;
  if (/^[ :<]/.test(value)) return false;
  return true;
}

function ldifValueLine(attr: string, value: string): string {
  if (isSafeLdifValue(value)) return foldLdifLine(`${attr}: ${value}`);
  return foldLdifLine(`${attr}:: ${Buffer.from(value, 'utf8').toString('base64')}`);
}

export async function exportLdif(creds: Credentials): Promise<string> {
  return withClient(creds, async (client) => {
    const result = await client.search(tgt().baseDn, {
      scope: 'sub',
      filter: '(objectClass=*)',
      attributes: ['*'],
      sizeLimit: 20000,
      timeLimit: 30,
    });
    const entries = result.searchEntries;
    const lines: string[] = [
      'version: 1',
      '',
      `# Lumen LDAP export`,
      `# Base DN: ${tgt().baseDn}`,
      `# Exported at: ${new Date().toISOString()}`,
      '# WARNING: contains userPassword hashes. Handle as sensitive data.',
      '',
    ];
    const skip = new Set(['*', '+', 'dn', 'entryuuid', 'creatorsname', 'createtimestamp', 'entrycsn', 'modifiersname', 'modifytimestamp', 'structuralobjectclass', 'subschemasubentry', 'hassubordinates']);
    for (const entry of entries) {
      lines.push(ldifValueLine('dn', entry.dn));
      const keys = Object.keys(entry).filter((key) => !skip.has(key.toLowerCase()));
      keys.sort((a, b) => {
        if (a.toLowerCase() === 'objectclass') return -1;
        if (b.toLowerCase() === 'objectclass') return 1;
        return a.localeCompare(b);
      });
      for (const key of keys) {
        const raw = entry[key];
        if (raw === undefined) continue;
        const values = (Array.isArray(raw) ? raw : [raw]).filter((v) => v !== undefined && v !== null);
        for (const value of values) {
          if (Buffer.isBuffer(value)) {
            if (value.length === 0) continue;
            lines.push(foldLdifLine(`${key}:: ${value.toString('base64')}`));
            continue;
          }
          const text = String(value);
          if (text.length === 0) continue;
          lines.push(ldifValueLine(key, text));
        }
      }
      lines.push('');
    }
    return lines.join('\n');
  });
}

// Expose a few helpers for tests.
export const _internal = {
  hashPassword,
  generatePassword,
  escapeFilter,
  escapeRdnValue,
  parentDn,
  rdnValue,
  parseLdapTime,
};
