# Lumen LDAP Console — API 契约 v1.2.4（手动多连接 + 密码策略 / 委托管理员 / 直接改密）

Base URL：`http://127.0.0.1:18080`（开发时 `http://127.0.0.1:18080`）
所有接口返回 JSON，除 `GET /api/export/ldif` 与 `GET /api/audit/export` 返回文件流。

## 约定

- 成功：`{ "data": ... }`，HTTP `200`（创建为 `201` 亦可，前端按 `res.ok` 判断）。
- 失败：`{ "error": { "code": "SOME_CODE", "message": "中文提示", "details"?: any } }`，配合 4xx/5xx。
- 认证：HttpOnly Cookie `lumen_sid`，`SameSite=Lax`，`Path=/`。会话保存在服务端内存（8 小时滑动过期），LDAP 密码只保存在内存会话中，不落盘、不下发。
- CSRF：除 `GET`、`HEAD`、`/api/auth/login` 外，所有写请求必须带 `X-CSRF-Token: <csrfToken>`。
- DN 传参：路径中的 DN 使用 `encodeURIComponent(dn)`，如 `/api/users/${encodeURIComponent('uid=linchen,ou=研发中心,ou=users,dc=test,dc=org')}`。查询参数同样 encode。
- 时间：ISO 8601 字符串（UTC），前端按 `Asia/Shanghai` 展示。
- **手动连接**：登录时提交要连接的 LDAP 信息（URL、Base DN、管理员 DN/凭据、容器等）；服务端按会话保存连接目标，**不再固定单一 LDAP，也不内置任何连接信息**。省略 `connection` 时仅在运维显式配置了 `LDAP_*` 默认连接时才可用；否则返回 `400 INVALID_LDAP_URL`（`details.field="url"`，提示手动填写）。
- **登录账号**：`dn` 为完整 DN；若 `dn` 不含 `=`（如 `admin`），服务端先映射为 `cn=<dn>,<baseDn>`，失败后再按 `uid` 解析用户（默认目标下由受限服务账号在 `ou=users` 子树搜索，支持部门 OU 下的委托管理员直接输入用户名；未配置服务账号时退化为 `uid=<dn>,ou=users,<baseDn>`）。绑定成功后还必须具备**对 Base DN 的写权限**才会建立会话（见下“写权限校验”）；普通只读目录账号返回 `403 ADMIN_WRITE_REQUIRED`，应改用 `POST /api/auth/user-login` 或 `/account`。写操作的具体权限仍由目录 ACL 决定，无权限时返回 `403 LDAP_INSUFFICIENT_ACCESS`。v1.2 的委托管理员（`ldap-admins` 组成员）与首次改密规则见文末「v1.2 新增」。
- **写权限校验（非破坏性）**：登录阶段对 Base 条目发送一个必然被 LDAP Schema 拒绝的 modify（删除 `objectClass`）。OpenLDAP 先校验 ACL：无写权限账号得到 `50 insufficientAccessRights` → 登录被拒（`ADMIN_WRITE_REQUIRED`）；有写权限账号通过 ACL 后被 Schema 拒绝（`65 object class violation`），条目保持完全不变（不更新 `modifyTimestamp`/`entryCSN`），继续登录。该探测保证审计、LDIF（含密码哈希）和导出仅对目录管理账号开放。若目录在 Schema 校验阶段先于 ACL 校验（非 OpenLDAP 常见），探测无法区分权限，可设置 `LDAP_SKIP_WRITE_CHECK=true` 跳过（默认关闭，见 README 限制说明）。
- **Base DN**：可手动填写，也可留空由服务端读取 RootDSE `namingContexts` 自动探测；若探测到多个 namingContext 且未指定 Base DN，返回 `400 BASE_DN_REQUIRED`（`details.namingContexts` 列出候选项）。
- **容器**：用户/组/服务账号容器默认分别为 `ou=users,<Base DN>`、`ou=groups,<Base DN>`、`ou=services,<Base DN>`，可在登录高级选项中覆盖；必须是 Base DN 下、以 `ou=` 开头的 `organizationalUnit`（不能等于 Base DN，且三者互不相同）。缺失容器在 `autoProvision`（默认 `true`）时自动创建为 `organizationalUnit`，否则返回 `400 CONTAINER_MISSING`。
- **LDAP URL**：支持 `ldap://host[:port]`、`ldaps://host[:port]`（缺省端口 389/636）；也接受不带协议的 `host[:port]`，服务端补全为 `ldap://`。禁止 URL 中包含路径/查询/账号信息。可选 `LDAP_ALLOWED_HOSTS`（逗号分隔主机白名单，支持 `*.example.com`，`*`/留空为不限；按主机名匹配、不区分端口；**默认连接主机始终允许**）限制手动连接主机。
- **TLS**：`ldaps://` 自签证书可在高级选项提交 `tlsCaPem`（PEM 文本，≤16KB）；不提供则按系统信任链校验。不提供跳过校验开关。
- v1.2 新增错误码：`PASSWORD_CHANGE_REQUIRED`(403，需先改密)、`ADMIN_REQUIRED`(403，非目录管理员)、`INVALID_CREDENTIALS`(401，自助改密当前密码错误)、`SELF_DEMOTE`(400，不能移除自身管理员权限)、`ADMIN_GROUP_PROTECTED`(400，不能删除委托管理员组)、`UID_AMBIGUOUS`(409，用户名不唯一需用完整 DN)、`LDAP_ADMIN_DISABLED`(400，未配置管理员组)、`INVALID_ADMIN_GROUP`(400，管理员组类型异常)、`LDAP_NOT_CONFIGURED`(400，未配置默认连接)。
- 错误码：`UNAUTHENTICATED`(401)、`FORBIDDEN`(403)、`VALIDATION_ERROR`(400)、`NOT_FOUND`(404)、`CONFLICT`(409)、`RATE_LIMITED`(429)、`LDAP_UNAVAILABLE`(503)、`LDAP_TIMEOUT`(504)、`LDAP_TLS_ERROR`(400)、`LDAP_ERROR`(502/500)、`INTERNAL`(500)。业务 code 还包括 `UID_TAKEN`、`OU_NOT_EMPTY`、`SYSTEM_OU`、`INVALID_DN`、`INVALID_LDAP_URL`、`LDAP_HOST_NOT_ALLOWED`、`BASE_DN_NOT_FOUND`、`BASE_DN_REQUIRED`、`ADMIN_DN_REQUIRED`、`ADMIN_WRITE_REQUIRED`、`ADMIN_CHECK_UNSUPPORTED`、`CONTAINER_MISSING`、`CONTAINER_NOT_OU`、`CONTAINER_PARENT_MISSING`、`INVALID_CONTAINER_DN`、`INVALID_CA_CERT`、`LDAP_INSUFFICIENT_ACCESS`、`LDAP_SCHEMA_ERROR`、`LDAP_REFUSED`、`LDAP_LIMIT`、`LDAP_NO_ATTRIBUTE`、`GROUP_EXISTS`、`SERVICE_EXISTS`、`OU_EXISTS`、`INVALID_MEMBER`、`INVALID_UID`、`INVALID_SERVICE_NAME`、`INVALID_EMAIL`、`INVALID_PHONE`、`WEAK_PASSWORD`、`INVALID_DEPARTMENT`、`INVALID_OWNER`、`INVALID_PARENT`；搜索词/文本字段中的控制字符会被 `400` 拒绝（`VALIDATION_ERROR`）。

