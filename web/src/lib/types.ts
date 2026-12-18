/* Lumen LDAP Console — API contract types (docs/API.md v1.1, manual multi-connection) */

export interface ServerInfo {
  /** Display name of the connection (login input, or org name / host fallback). */
  connectionName?: string;
  baseDn: string;
  organization: string;
  adminDn: string;
  usersBaseDn?: string;
  groupsBaseDn?: string;
  servicesBaseDn?: string;
  host: string;
  port: number;
  ldapUrl: string;
  ldapsUrl?: string | null;
  /** RootDSE vendor name; `product` is an alias kept for compatibility. */
  name?: string;
  product: string;
  version?: string;
  protocol?: string;
  tls: boolean;
  tlsCaConfigured?: boolean;
  /** True when the current session targets the server's default connection. */
  default?: boolean;
  /** Group (cn) whose members are delegated LDAP administrators; null disables the feature. */
  ldapAdminGroup?: string | null;
  /** Password lifetime in days (policy metadata; default 180). */
  passwordMaxAgeDays?: number;
  /** Minimum password length enforced by self-service / admin forms. */
  passwordMinLength?: number;
  online?: boolean;
  latencyMs?: number | null;
  checkedAt?: string;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  ldap: { ok: boolean; latencyMs: number | null };
  time: string;
}

export interface SessionUser {
  dn: string;
  name: string;
  role: string;
  initials: string;
  canAdmin?: boolean;
  mustChangePassword?: boolean;
  passwordExpired?: boolean;
  passwordExpiresAt?: string | null;
}

/** Prefill for the login form (server env defaults; never contains secrets/CA). */
export interface SessionDefaults {
  name?: string;
  url?: string;
  baseDn?: string;
  adminDn?: string;
  usersBaseDn?: string;
  groupsBaseDn?: string;
  servicesBaseDn?: string;
  autoProvision?: boolean;
}

export interface SessionData {
  authenticated: boolean;
  user?: SessionUser;
  csrfToken?: string;
  server?: ServerInfo;
  defaults?: SessionDefaults;
}

/** Connection payload accepted by POST /api/auth/login (`connection` is optional). */
export interface LoginConnectionInput {
  name?: string;
  url?: string;
  baseDn?: string;
  usersBaseDn?: string;
  groupsBaseDn?: string;
  servicesBaseDn?: string;
  tlsCaPem?: string;
  autoProvision?: boolean;
}

export interface LoginRequest {
  dn: string;
  password: string;
  connection?: LoginConnectionInput;
}

export interface LoginData {
  authenticated: boolean;
  user: SessionUser;
  csrfToken: string;
  server: ServerInfo;
  passwordChanged?: boolean;
}

export interface UserLoginRequest {
  username: string;
  password: string;
}

export interface SessionPasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface PasswordChangeResult {
  dn: string;
  uid: string;
  cn: string;
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordChangedAt: string | null;
  passwordExpiresAt: string | null;
  policyApplied?: boolean;
}

export type UserStatus = 'active' | 'no-password' | 'locked' | string;

export interface UserGroupRef {
  dn: string;
  cn: string;
  category?: string;
}

