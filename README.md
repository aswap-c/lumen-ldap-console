# Lumen · LDAP 目录管理台

面向 LDAP / OpenLDAP 的现代 Web 管理控制台：在一个界面里完成目录概览、用户、用户组、服务账号、组织架构、操作审计与系统设置。

**没有内置连接信息**。应用不写死 LDAP 地址、Base DN 或管理员账号，登录页默认空白；你在登录页填写服务端可达的目录地址与管理员凭据即可连接任意目录。管理员密码只保存在服务端会话内存中，不落盘、不下发前端、不进入审计日志。

![概览](docs/screenshots/37-overview-layout-after.png)

## 功能

| 页面 | 能力 |
| --- | --- |
| **登录 / 连接** | 手动填写 LDAP 地址（`ldap://` / `ldaps://`）、Base DN（可留空自动探测）、管理员 DN（完整 DN 或短名）、密码；登录时校验写权限，只读账号被拒绝；高级选项可覆盖用户/组/服务容器、提供 TLS CA、自动创建缺失容器；已保存连接存于浏览器 localStorage，**不含密码** |
| **概览** | 目录脉搏（在线状态、延迟、Base DN）、凭据覆盖率、核心统计、部门分布、目录构成、用户组规模 Top 3、最近加入、最近操作、近 7 天活动 |
| **用户** | 搜索、按部门/组/状态筛选、分页；新建/编辑（支持跨部门移动）、重置密码、删除；详情抽屉含 LDAP 管理员授权与密码策略状态 |
| **用户组** | 卡片网格、分类筛选、搜索；支持空组（`groupOfNames` 自引用占位，读取时过滤）、成员增删、编辑、删除 |
| **服务账号** | `organizationalRole + simpleSecurityObject` 绑定账号；DN 一键复制、负责人关联、凭据生成/重置（仅展示一次） |
| **组织架构** | 目录完整树（用户/组/服务/部门、可嵌套子部门）、节点预览与详情、新建/编辑/删除 OU、节点深链 |
| **操作审计** | 今日/近 7 天/成功登录/失败操作统计、分类、全文搜索、分页、明细、CSV 导出；JSONL 落盘并按大小轮转 |
| **系统设置** | 当前连接、容器与统计、密码策略、主题、LDIF 导出、审计导出、关于信息 |
| **修改密码 `/account`** | 无需登录、无需管理员 DN：用户名（uid 或完整 DN）+ 当前密码 + 新密码直接修改；首次登录、被重置或过期账号可直接在此改密 |
| **体验** | 命令面板 `⌘K / Ctrl+K`、浅色/深色主题、桌面/平板/手机响应式、骨架屏、空态、Toast、焦点管理 |

配套能力：

- **密码策略**：创建用户/重置密码默认标记「首次登录需改密」，改密后默认 180 天有效；服务端定时扫描过期账号并写入策略属性。需要目标目录安装可选的 `lumenPasswordPolicy` schema（见 [deploy/openldap](deploy/openldap)）；未安装时控制台仍可管理，但首次改密/过期拦截不生效。
- **委托 LDAP 管理员**：把用户加入目录组 `ldap-admins` 后，该用户即可用自己账号从 `/login` 登录管理台；组名可用 `LDAP_ADMIN_GROUP` 调整或置空关闭。
- **自助改密用户名解析**：配置受限服务账号 `LDAP_SERVICE_DN` / `LDAP_SERVICE_PASSWORD` 后，可解析位于部门 OU 下的 `uid`；未配置时支持直接位于 `ou=users` 的 uid 或完整 DN。
- **多连接**：一个会话同一时间连接一个目录；切换连接会退出当前会话。审计与导出是全局跨连接视图（带连接标识），概览统计与最近操作只针对当前连接。

## 技术栈

- **后端**：Node.js ≥ 22（镜像使用 Node 24）、TypeScript、Express 5、ldapts 8、zod、cookie-parser
- **前端**：React 19、TypeScript、Vite 8、Tailwind CSS v4、react-router-dom、lucide-react
- **目录**：LDAPv3 simple bind（`ldap://` / `ldaps://`）；面向 OpenLDAP 数据模型（`inetOrgPerson`、`groupOfNames`、`organizationalRole` + `simpleSecurityObject`、`organizationalUnit`、`{SSHA}`）