## 公共对象

### ServerInfo

```json
{
  "connectionName": "Test Org",
  "baseDn": "dc=test,dc=org",
  "organization": "Test Org",
  "adminDn": "cn=admin,dc=test,dc=org",
  "usersBaseDn": "ou=users,dc=test,dc=org",
  "groupsBaseDn": "ou=groups,dc=test,dc=org",
  "servicesBaseDn": "ou=services,dc=test,dc=org",
  "host": "ldap.example.com",
  "port": 389,
  "ldapUrl": "ldap://ldap.example.com:389",
  "ldapsUrl": null,
  "name": "OpenLDAP",
  "product": "OpenLDAP",
  "version": "2.6.15",
  "protocol": "LDAPv3",
  "tls": false,
  "tlsCaConfigured": false,
  "default": true
}
```

- `connectionName`：连接显示名（登录时填写，缺省取 Base 条目 `o` / 主机名）；`organization`：Base 条目 `o` 或描述/连接名。
- `host`/`port`/`ldapUrl`：本次会话实际连接的 LDAP 地址；`ldapsUrl` 仅在当前连接为 `ldaps://` 时等于 `ldapUrl`，否则为 `null`；`tls` 表示当前连接是否使用 LDAPS。
- `name` 与 `product` 同值：RootDSE `vendorName` 优先；无 vendor 信息时命中默认连接用 `LDAP_PRODUCT`/`LDAP_VERSION` 提示，否则为 `"LDAP"` 且 `version` 可能为空字符串；`protocol` 取 RootDSE `supportedLDAPVersion` 最大值（缺省 `LDAPv3`）。
- `default` 表示当前目标是否与默认连接一致。
- `overview` / `system` / 登录响应的 `server` 还会附带 `online`、`latencyMs`、`checkedAt`（按需）。

### User

```json
{
  "dn": "uid=linchen,ou=研发中心,ou=users,dc=test,dc=org",
  "uid": "linchen",
  "cn": "林辰",
  "sn": "林",
  "givenName": "辰",
  "mail": "lin.chen@test.org",
  "telephoneNumber": "13800010001",
  "mobile": "",
  "title": "研发总监",
  "department": "研发中心",
  "departmentDn": "ou=研发中心,ou=users,dc=test,dc=org",
  "description": "负责研发中心整体技术规划。",
  "employeeNumber": "T0001",
  "groups": [
    { "dn": "cn=研发团队,ou=groups,dc=test,dc=org", "cn": "研发团队", "category": "团队" }
  ],
  "hasPassword": true,
  "locked": false,
  "status": "active",
  "createdAt": "2026-12-16T07:10:00.000Z",
  "updatedAt": "2026-12-16T07:10:00.000Z"
}
```

- `department`：直属父 OU 的 RDN 值；直属 `ou=users` 时为 `"未分组"`，`departmentDn` 为 `ou=users,dc=test,dc=org`。
- `status`：`active`（有密码且未锁定）/ `no-password` / `locked`。
- `groups` 由服务端根据 `member` 反向计算。

### Group

```json
{
  "dn": "cn=研发团队,ou=groups,dc=test,dc=org",
  "cn": "研发团队",
  "description": "负责平台研发与架构演进。",
  "category": "团队",
  "members": [
    { "dn": "uid=linchen,ou=研发中心,ou=users,dc=test,dc=org", "uid": "linchen", "cn": "林辰", "mail": "lin.chen@test.org", "title": "研发总监", "department": "研发中心" }
  ],
  "memberCount": 1,
  "createdAt": "2026-12-16T07:11:00.000Z",
  "updatedAt": "2026-12-16T07:11:00.000Z"
}
```

- `category` 来自 `businessCategory`，缺省为 `"未分类"`；常见值：`团队`、`权限`、`项目`。
- 组类型为 `groupOfNames`；**支持 0 名成员的空组**。LDAP schema 要求 `groupOfNames` 至少有 1 个 `member`，因此空组以**组自身 DN 作为隐藏占位 member** 落库；API 返回的 `members`/`memberCount` 已过滤该占位（空组返回 `members: []`、`memberCount: 0`）。外部 LDAP 工具直接读取空组时会看到该自引用 member；添加真实成员时占位自动移除。

### Service

