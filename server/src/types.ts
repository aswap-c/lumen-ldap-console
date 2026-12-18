export interface ConnectionTarget {
  name: string;
  url: string;
  baseDn: string;
  adminDn: string;
  usersBaseDn: string;
  groupsBaseDn: string;
  servicesBaseDn: string;
  baseDnLower: string;
  usersBaseDnLower: string;
  groupsBaseDnLower: string;
  servicesBaseDnLower: string;
  host: string;
  port: number;
  tls: boolean;
  tlsCaPem: string;
  isDefault: boolean;
  autoProvision?: boolean;
}

export interface DiscoveredInfo {
  organization: string;
  product: string;
  version: string;
  protocol: string;
}

export interface ConnectionInput {
  name?: string;
  url?: string;
  baseDn?: string;
  usersBaseDn?: string;
  groupsBaseDn?: string;
  servicesBaseDn?: string;
  tlsCaPem?: string;
  autoProvision?: boolean;
}

export interface ConnectionDefaults {
  name: string;
  url: string;
  baseDn: string;
  adminDn: string;
  usersBaseDn: string;
  groupsBaseDn: string;
  servicesBaseDn: string;
  autoProvision: boolean;
}

export interface RequestContext {
  target: ConnectionTarget;
  discovered: DiscoveredInfo;
  password?: string;
  connectionLabel: string;
  actorDn?: string;
  actorName?: string;
}

export interface ServerInfo {
  connectionName: string;
  baseDn: string;
  organization: string;
  adminDn: string;
  usersBaseDn: string;
  groupsBaseDn: string;
  servicesBaseDn: string;
  host: string;
  port: number;
  ldapUrl: string;
  ldapsUrl: string | null;
  name: string;
  product: string;
  version: string;
  protocol: string;
  tls: boolean;
  tlsCaConfigured: boolean;
  default: boolean;
  /** Group (cn under groups container) whose members are directory admins; null disables delegation. */
  ldapAdminGroup: string | null;
  passwordMaxAgeDays: number;
  passwordMinLength: number;
  online?: boolean;
  latencyMs?: number | null;
  checkedAt?: string;
}

export interface UserGroupRef {
  dn: string;
  cn: string;
  category: string;
}

export interface User {
  dn: string;
  uid: string;
  cn: string;
  sn: string;
  givenName: string;
  mail: string;
  telephoneNumber: string;
  mobile: string;
  title: string;
  department: string;
  departmentDn: string;
  description: string;
  employeeNumber: string;
  groups: UserGroupRef[];
  hasPassword: boolean;
  locked: boolean;
  status: 'active' | 'no-password' | 'locked';
  /** True when the user is a member of the configured LDAP admin group. */
  ldapAdmin: boolean;
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordChangedAt: string | null;
  passwordExpiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PasswordPolicyStatus {
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordChangedAt: string | null;
  passwordExpiresAt: string | null;
}

export interface UserSummary {
  dn: string;
  uid: string;
  cn: string;
  mail: string;
  title: string;
  department: string;
}

export interface GroupMember extends UserSummary {}

export interface Group {
  dn: string;
  cn: string;
  description: string;
  category: string;
  members: GroupMember[];
  memberCount: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface Service {
  dn: string;
  cn: string;
  description: string;
  ownerDn: string;
  owner: UserSummary | null;
  hasPassword: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OuCounts {
  users: number;
  groups: number;
  services: number;
  ous: number;
}

export interface OuNode {
  dn: string;
  name: string;
  description: string;
  parentDn: string;
  kind: 'users' | 'groups' | 'services' | 'department' | 'other';
  isSystem: boolean;
  counts: OuCounts;
  children: OuNode[];
}

export interface RootCounts {
  users: number;
  groups: number;
  services: number;
  ous: number;
}

export interface OrgTree {
  baseDn: string;
  usersBaseDn: string;
  groupsBaseDn: string;
  servicesBaseDn: string;
  organization: string;
  root: {
    dn: string;
    name: string;
    description: string;
    counts: RootCounts;
  };
  tree: OuNode[];
  departments: OuNode[];
}

export type AuditCategory = 'auth' | 'user' | 'group' | 'service' | 'ou' | 'system';
export type AuditResult = 'success' | 'failure';

export interface AuditEvent {
  id: string;
  ts: string;
  connection: string;
  actor: string;
  actorName: string;
  category: AuditCategory;
  action: string;
  actionLabel: string;
  target: string;
  targetDn: string;
  result: AuditResult;
  ip: string;
  detail: string;
}

export interface SessionData {
  id: string;
  dn: string;
  name: string;
  initials: string;
  password: string;
  csrf: string;
  createdAt: number;
  lastSeen: number;
  ip: string;
  target: ConnectionTarget;
  discovered: DiscoveredInfo;
  canAdmin: boolean;
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordExpiresAt: string | null;
}