## 快速开始

环境要求：Node.js ≥ 22、npm；一个服务端可达且具备写权限的 LDAP 目录。

```bash
# 1) 后端（默认 18080）
cd server
npm install
npm run dev            # tsx watch src/index.ts；默认无 LDAP 预填，登录页空白

# 2) 前端（另开终端，默认 5173，/api 代理到 127.0.0.1:18080）
cd web
npm install
npm run dev            # http://127.0.0.1:5173
```

打开 <http://127.0.0.1:5173>，在登录页填写 LDAP 地址、Base DN、管理员 DN 与密码即可。Base DN 可留空，由 RootDSE 自动探测；检测到多个 namingContext 时会要求手动选择。

### 配置

后端读取环境变量（也可写入 `server/.env`，模板见 [server/.env.example](server/.env.example)）。所有 `LDAP_*` 都是**可选**的默认连接预填，不设置即保持空白登录页：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` / `HOST` | `18080` / `0.0.0.0` | 服务监听端口与地址 |
| `LDAP_URL` | 空 | 可选默认连接地址；登录页预填并可被手动修改 |
| `LDAP_BASE_DN` | 空 | 可选默认 Base DN |
| `LDAP_ADMIN_DN` | 空（配置 Base DN 时默认 `cn=admin,<Base DN>`） | 可选默认管理员 DN，支持短名 |
| `LDAP_CONNECTION_NAME` / `LDAP_ORGANIZATION` / `LDAP_ADMIN_NAME` | 空 | 展示用连接名/组织名/管理员显示名 |
| `LDAP_PRODUCT` / `LDAP_VERSION` | 空 | 目录产品与版本提示（通常由 RootDSE 探测） |
| `LDAP_USERS_BASE_DN` / `LDAP_GROUPS_BASE_DN` / `LDAP_SERVICES_BASE_DN` | `ou=users,<Base DN>` 等 | 容器覆盖；容器必须在 Base DN 下 |
| `LDAP_TLS_CA` | 空 | LDAPS 自签证书的 CA 文件路径（高级选项也可粘贴 PEM） |
| `LDAP_TIMEOUT_MS` | `8000` | LDAP 连接/操作超时 |
| `LDAP_ALLOWED_HOSTS` | 空（不限制） | 逗号分隔的主机白名单，如 `ldap.example.com,*.internal.example.com` |
| `LDAP_SKIP_WRITE_CHECK` | `false` | 跳过登录写权限探测（仅适用于 ACL 校验晚于 Schema 的非 OpenLDAP 目录） |
| `LDAP_ADMIN_GROUP` | `ldap-admins` | 委托管理员组名；设为空关闭委托管理员功能 |
| `LDAP_SERVICE_DN` / `LDAP_SERVICE_PASSWORD` | 空 | 自助改密用户名解析与策略属性读写的受限服务账号 |
| `PASSWORD_MAX_AGE_DAYS` / `PASSWORD_MIN_LENGTH` / `PASSWORD_SWEEP_MINUTES` | `180` / `8` / `5` | 密码有效期、最小长度、过期扫描周期 |
| `SESSION_TTL_HOURS` | `8` | 会话滑动过期时间 |
| `COOKIE_SECURE` | `false` | HTTPS 部署时设为 `true` |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` | `6` / `10` | 每 IP 登录限流 |
| `AUDIT_FILE` / `AUDIT_MAX_BYTES` | `./data/audit.jsonl` / `4194304` | 审计 JSONL 文件与轮转阈值 |
| `WEB_DIST` | `../web/dist`（或容器内 `/app/web/dist`） | 前端构建产物目录 |

### 可选：灌入演示数据

仓库自带可删除的演示数据脚本（演示目录 `dc=test,dc=org`，演示管理员 `cn=admin,dc=test,dc=org` / `admin123`，演示用户初始密码 `Lumen@2026!`）。演示账号/密码仅用于本地体验，**不要用于真实目录**。