```json
{
  "dn": "cn=jenkins-bind,ou=services,dc=test,dc=org",
  "cn": "jenkins-bind",
  "description": "Jenkins CI 持续集成服务账号。",
  "ownerDn": "uid=linchen,ou=研发中心,ou=users,dc=test,dc=org",
  "owner": { "dn": "uid=linchen,ou=研发中心,ou=users,dc=test,dc=org", "uid": "linchen", "cn": "林辰", "mail": "lin.chen@test.org", "title": "研发总监", "department": "研发中心" },
  "hasPassword": true,
  "createdAt": "2026-12-16T07:12:00.000Z",
  "updatedAt": "2026-12-16T07:12:00.000Z"
}
```

- 对象类：`top`、`organizationalRole`、`simpleSecurityObject`；`roleOccupant` 存负责人 DN。
- 支持 LDAP simple bind：`cn=<cn>,ou=services,dc=test,dc=org`。

### OUNode

```json
{
  "dn": "ou=研发中心,ou=users,dc=test,dc=org",
  "name": "研发中心",
  "description": "平台研发与架构团队",
  "parentDn": "ou=users,dc=test,dc=org",
  "kind": "department",
  "isSystem": false,
  "counts": { "users": 4, "groups": 0, "services": 0, "ous": 0 },
  "children": []
}
```

- `kind`：`users` | `groups` | `services` | `department`（也可为 `"other"`）。
- `counts` 为**子树汇总**：`users` 子树内用户数；`groups` / `services` 仅对对应系统节点有意义；`ous` 为子 OU 数。
- `departments` 扁平列表包含 `ou=users` 之下所有 OU（不含 `ou=users` 自身），附 `depth`? 前端可从树递归展开或使用 `tree` 下 `users.children`。

### AuditEvent

```json
{
  "id": "evt_20261216_0001",
  "ts": "2026-12-16T07:13:00.000Z",
  "connection": "Test Org · ldap://ldap.example.com:389",
  "actor": "cn=admin,dc=test,dc=org",
  "actorName": "目录管理员",
  "category": "user",
  "action": "user.create",
  "actionLabel": "创建用户",
  "target": "林辰 (linchen)",
  "targetDn": "uid=linchen,ou=研发中心,ou=users,dc=test,dc=org",
  "result": "success",
  "ip": "192.0.2.10",
  "detail": "创建用户 linchen，所属部门 研发中心"
}
```

- `connection`：事件发生时所连接的 LDAP（`连接名 · URL`）；旧审计事件可能为空字符串。登录失败事件记录尝试连接的目标（缺省为默认连接）；若 URL 非法/含凭据/查询，连接标识只保留连接名称（无名称则 `LDAP 目录`），**不会记录原始 URL**。
- `actor` / `actorName`：成功写操作、导出、退出等事件记录当前**会话账号**（如第二目录管理员 `cn=admin,dc=example,dc=com` / `admin`）；登录失败事件记录尝试的账号（`未登录用户`）；不再回退为默认管理员。
- **审计范围为全局（跨连接）**：`GET /api/audit` 与 `GET /api/audit/export` 展示所有连接的审计事件，并用 `connection` 区分；`GET /api/overview` 的 `recentAudit` / `activity` 仅统计**当前会话连接**。审计/导出仅对通过写权限校验的管理员会话开放。
- `category`：`auth` | `user` | `group` | `service` | `ou` | `system`
- `result`：`success` | `failure`
- 已登录会话下的写操作失败（参数校验、约束冲突、LDAP 拒绝、内部错误等）同样会记录为 `failure`，例如 `UID_TAKEN`、`OU_NOT_EMPTY`、`GROUP_EXISTS`；CSRF 校验失败与未登录请求不进入审计。
- 动作集合：
  - auth: `auth.login`, `auth.logout`, `auth.login_failed`
  - user: `user.create`, `user.update`, `user.delete`, `user.password.reset`
  - group: `group.create`, `group.update`, `group.delete`
  - service: `service.create`, `service.update`, `service.delete`, `service.password.reset`
  - ou: `ou.create`, `ou.update`, `ou.delete`
  - system: `system.export_ldif`, `system.export_audit`

---

## Auth

### `POST /api/auth/login`

Body：

```json
{
  "dn": "cn=admin,dc=test,dc=org",
  "password": "…",
  "connection": {
    "name": "测试目录",
    "url": "ldap://ldap.example.com:389",
    "baseDn": "dc=test,dc=org",
    "usersBaseDn": "ou=users,dc=test,dc=org",
    "groupsBaseDn": "ou=groups,dc=test,dc=org",
    "servicesBaseDn": "ou=services,dc=test,dc=org",
    "tlsCaPem": "-----BEGIN CERTIFICATE-----…",
    "autoProvision": true
  }
}
```

- `dn` / `password` 必填；`dn` 可为完整 DN 或短名（映射为 `cn=<dn>,<baseDn>`）。短名 + 空 `baseDn` 时先尝试匿名 RootDSE 探测：唯一 namingContext 则自动解析，多个则返回 `BASE_DN_REQUIRED`，探测不可用则返回 `ADMIN_DN_REQUIRED`。
- `connection` 可整体省略，但**仅当部署显式配置了 `LDAP_URL` 等默认连接时**：使用 `LDAP_URL` / `LDAP_BASE_DN` / `LDAP_ADMIN_DN` 等（默认容器 `ou=users` / `ou=groups` / `ou=services` 及 `LDAP_USERS_BASE_DN` 等覆盖）。未配置默认连接时省略 `connection` 返回 `400 INVALID_LDAP_URL`；镜像与默认部署均不带默认连接。
- `connection` 内的字段均可选：`url` 缺省为默认 URL；`baseDn` 缺省/为空时由 RootDSE 自动探测；`usersBaseDn`/`groupsBaseDn`/`servicesBaseDn` 缺省为 `ou=…,<Base DN>`；`tlsCaPem` 仅 ldaps 使用；`autoProvision` 默认 `true`。
- 登录流程：URL/参数校验 → bind → RootDSE 探测 Base DN 与产品信息 → 校验 Base 条目存在 → **写权限校验**（非破坏性，失败 `403 ADMIN_WRITE_REQUIRED`）→ 解析/校验容器（缺失时按 `autoProvision` 创建；创建失败回滚本次已建容器）→ 建立会话。任何步骤失败返回对应错误且不留会话 Cookie。
- 命中默认连接且账号为默认管理员时，用户显示名沿用 `LDAP_ADMIN_NAME`（缺省 `目录管理员`）；目录用户显示其 `displayName`/`cn`，`initials` 由显示名生成。通过写权限校验的账号（rootDN 或 `LDAP_ADMIN_GROUP` 组成员）角色显示为 `LDAP 管理员`；普通账号不能通过此入口。v1.2 起若该目录用户 `lumenPwdMustChange=TRUE` 或密码已过期，写权限校验通过后仍会返回 `403 PASSWORD_CHANGE_REQUIRED`（`details.next="/account"`），必须先自助改密。