export interface User {
  dn: string;
  uid: string;
  cn: string;
  sn?: string;
  givenName?: string;
  mail?: string;
  telephoneNumber?: string;
  mobile?: string;
  title?: string;
  department?: string;
  departmentDn?: string;
  description?: string;
  employeeNumber?: string;
  groups?: UserGroupRef[];
  hasPassword?: boolean;
  locked?: boolean;
  status?: UserStatus;
  /** Delegated LDAP administrator (member of the configured admin group). */
  ldapAdmin?: boolean;
  mustChangePassword?: boolean;
  passwordExpired?: boolean;
  passwordChangedAt?: string | null;
  passwordExpiresAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface GroupMember {
  dn: string;
  uid: string;
  cn: string;
  mail?: string;
  title?: string;
  department?: string;
}

export interface Group {
  dn: string;
  cn: string;
  description?: string;
  category?: string;
  members?: GroupMember[];
  memberCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ServiceOwner {
  dn: string;
  uid?: string;
  cn: string;
  mail?: string;
  title?: string;
  department?: string;
}

export interface Service {
  dn: string;
  cn: string;
  description?: string;
  ownerDn?: string | null;
  owner?: ServiceOwner | null;
  hasPassword?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface OUCounts {
  users: number;
  groups: number;
  services: number;
  ous: number;
}

export type OUKind = 'users' | 'groups' | 'services' | 'department' | 'other' | string;

export interface OUNode {
  dn: string;
  name: string;
  description?: string;
  parentDn?: string;
  kind: OUKind;
  isSystem?: boolean;
  counts: OUCounts;
  children?: OUNode[];
}

export interface OUData {
  baseDn: string;
  usersBaseDn: string;
  groupsBaseDn: string;
  servicesBaseDn: string;
  organization: string;
  root: {
    dn: string;
    name: string;
    description?: string;
    counts: OUCounts;
  };
  tree: OUNode[];
  departments: OUNode[];
}

export type AuditCategory = 'auth' | 'user' | 'group' | 'service' | 'ou' | 'system' | string;

export interface AuditEvent {
  id: string;
  ts: string;
  actor: string;
  actorName?: string;
  category: AuditCategory;
  action: string;
  actionLabel?: string;
  target?: string;
  targetDn?: string;
  result: 'success' | 'failure' | string;
  ip?: string;
  detail?: string;
  /** Connection the event was recorded on (e.g. "Test Org · ldap://host:389"). */
  connection?: string;
}

export interface AuditStats {
  today: number;
  week: number;
  failures: number;
  logins: number;
}

export interface AuditCategoryCount {
  key: string;
  label: string;
  count: number;
}

export interface AuditData {
  items: AuditEvent[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  stats: AuditStats;
  categories: AuditCategoryCount[];
}

export interface OverviewData {
  generatedAt?: string;
  server: ServerInfo & { online?: boolean; latencyMs?: number | null; checkedAt?: string };
  counts: { users: number; groups: number; services: number; departments: number; ous: number };
  usersByDepartment: { name: string; dn: string; count: number }[];
  groupSizes: { dn: string; cn: string; category?: string; count: number }[];
  recentUsers: User[];
  recentAudit: AuditEvent[];
  activity: { date: string; label: string; count: number }[];
  passwordCoverage: { withPassword: number; total: number };
}

export interface SystemData {
  server: ServerInfo & {
    online: boolean;
    latencyMs: number | null;
    checkedAt?: string;
  };
  directory: {
    usersBaseDn: string;
    groupsBaseDn: string;
    servicesBaseDn: string;
    counts: { users: number; groups: number; services: number; departments: number; ous: number };
    policies?: {
      groupType?: string;
      userType?: string;
      serviceType?: string;
      passwordHashing?: string;
    };
  };
  console: {
    name: string;
    version: string;
    port: number;
    sessionTtlHours: number;
    startedAt?: string;
    auditEvents?: number;
    ldifExport?: boolean;
  };
}

export interface SearchUser {
  dn: string;
  uid: string;
  cn: string;
  mail?: string;
  title?: string;
  department?: string;
}

export interface SearchGroup {
  dn: string;
  cn: string;
  description?: string;
  category?: string;
  memberCount?: number;
}

export interface SearchService {
  dn: string;
  cn: string;
  description?: string;
}

export interface SearchOu {
  dn: string;
  name: string;
  description?: string;
  kind?: string;
}

export interface SearchResults {
  query: string;
  users: SearchUser[];
  groups: SearchGroup[];
  services: SearchService[];
  ous: SearchOu[];
}

export interface UsersPage {
  items: User[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface GroupsPage {
  items: Group[];
  total: number;
}

export interface ServicesPage {
  items: Service[];
  total: number;
}

export interface PasswordResetResult {
  generatedPassword?: string;
  updatedAt?: string;
  /** True when the target must change this password at next login. */
  mustChangePassword?: boolean;
  /** Existing sessions invalidated by the reset. */
  sessionsInvalidated?: number;
}

export interface DeleteUserResult {
  ok: boolean;
}