```bash
# 先用演示目录启动一个测试 LDAP，或把以下地址换成你自己的可写测试目录
DEMO_ENV=(
  LUMEN_LDAP_URL=ldap://localhost:389
  LUMEN_LDAP_BASE_DN=dc=test,dc=org
  LUMEN_ADMIN_DN=cn=admin,dc=test,dc=org
  LUMEN_ADMIN_PASSWORD=admin123
  "LUMEN_CONNECTION_NAME=Test Org"
)
env "${DEMO_ENV[@]}" LUMEN_URL=http://127.0.0.1:18080 node scripts/seed-demo.mjs
```

脚本要求控制台正在进行默认连接认证（即启动后端时设置了上面的 `LDAP_*`），或自行在 `server/.env` 中配置。`seed-demo.mjs --clear-demo` 只清理演示数据，`--reset` 清空后重灌。生产/真实目录请先清空演示数据。

### 构建

```bash
cd server && npm run build       # 后端 → server/dist
cd web && npm run build          # 前端 → web/dist（tsc --noEmit + vite build）
```

`npm run start`（后端）会托管 `WEB_DIST` 下的前端构建产物并提供 SPA 回退，单进程即可对外服务。

## Docker 部署

镜像内置 Node 运行时、后端构建产物与前端静态资源，不包含连接信息、演示脚本或文档；启动后登录页空白。多架构镜像（`linux/amd64` / `linux/arm64`）发布在：

```text
ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:latest
```

```bash
docker run -d --name lumen-ldap-console \
  -p 18080:18080 \
  -v lumen-data:/app/data \
  -e TZ=Asia/Shanghai \
  ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:latest
```

或使用仓库内的 [docker-compose.yml](docker-compose.yml)：

```bash
docker compose up -d
```

也可以从源码本地构建镜像：

```bash
docker build -t lumen-ldap-console:local .
docker run -d -p 18080:18080 -v lumen-data:/app/data lumen-ldap-console:local
```

部署细节（HTTPS 反向代理、持久化、升级回滚、systemd、多架构构建上传、目录侧 ACL/schema、故障排查）见 **[DEPLOY.md](DEPLOY.md)**。

## 目录模型

```text
dc=example,dc=com                    # Base DN
├── ou=users                         # 默认用户容器（可包含嵌套部门 OU）
│   ├── ou=研发中心
│   │   └── uid=zhangsan             # inetOrgPerson
│   └── ou=产品设计部
├── ou=groups                        # 默认用户组容器
│   └── cn=研发团队                  # groupOfNames，支持空组占位
└── ou=services                      # 默认服务账号容器
    └── cn=jenkins-bind              # organizationalRole + simpleSecurityObject
```

- 用户密码以 `{SSHA}` 写入，写入后会立即用新密码做一次 simple bind 校验，失败自动回滚。
- 用户组使用 `groupOfNames`；LDAP schema 要求 `member` 非空，空组以组自身 DN 作为隐藏占位 member 落库，API/UI 读取时过滤。
- 用户跨部门移动通过 ModifyDN 完成，并同步更新组 `member` 与服务账号 `roleOccupant` 引用。
- 未配置 `LDAP_SERVICE_DN` 时，自助改密仅支持 `ou=users` 直属 uid 或完整 DN；安装 `deploy/openldap` 的 schema/ACL 后可支持部门 OU 内用户。

## 安全说明

- **认证**：登录即对目标目录做 LDAP simple bind，并在 Base DN 上做非破坏性写权限探测；只读账号返回 `403 ADMIN_WRITE_REQUIRED`，不建立会话。没有本地用户数据库，能否读写由目标目录 ACL 决定。
- **凭据**：管理员密码仅存于服务端内存会话中，不写磁盘、不下发前端、不进入审计、不进入 URL；保存的连接只存浏览器 localStorage 且不含密码。
- **会话与请求**：Cookie 为 `HttpOnly` + `SameSite=Lax`（HTTPS 下可加 `Secure`）；写请求需要 CSRF Token；登录按 IP 限流；默认 8 小时滑动过期。
- **连接边界**：服务端仅接受 `ldap://` / `ldaps://`，拒绝 URL 内凭据、路径、查询与控制字符；所有读写严格限定在当前 Base DN 及容器子树内；LDAP 过滤器与 RDN 做转义；最小密码长度默认 8 位。
- **审计**：记录登录/退出、写操作与导出（时间、连接标识、操作人、对象、结果、来源 IP、详情）；不记录密码或凭据；JSONL 落盘并按大小轮转。
- **传输**：支持 `ldaps://` 或自签证书 CA；不支持 StartTLS/SASL。生产环境请为控制台自身启用 HTTPS 反向代理并设置 `COOKIE_SECURE=true`。
- **可连接范围**：手动连接允许控制台服务端访问任意可达 LDAP 主机（SSRF 面）。若并非仅可信管理员使用，请设置 `LDAP_ALLOWED_HOSTS` 并在网络层限制访问。
- **已知限制**：无本地 RBAC / 多管理员体系（身份与权限来自目标目录）；会话与限流在单进程内存中，不支持多实例水平扩展；未启用 OpenLDAP `ppolicy`（密码过期/首次改密由 Lumen + 可选 schema/ACL + 下游过滤器实现）；仅 LDAP simple bind；组/服务不支持改名或跨容器移动。完整说明见 `docs/DESIGN.md` 与 `docs/API.md`。