成功 `200`：
```json
{
  "data": {
    "authenticated": true,
    "user": { "dn": "cn=admin,dc=test,dc=org", "name": "目录管理员", "role": "LDAP 管理员", "initials": "AD", "canAdmin": true, "mustChangePassword": false, "passwordExpired": false, "passwordExpiresAt": null },
    "csrfToken": "…",
    "server": { "…ServerInfo…" }
  }
}
```

典型失败：`401 UNAUTHENTICATED`（账号/密码错误或 bind 失败）、`403 ADMIN_WRITE_REQUIRED`（账号可绑定但对 Base DN 无写权限；不建立会话、不计入限流）、`400 INVALID_LDAP_URL` / `BASE_DN_NOT_FOUND` / `BASE_DN_REQUIRED` / `CONTAINER_MISSING` / `CONTAINER_PARENT_MISSING` / `ADMIN_DN_REQUIRED` / `INVALID_CA_CERT` / `LDAP_TLS_ERROR`、`403 LDAP_HOST_NOT_ALLOWED` / `LDAP_INSUFFICIENT_ACCESS`（自动创建容器无权限）、`503 LDAP_UNAVAILABLE`、`504 LDAP_TIMEOUT`、`429 RATE_LIMITED`。

登录错误的 `details` 约定：
- 业务错误尽量带 `details.field`：`url`（URL 格式/白名单/连接失败/超时；TLS 握手失败在绑定/短名探测路径均归 `tlsCaPem`）、`baseDn`（Base DN 缺失/不存在/非法/短名缺 Base）、`dn`（管理员 DN 非法）、`tlsCaPem`（CA 格式或 TLS 校验失败）、`usersBaseDn` / `groupsBaseDn` / `servicesBaseDn`（对应容器问题）。
- `CONTAINER_MISSING`：`{ field, fields:[…], missing:[{field,label,dn}], containers:{usersBaseDn,groupsBaseDn,servicesBaseDn} }`。
- `BASE_DN_REQUIRED` 及短名 + 不存在 Base DN：附带 `namingContexts: string[]`（后者依赖匿名 RootDSE 可读；若不可读则返回 `401 UNAUTHENTICATED` 并提示确认 Base DN）。
- 顶部 Zod 校验失败：`details.issues: [{ path: 'connection.url' | 'password' | …, message }]`（`path` 为点拼接字符串）。
- 限流仅统计凭据错误（`UNAUTHENTICATED`：默认同一 IP 6 次 / 10 分钟；成功登录清零）；URL/Base DN/容器/连接错误虽记审计但不消耗登录次数。

### `GET /api/auth/session`

始终 `200`。

已登录：
```json
{ "data": { "authenticated": true, "user": {…}, "csrfToken": "…", "server": {…当前连接 ServerInfo…} } }
```

未登录（示例为“未配置默认连接”的镜像/空白部署；实际返回全空字符串）：
```json
{
  "data": {
    "authenticated": false,
    "server": {
      "connectionName": "", "baseDn": "", "organization": "", "adminDn": "",
      "usersBaseDn": "", "groupsBaseDn": "", "servicesBaseDn": "",
      "ldapUrl": "", "ldapsUrl": null, "host": "", "port": 389,
      "name": "LDAP", "product": "LDAP", "version": "", "protocol": "LDAPv3",
      "tls": false, "tlsCaConfigured": false, "default": false
    },
    "defaults": {
      "name": "", "url": "", "baseDn": "", "adminDn": "",
      "usersBaseDn": "", "groupsBaseDn": "", "servicesBaseDn": "",
      "autoProvision": true
    }
  }
}
```
`defaults` 用于登录页预填，仅来自服务端显式配置的 `LDAP_*` 环境（不含密码/CA）；未配置时全部为空，登录页保持空白。若配置了默认连接，则 `defaults` 与 `server` 返回对应值、`server.default=true`。`server` 保留兼容。

### `POST /api/auth/logout`

需 CSRF；删除会话与 Cookie，返回 `{ "data": { "ok": true } }`。

### `GET /api/health`

公开。**携带会话 Cookie 时检测当前会话连接的 LDAP；未登录时检测可选默认连接**（匿名 RootDSE）。未配置默认连接时不发起连接，返回 HTTP 200 且 `ldap.ok=false`、`latencyMs=null`（登录页据此显示「登录时校验连接」）。
```json
{ "data": { "ok": true, "service": "lumen-ldap-console", "ldap": { "ok": true, "latencyMs": 1.8 }, "time": "ISO" } }
```
会话连接的 LDAP 不可达、或未配置默认连接（未登录）时 `ldap.ok=false`、`latencyMs=null`（HTTP 仍 `200`）。

---

## Overview

### `GET /api/overview`

```json
{
  "data": {
    "generatedAt": "2026-12-16T07:15:00.000Z",
    "server": { "…ServerInfo…", "online": true, "latencyMs": 1.8, "checkedAt": "…" },
    "counts": { "users": 13, "groups": 7, "services": 3, "departments": 4, "ous": 7 },
    "usersByDepartment": [
      { "name": "研发中心", "dn": "ou=研发中心,ou=users,dc=test,dc=org", "count": 4 }
    ],
    "groupSizes": [
      { "dn": "cn=研发团队,ou=groups,dc=test,dc=org", "cn": "研发团队", "category": "团队", "count": 4 }
    ],
    "recentUsers": [ "…User（最多 5 条，按创建时间倒序）…" ],
    "recentAudit": [ "…AuditEvent（最多 6 条）…" ],
    "activity": [
      { "date": "2026-12-10", "label": "12/10", "count": 0 }
    ],
    "passwordCoverage": { "withPassword": 13, "total": 13 }
  }
}
```

- `counts.departments`：`ou=users` 下的部门 OU 数量（不含 `ou=users` 本身）。
- `counts.ous`：目录内全部 `organizationalUnit` 数量（含 users/groups/services 与部门）。
- `usersByDepartment`：按 `ou=users` 下一级/所有部门统计；直属 `ou=users` 的用户归入 `未分组`（仅当数量 > 0 时返回）。按人数倒序，人数相同按名称排序。
- `groupSizes`：按成员数倒序，最多 6 条。
- `activity`：最近 7 天（含今天，按 `Asia/Shanghai` 日期）审计事件数，旧→新。
- `recentUsers`：需 `createTimestamp` 可用；否则按 uid 排序兜底。
- 若 LDAP 离线：`server.online=false`，接口仍返回 200，统计数为 0/空数组，`server.latencyMs` 为 `null`。

---

## Users

### `GET /api/users`

Query：
- `q`：模糊匹配 uid、cn、mail、title、telephoneNumber（服务端做 LDAP filter 转义）。
- `departmentDn`：仅返回该父 OU 下的用户；`ou=users,dc=test,dc=org` 表示未分组。
- `groupDn`：仅返回该组内的用户。
- `status`：`all`（默认）| `active` | `no-password` | `locked`。
- `sort`：`name`（默认，cn 升序）| `uid` | `created`（创建时间倒序）。
- `page`（默认 1）、`pageSize`（默认 10，最大 100）。

```json
{
  "data": {
    "items": [ "…User…" ],
    "total": 13,
    "page": 1,
    "pageSize": 10,
    "totalPages": 2
  }
}
```

### `GET /api/users/:dn`

返回 `{ "data": { "user": User } }`。404 `NOT_FOUND`。

### `POST /api/users`

Body：
```json
{
  "uid": "chenxi",
  "cn": "陈曦",
  "sn": "陈",
  "givenName": "曦",
  "mail": "chen.xi@test.org",
  "telephoneNumber": "13800010014",
  "mobile": "",
  "title": "增长运营",
  "departmentDn": "ou=市场运营部,ou=users,dc=test,dc=org",
  "employeeNumber": "T0014",
  "description": "",
  "password": "至少 8 位"
}
```
- 必填：`uid`（`^[a-zA-Z][a-zA-Z0-9._-]{1,31}$`）、`cn`、`password`（≥8 位）；`sn` 未传时回退为 `cn`；`mail` 仅支持 ASCII 邮箱格式，`telephoneNumber`/`mobile` 仅支持数字、空格与 `+ - ( )`；`departmentDn` 缺省为 `ou=users,dc=test,dc=org`，必须是 `ou=users` 子树内存在的 OU。
- 成功 `201`：`{ "data": { "user": User } }`。重复 uid → `409 UID_TAKEN`。
- 写入属性：`objectClass: top, person, organizationalPerson, inetOrgPerson`、`uid`、`cn`、`sn`、`displayName`、可选 `givenName/mail/telephoneNumber/mobile/title/description/employeeNumber`、`userPassword: {SSHA}…`。

### `PATCH /api/users/:dn`

Body 可含：`cn`、`sn`、`givenName`、`mail`、`telephoneNumber`、`mobile`、`title`、`departmentDn`、`employeeNumber`、`description`（均选填，只更新传入字段）。`uid` 不可改。

- 若 `departmentDn` 改变：执行 LDAP ModifyDN 移动用户，并同步更新所有组 `member`、服务账号 `roleOccupant` 中的旧 DN；失败时尽力回滚。
- 成功：`{ "data": { "user": User } }`。

### `DELETE /api/users/:dn`

- 先从所有组移除该成员、从服务账号 `roleOccupant` 移除，再删除用户。
- 若用户是某个组的最后一名真实成员：不再返回 `LAST_GROUP_MEMBER` 阻止删除；该组会以自身 DN 占位保留为**空组**（`memberCount: 0`）。
- 成功：`{ "data": { "ok": true } }`。

### `POST /api/users/:dn/password`

Body：`{ "password"?: "自定义密码", "generate"?: true }`。两者都不传默认生成 16 位强密码。
- 自定义密码需 ≥8 位；生成密码由服务端返回一次。
- v1.2 起重置会同时写入 `lumenPwdMustChange=TRUE` 与新有效期（默认 180 天），并**使目标用户现有会话失效**；响应新增 `mustChangePassword`（目录未启用策略 schema 时为 `false`）与 `sessionsInvalidated`。
- 成功：`{ "data": { "generatedPassword": "…（仅生成时返回）", "updatedAt": "ISO", "mustChangePassword": true, "sessionsInvalidated": 1 } }`。

---

## Groups

### `GET /api/groups`

Query：`q`（匹配 cn/description）、`category`（可选）。返回：
```json
{ "data": { "items": [ "…Group…" ], "total": 7 } }
```
按 `cn` 升序。

### `GET /api/groups/:dn`

`{ "data": { "group": Group } }`。

### `POST /api/groups`