## 项目结构

```text
.
├── server/                 # Express API（src、dist、.env.example、package.json）
├── web/                    # React 前端（src、public、vite.config.ts、README.md）
├── deploy/
│   ├── lumen-ldap-console.env.example    # 环境变量示例
│   ├── lumen-ldap-console.service        # systemd 单元示例
│   └── openldap/                         # 密码策略 schema 与 ACL 示例
├── docs/
│   ├── API.md              # API 契约
│   ├── DESIGN.md           # 视觉、交互与信息架构设计
│   └── screenshots/        # 界面截图（演示数据）
├── scripts/
│   ├── seed-demo.mjs       # 演示数据灌入/清理
│   ├── api-smoke.mjs       # 默认连接集成测试
│   ├── api-multi-connection.mjs
│   ├── api-password-policy.mjs
│   └── build-image.sh      # 多架构镜像构建/推送（buildx）
├── Dockerfile
├── docker-compose.yml
├── README.md
└── DEPLOY.md
```

## 测试

```bash
cd server && npm run typecheck && npm run build
cd web && npm run typecheck && npm run build

# 集成测试（需要一套由 LDAP_* 默认连接配置的演示目录，且控制台已启动）
node scripts/api-smoke.mjs                  # 默认连接 / 手动连接 / 写权限 / 审计 / 错误映射等
node scripts/api-password-policy.mjs        # 密码策略与自助改密（见脚本内环境变量说明）
node scripts/api-multi-connection.mjs       # 第二个可写目录（MULTI_LDAP_*）
```

`api-smoke.mjs` / `api-multi-connection.mjs` 的演示账号默认值（`cn=admin,dc=test,dc=org` / `admin123`、`lumen` 演示用户口令）只用于本地演示验证，可通过 `LUMEN_*` / `MULTI_*` 环境变量覆盖。不要把真实目录的管理员密码写进脚本或提交到仓库。

## 文档

- [DEPLOY.md](DEPLOY.md) — 生产部署、HTTPS、systemd、镜像构建、目录侧配置与故障排查
- [docs/API.md](docs/API.md) — REST API 契约（请求/响应、错误码、鉴权、CSRF）
- [docs/DESIGN.md](docs/DESIGN.md) — 视觉语言、页面信息架构与交互细则
- [web/README.md](web/README.md) — 前端开发说明

## 版本

- **v1.2.4**（2026-12-18）：概览页布局再优化——分布区拆为「部门分布 / 目录构成 / 用户组规模」三卡（`xl` 4/5/3），底部行 `xl` 7/5、近 7 天活动固定在卡片底部；镜像发布 `1.2.4` / `latest`。
- **v1.2.3**：修复宽屏/放大窗口后内容被限制在 1320px 窄列的问题，主内容区自适应（上限 2800px）；用户表固定百分比列宽。
- **v1.2.1**：`/account` 改为无需登录的单页直接改密；支持部门 OU 内用户的短名登录。
- **v1.2.0**：密码策略（首次改密、180 天有效期、过期扫描）、自助改密、委托 LDAP 管理员。
- **v1.1**：手动多连接；保存连接不含密码；空用户组；只读账号写权限探测；跨连接审计标识。
- **v1.0**：目录管理台基线（用户/组/服务/组织/审计/导出）。