Body：`{ "cn": "数据平台组", "description": "…", "category": "团队", "members": ["uid=…"] }`
- 必填 `cn`；`members` 可省略或为 `[]`（创建空用户组）；每个提供的成员须为 `ou=users` 下存在的用户 DN；`category` 缺省 `"未分类"`。
- 写入：`objectClass: top, groupOfNames`、`cn`、`description`、`businessCategory`、`member`；当 `members` 为空时写入组自身 DN 作为占位。
- 成功 `201`：`{ "data": { "group": Group } }`（空组 `memberCount: 0`、`members: []`）。重复 → `409 GROUP_EXISTS`。

### `PATCH /api/groups/:dn`

Body 可含 `description`、`category`、`members`（完整成员 DN 数组）。`members` 可为 `[]`：移除最后一名真实成员后组保留为空组。`cn` 不可改。
- 成功：`{ "data": { "group": Group } }`。

### `DELETE /api/groups/:dn`

成功：`{ "data": { "ok": true } }`。

---

## Services

### `GET /api/services`

Query：`q`（匹配 cn/description）。返回 `{ "data": { "items": [ "…Service…" ], "total": 3 } }`，按 `cn` 升序。

### `GET /api/services/:dn` → `{ "data": { "service": Service } }`

### `POST /api/services`

Body：`{ "cn": "ci-runner", "description": "…", "ownerDn": "uid=…（可选）", "password"?: "…" }`
- 必填 `cn`；`password` 缺省自动生成 16 位强密码，自定义密码需 ≥12 位；`ownerDn` 若提供须为存在的用户 DN。
- 成功 `201`：`{ "data": { "service": Service, "generatedPassword": "仅自动生成时返回" } }`。

### `PATCH /api/services/:dn`

Body 可含 `description`、`ownerDn`（传 `null` 或 `""` 表示清除）。`cn` 不可改。返回 `{ "data": { "service": Service } }`。

### `POST /api/services/:dn/password` → 同用户重置密码语义，但自定义凭据需 ≥12 位（自动生成仍为 16 位）。

### `DELETE /api/services/:dn` → `{ "data": { "ok": true } }`。

---

## Organization (OUs)

### `GET /api/ous`

```json
{
  "data": {
    "baseDn": "dc=test,dc=org",
    "usersBaseDn": "ou=users,dc=test,dc=org",
    "groupsBaseDn": "ou=groups,dc=test,dc=org",
    "servicesBaseDn": "ou=services,dc=test,dc=org",
    "organization": "Test Org",
    "root": {
      "dn": "dc=test,dc=org",
      "name": "Test Org",
      "description": "",
      "counts": { "users": 13, "groups": 7, "services": 3, "ous": 7 }
    },
    "tree": [ "…OUNode（根的直接子节点，按 users → groups → services → 其他 OU 排序）…" ],
    "departments": [ "…OUNode 扁平列表：ou=users 下所有 OU（不含 ou=users 自身），按名称排序…" ]
  }
}
```

### `POST /api/ous`

Body：`{ "name": "数据平台部", "parentDn": "ou=users,dc=test,dc=org", "description": "…" }`
- `parentDn` 必须为 `ou=users` 或其子树内的 OU；`name` 为 1–64 字符，不能含 `,`、`=`、`+`、`"`、`\`、`<`、`>`、`;`。
- 写入：`objectClass: top, organizationalUnit`、`ou`、`description`。
- 成功 `201`：`{ "data": { "ou": OUNode } }`。同级重名 → `409 OU_EXISTS`。

### `PATCH /api/ous/:dn`

Body：`{ "description": "…" }`。系统 OU 也可改描述；`name` 不可改。成功返回 `{ "data": { "ou": OUNode } }`。

### `DELETE /api/ous/:dn`

- 系统 OU（users/groups/services）→ `409 SYSTEM_OU`。
- 非空（含子 OU 或任何用户）→ `409 OU_NOT_EMPTY`，`details: { users, ous }`。
- 成功：`{ "data": { "ok": true } }`。

---

## Search

### `GET /api/search?q=xxx`

`q` 为空返回空结果。最多每类 6 条：
```json
{
  "data": {
    "query": "林",
    "users": [ { "dn": "…", "uid": "linchen", "cn": "林辰", "mail": "lin.chen@test.org", "title": "研发总监", "department": "研发中心" } ],
    "groups": [ { "dn": "…", "cn": "研发团队", "description": "…", "category": "团队", "memberCount": 4 } ],
    "services": [ { "dn": "…", "cn": "jenkins-bind", "description": "…" } ],
    "ous": [ { "dn": "…", "name": "研发中心", "description": "…", "kind": "department" } ]
  }
}
```

---

## Audit

### `GET /api/audit`

Query：`category`（`all` 或指定值）、`q`（匹配 connection/actor/target/detail/actionLabel）、`page`（默认 1）、`pageSize`（默认 12，最大 100）。

```json
{
  "data": {
    "items": [ "…AuditEvent…" ],
    "total": 42,
    "page": 1,
    "pageSize": 12,
    "totalPages": 4,
    "stats": { "today": 30, "week": 42, "failures": 0, "logins": 1 },
    "categories": [
      { "key": "auth", "label": "认证", "count": 1 },
      { "key": "user", "label": "用户", "count": 21 }
    ]
  }
}
```
- 按时间倒序。`today`/`week` 按 `Asia/Shanghai` 自然日/最近 7 天统计。`logins` 为成功登录次数；`failures` 统计全部失败事件（含登录失败与写操作失败）。
- 审计文件为 JSONL，超过 4MB 自动轮转（保留 `.1`）。

### `GET /api/audit/export`

返回 `text/csv; charset=utf-8`，带 UTF-8 BOM（`lumen-audit-YYYYMMDDHHmm.csv`）。字段（12 列）：时间（Asia/Shanghai）、连接、分类、动作、动作标识、操作人、操作人 DN、操作对象、对象 DN、结果、IP、详情。触发 `system.export_audit` 审计（`actor` 为当前会话账号）。失败登录行的「操作人」为 `未登录用户`、「操作人 DN」保留尝试账号；成功写/导出/退出与登录行的两列分别为显示名与账号 DN。

---

## Export / System

### `GET /api/export/ldif`

返回 `text/ldif; charset=utf-8`，`Content-Disposition: attachment; filename="ldap-export-YYYYMMDDHHmm.ldif"`。导出**当前会话连接**的 Base DN 子树全部条目（含 `userPassword` 哈希，便于完整备份/迁移；非 ASCII 值用 base64 `::`）。触发 `system.export_ldif` 审计（`targetDn` 为当前 Base DN）。

### `GET /api/system`

```json
{
  "data": {
    "server": {
      "connectionName": "Test Org", "baseDn": "dc=test,dc=org", "organization": "Test Org",
      "adminDn": "cn=admin,dc=test,dc=org",
      "usersBaseDn": "ou=users,dc=test,dc=org",
      "groupsBaseDn": "ou=groups,dc=test,dc=org",
      "servicesBaseDn": "ou=services,dc=test,dc=org",
      "name": "OpenLDAP", "product": "OpenLDAP", "version": "2.6.15", "protocol": "LDAPv3",
      "ldapUrl": "ldap://ldap.example.com:389", "ldapsUrl": null,
      "host": "ldap.example.com", "port": 389,
      "tls": false, "tlsCaConfigured": false, "default": true,
      "online": true, "latencyMs": 1.4, "checkedAt": "…"
    },
    "directory": {
      "usersBaseDn": "ou=users,dc=test,dc=org",
      "groupsBaseDn": "ou=groups,dc=test,dc=org",
      "servicesBaseDn": "ou=services,dc=test,dc=org",
      "counts": { "users": 13, "groups": 7, "services": 3, "departments": 4, "ous": 7 },
      "policies": { "groupType": "groupOfNames", "userType": "inetOrgPerson", "serviceType": "organizationalRole + simpleSecurityObject", "passwordHashing": "SSHA" }
    },
    "console": {
      "name": "Lumen", "version": "1.2.4", "port": 18080,
      "sessionTtlHours": 8, "startedAt": "…", "auditEvents": 42, "ldifExport": true
    }
  }
}
```

- `server` 的字段来自当前会话连接（`ServerInfo` + 健康状态）；`product/version` 探测逻辑见 `ServerInfo` 说明。
- LDAP 离线时仍返回 200，`online=false`、`latencyMs=null`，业务计数为 0/空（`overview` 同理）。


---

## v1.2 新增：密码策略、用户自助服务与委托 LDAP 管理员

> **v1.2.1 行为调整（2026-12-17）**：前端修改密码页 `/account` 改为**无需登录**，直接提交 `POST /api/account/password`（用户名 + 当前密码 + 新密码），不创建会话；`POST /api/auth/user-login` 与 `POST /api/auth/change-password` 仍作为可选会话式 API 保留，但 `/account` 不再调用。委托管理员改密后从 `/login` 管理员入口登录（短名支持部门 OU 的 uid 解析）。管理区登录守卫、策略属性与审计语义不变。

### 数据模型扩展

`ServerInfo`（登录响应、`/api/auth/session`、`/api/system`）新增：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ldapAdminGroup` | `string \| null` | 委托管理员用户组名（`LDAP_ADMIN_GROUP`，默认 `ldap-admins`）；`null` 表示功能未启用 |
| `passwordMaxAgeDays` | `number` | 密码最长有效期天数（默认 180） |
| `passwordMinLength` | `number` | 密码最小长度（默认 8，且不低于 8） |

`User` 新增：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `ldapAdmin` | `boolean` | 是否属于配置的委托管理员组 |
| `mustChangePassword` | `boolean` | `lumenPwdMustChange=TRUE` 或密码已过期 |
| `passwordExpired` | `boolean` | `lumenPwdExpiresAt` 已过期 |
| `passwordChangedAt` | `string \| null` | 最近改密时间（ISO） |
| `passwordExpiresAt` | `string \| null` | 密码有效期（ISO） |

`SessionUser`（`data.user`）新增：`role`（`LDAP 管理员` / `普通用户`）、`canAdmin`、`mustChangePassword`、`passwordExpired`、`passwordExpiresAt`。

**目录侧元数据（可选）**：辅助对象类 `lumenPasswordPolicy`（OID `1.3.6.1.4.1.55555.2.1`）允许 `lumenPwdChangedAt`、`lumenPwdMustChange`、`lumenPwdExpiresAt` 三个属性。未安装该 schema/ACL 的普通 LDAP 目录仍可正常使用全部管理功能与登录，但无法持久化首次改密/过期标记，`policyApplied`/`mustChangePassword` 返回 `false`、不强制改密（详见 README「v1.2 密码策略与委托管理员」）。

### `POST /api/auth/user-login`（公开，可选会话式 API）

> v1.2.1 起前端 `/account` 不再使用本接口（改为直接调用 `POST /api/account/password`）；保留供需要“受限自助会话”的外部程序/旧客户端使用。委托管理员进入管理台请使用 `/api/auth/login`（支持短名 uid）。

用户名（uid）+ 密码登录，建立受限会话（普通用户 `canAdmin=false`，委托管理员 `canAdmin=true`）。`/api/account/password` 则是无会话的直改接口。

```json
{ "username": "zhangsan", "password": "••••••" }
```

- `username` 为 uid（需要在 `ou=users` 子树内解析；服务端使用 `LDAP_SERVICE_DN` 受限服务账号搜索，支持部门子 OU），或完整用户 DN（必须位于 `ou=users` 子树）。
- 成功 `200`：结构与管理员登录相同（`authenticated`、`user`、`csrfToken`、`server`），并设置 `lumen_sid` Cookie；`user.canAdmin` 由写权限探测决定（委托管理员为 `true`，普通用户为 `false`）。`user.mustChangePassword` 为 `true` 时前端会强制跳转 `/account` 改密。
- 失败：`401 UNAUTHENTICATED`（用户名/密码错误）、`409 UID_AMBIGUOUS`（同名 uid 多个，请用完整 DN）、`429 RATE_LIMITED`。与管理员登录共用 IP 失败计数（6 次 / 10 分钟），且失败计入审计 `auth.login_failed`。
- 普通用户会话只能访问 `/api/auth/session`、`/api/auth/logout`、`/api/auth/change-password` 与公共接口；其余管理 API 返回 `403 ADMIN_REQUIRED`；未先改密时管理 API 返回 `403 PASSWORD_CHANGE_REQUIRED`（`details.next="/account"`）。

### `POST /api/auth/change-password`（需登录 + CSRF，允许强制改密期间调用）

```json
{ "currentPassword": "旧密码或默认密码", "newPassword": "新密码（≥ passwordMinLength，且不能与当前密码相同）" }
```

- 校验当前密码（bind）→ 写入新密码（SSHA）→ 新密码 bind 回验（失败回滚）→ 更新元数据：`lumenPwdChangedAt=now`、`lumenPwdExpiresAt=now+passwordMaxAgeDays`、移除 `lumenPwdMustChange`。
- 成功 `200`：`{ data: { authenticated: true, user, csrfToken, server, passwordChanged: true, dn, uid, cn, mustChangePassword: false, passwordExpired: false, passwordChangedAt, passwordExpiresAt, policyApplied } }`；当前会话保留，同一用户的其他会话失效。
- 失败：`401 INVALID_CREDENTIALS`（当前密码错误）、`400 WEAK_PASSWORD`（长度/相同密码/控制字符）、`403 ...`（会话策略拦截）。失败写入审计 `auth.password.change`。

### `POST /api/account/password`（公开，无会话；v1.2.1 `/account` 主流程）

`/account` 修改密码页直接调用本接口：用户输入用户名、当前密码、新密码即可，**不需要登录**，不创建会话；首次登录/被重置/过期用户同样直接调用。

```json
{ "username": "zhangsan", "currentPassword": "当前/默认密码", "newPassword": "新密码" }
```

- 解析用户名/DN 并校验当前密码后改密；规则与限制同上（限流、审计、策略校验）。需要已配置 `LDAP_SERVICE_DN/PASSWORD` 解析部门 OU 下的 uid（完整 DN 可直接使用）。
- 成功 `200`：`{ data: { ok: true, dn, uid, cn, mustChangePassword: false, passwordExpired: false, passwordChangedAt, passwordExpiresAt, policyApplied } }`。
- 失败：`401 INVALID_CREDENTIALS` / `UNAUTHENTICATED`、`400 WEAK_PASSWORD`；失败写审计 `auth.password.change`。

### `POST /api/users/:dn/ldap-admin`（需 LDAP 管理员 + CSRF）

```json
{ "enabled": true }
```

- `enabled=true`：将用户加入 `LDAP_ADMIN_GROUP`（默认 `ldap-admins`；组不存在时自动创建为 `groupOfNames`，分类「权限」）。`enabled=false`：从组移除并移除现有会话；若移除最后一个真实成员，组保留自身 DN 占位（空组语义）。
- 成功 `200`：`{ data: { user, enabled, groupDn, sessionsInvalidated } }`。
- 保护：不能移除当前登录账号自身的权限（`400 SELF_DEMOTE`）；`ldap-admins` 组本身不可删除（`400 ADMIN_GROUP_PROTECTED`）。授权/移除在目标用户下次登录生效，旧会话立即失效。
- 审计：`user.ldap_admin.grant` / `user.ldap_admin.revoke`。

### 登录/权限守卫与过期

- **v1.2.1 前端流程**：`/account` 直接提交公开 `POST /api/account/password`，不登录、不建会话；改密成功即清除 `lumenPwdMustChange` 并更新有效期。管理员入口 `POST /api/auth/login` 仍识别 `lumenPwdMustChange=TRUE` 或已过期并返回 `403 PASSWORD_CHANGE_REQUIRED`（`details.next="/account"`），提示用户先去直改页；委托管理员改密后从 `/login` 登录（短名 `uid` 可跨部门 OU 解析）。
- 可选会话式 API：`POST /api/auth/user-login` 为有强制改密标记的账号建立受限会话；`POST /api/auth/change-password` 可在强制改密期间调用。管理区权限判断：`mustChangePassword`/`passwordExpired` → `403 PASSWORD_CHANGE_REQUIRED`；`!canAdmin` → `403 ADMIN_REQUIRED`（`/auth/logout`、`/auth/change-password` 除外）。
- 服务启动时与每 `PASSWORD_SWEEP_MINUTES`（默认 5 分钟）由 Lumen 使用服务账号扫描 `ou=users` 子树，把已过 `lumenPwdExpiresAt` 的账号置 `lumenPwdMustChange=TRUE`，供 Jenkins 等外部系统通过 LDAP 过滤器拦截。
- Jenkins 推荐用户搜索过滤器：`(&(objectClass=inetOrgPerson)(uid={0})(!(lumenPwdMustChange=TRUE)))`；管理员 DN 需能读取该属性（当前为 rootDN）。用户自助改密后标记清除，Jenkins 即可认证。

### 审计动作

| action | 标签 | 触发 |
| --- | --- | --- |
| `auth.password.change` | 修改密码 | `POST /api/auth/change-password`、`POST /api/account/password`（成功/失败；`/account` 主流程走公开接口） |
| `user.ldap_admin.grant` | 授予 LDAP 管理员 | 管理台/API 授予委托管理员 |
| `user.ldap_admin.revoke` | 移除 LDAP 管理员 | 管理台/API 移除委托管理员 |
