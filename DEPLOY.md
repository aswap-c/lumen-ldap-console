# 部署指南

本文覆盖 Lumen LDAP Console 的三种部署方式（Docker Compose、`docker run`、Node + systemd）、HTTPS 反向代理、LDAP 目录侧准备、镜像构建与升级回滚。

> 仓库与镜像都**不包含任何 LDAP 连接信息**。首次启动后打开登录页，手动填写服务端可达的 LDAP 地址、Base DN、管理员 DN 与密码即可；如希望预填，可用环境变量 `LDAP_*`（见 [README.md](README.md#配置)）。

## 1. 部署方式概览

| 方式 | 适用场景 | 入口 |
| --- | --- | --- |
| Docker Compose | 推荐；单机/小规模生产 | [§2](#2-docker-compose推荐) |
| `docker run` | 快速试用或已有编排 | [§3](#3-docker-run) |
| Node + systemd | 不使用容器、希望直接跑在宿主机 | [§4](#4-node--systemd) |

镜像已发布在 `ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console`（`linux/amd64`、`linux/arm64`）：

```bash
docker pull ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:latest
# 或固定版本
docker pull ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:1.2.4
```

## 2. Docker Compose（推荐）

服务器要求：Docker Engine（含 Compose v2）、能访问目标 LDAP 目录。若目录与容器同机且只监听 `127.0.0.1`，使用 `network_mode: host`（仅 Linux）或填写宿主机在容器网络中的可达地址。

```yaml
# docker-compose.yml
name: lumen-ldap-console

services:
  lumen:
    image: ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:latest
    container_name: lumen-ldap-console
    restart: unless-stopped
    ports:
      - "127.0.0.1:18080:18080"   # 仅本机监听，前面放 HTTPS 反向代理；如需直接暴露用 "18080:18080"
    environment:
      TZ: Asia/Shanghai
      COOKIE_SECURE: "false"      # 启用 HTTPS 后改为 true
      # 可选：默认连接预填（不设置则登录页空白，手动填写）
      # LDAP_URL: ldaps://ldap.example.com:636
      # LDAP_BASE_DN: dc=example,dc=com
      # LDAP_ADMIN_DN: cn=admin,dc=example,dc=com
      # LDAP_CONNECTION_NAME: Example Directory
      # LDAP_ALLOWED_HOSTS: ldap.example.com,*.internal.example.com
      # LDAP_SKIP_WRITE_CHECK: "false"
      # 可选：密码策略与受限服务账号
      # LDAP_ADMIN_GROUP: ldap-admins
      # LDAP_SERVICE_DN: cn=lumen-policy,ou=services,dc=example,dc=com
      # LDAP_SERVICE_PASSWORD: "***"
      # PASSWORD_MAX_AGE_DAYS: "180"
      # PASSWORD_MIN_LENGTH: "8"
      # PASSWORD_SWEEP_MINUTES: "5"
    volumes:
      - lumen-data:/app/data     # 审计 JSONL（/app/data/audit.jsonl）

volumes:
  lumen-data:
```

```bash
docker compose pull
docker compose up -d
docker compose ps
curl -s http://127.0.0.1:18080/api/health
```

- **不要**把管理员密码写进 `docker-compose.yml` 或仓库；管理员密码在登录页输入即可。`LDAP_SERVICE_PASSWORD` 如使用，请通过 `env_file` / 编排密钥存放。
- 容器以非 root 用户 `node` 运行，端口 `18080`，数据卷 `/app/data`；健康检查为 `GET /api/health`。
- 应用**不保存** LDAP 管理员密码；重启/升级容器会使内存会话失效，需要重新登录（属正常行为）。

## 3. `docker run`

```bash
docker volume create lumen-data

docker run -d --name lumen-ldap-console \
  -p 127.0.0.1:18080:18080 \
  -v lumen-data:/app/data \
  -e TZ=Asia/Shanghai \
  -e COOKIE_SECURE=false \
  ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console:latest
```

需要默认预填或目录白名单时再追加 `-e LDAP_URL=... -e LDAP_BASE_DN=...` 等。也可用 Compose 从源码构建：`docker build -t lumen-ldap-console:local .`。

## 4. Node + systemd

服务器要求：Node.js ≥ 22、npm；一个可写目录（示例 `/opt/lumen-ldap-console`）。

```bash
# 构建
cd /opt/lumen-ldap-console
(cd server && npm ci && npm run build)
(cd web && npm ci && npm run build)
(cd server && npm prune --omit=dev)
```

环境变量文件（例如 `/etc/lumen-ldap-console.env`，权限 `600`）：

```ini
NODE_ENV=production
PORT=18080
HOST=127.0.0.1              # 前置反向代理时建议只监听本机
WEB_DIST=/opt/lumen-ldap-console/web/dist
AUDIT_FILE=/var/lib/lumen-ldap-console/audit.jsonl
COOKIE_SECURE=true
# 可选：默认连接 / 白名单 / 密码策略 / 服务账号（见 README 配置表）
```

systemd 单元示例见 [deploy/lumen-ldap-console.service](deploy/lumen-ldap-console.service)（按实际路径与用户调整；以专用低权限用户运行，并确保其可写数据目录与读取环境文件）：

```ini
[Service]
User=lumen
Group=lumen
WorkingDirectory=/opt/lumen-ldap-console/server
EnvironmentFile=/etc/lumen-ldap-console.env
ExecStart=/usr/bin/node /opt/lumen-ldap-console/server/dist/index.js
Restart=always
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/lumen-ldap-console
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now lumen-ldap-console
sudo systemctl status lumen-ldap-console
curl -s http://127.0.0.1:18080/api/health
```

环境变量模板见 [deploy/lumen-ldap-console.env.example](deploy/lumen-ldap-console.env.example)。

## 5. HTTPS 反向代理

生产环境请通过 Nginx、Caddy 或网关终止 TLS，不要让控制台直接暴露在公网 HTTP 上。启用 HTTPS 后把 `COOKIE_SECURE` 设为 `true`，并将后端 `HOST` 设为 `127.0.0.1`（只允许代理访问）。

**Nginx 示例：**

```nginx
server {
    listen 443 ssl http2;
    server_name console.example.com;

    ssl_certificate     /etc/ssl/certs/console.example.com.pem;
    ssl_certificate_key /etc/ssl/private/console.example.com.key;

    location / {
        proxy_pass         http://127.0.0.1:18080;
        proxy_http_version 1.1;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_set_header   X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
```

**Caddy 示例（自动证书）：**

```caddyfile
console.example.com {
    reverse_proxy 127.0.0.1:18080
}
```

> 说明：服务端未启用 `trust proxy`，登录限流与审计中的来源 IP 会记录为反向代理的地址。请在反向代理/网络层做来源控制，或把访问限制在可信内网。

## 6. LDAP 目录侧准备

1. **管理账号**：准备一个对目标 Base DN 有写权限的 LDAP 账号（rootDN 或委托管理员）。控制台登录时会做非破坏性写权限探测，只读账号会被拒绝（`403 ADMIN_WRITE_REQUIRED`）。
2. **容器**：默认使用 `ou=users,<Base DN>`、`ou=groups,<Base DN>`、`ou=services,<Base DN>`。登录页高级选项可改容器路径；启用自动创建时会在写权限允许的情况下补齐缺失 OU。
3. **对象模型**：用户 `inetOrgPerson`、组 `groupOfNames`、服务账号 `organizationalRole + simpleSecurityObject`、部门 `organizationalUnit`，密码写入 `{SSHA}`。目标目录的 schema/ACL 需要允许这些操作。
4. **可选：密码策略（首次改密/有效期）**
   - 在 `cn=schema,cn=config` 增加 `cn=lumenPasswordPolicy`（模板：[deploy/openldap/lumen-password-policy.schema.ldif](deploy/openldap/lumen-password-policy.schema.ldif)）。
   - 配置 ACL：`ldap-admins` 组对数据子树 `manage`；受限服务账号可读写三个策略属性、不可读 `userPassword`（示例：[deploy/openldap/lumen-acl.example.ldif](deploy/openldap/lumen-acl.example.ldif)）。
   - 创建一个仅用于用户名解析与策略属性读写的服务账号（如 `cn=lumen-policy,ou=services,dc=example,dc=com`），把 DN/密码配置到 `LDAP_SERVICE_DN` / `LDAP_SERVICE_PASSWORD`。**不要**给该账号目录管理权限。
   - 未安装 schema/ACL 时控制台仍可正常管理目录，但首次改密标记与过期拦截不会生效。
5. **可选：委托 LDAP 管理员**：创建组 `cn=ldap-admins,ou=groups,<Base DN>`（组名可用 `LDAP_ADMIN_GROUP` 修改或置空关闭）。成员在登录页可用自己的 uid 或完整 DN 登录管理台。
6. **TLS**：`ldaps://` 自签证书可在登录页高级选项粘贴 CA PEM，或为控制台设置 `LDAP_TLS_CA`。不提供跳过证书校验开关。
7. **备份**：OpenLDAP 数据与 `cn=config` 请按目录自身流程备份（如 `slapcat`），升级 schema/ACL 前先备份。

## 7. 镜像构建与多架构推送

**本地构建（单架构）：**

```bash
docker build -t lumen-ldap-console:local .
```

**多架构构建 + 推送（buildx，amd64 + arm64）：**

```bash
# 需要一个可用的 buildx builder（如 docker-container 驱动）
docker buildx create --name multiarch --driver docker-container --use 2>/dev/null || true
docker login ccr.ccs.tencentyun.com

# 把 REPO 换成你的镜像仓库地址
REPO=ccr.ccs.tencentyun.com/muzhou/lumen-ldap-console
VERSION=1.2.4

for arch in amd64 arm64; do
  docker buildx build --builder multiarch \
    --platform "linux/$arch" \
    --build-arg APP_VERSION="$VERSION" \
    -t "$REPO:$VERSION-$arch" --push .
done

docker buildx imagetools create \
  -t "$REPO:$VERSION" -t "$REPO:latest" \
  "$REPO:$VERSION-amd64" "$REPO:$VERSION-arm64"
```

仓库内的 [scripts/build-image.sh](scripts/build-image.sh) 把构建放到一台远端 Docker 主机执行（SSH + rsync 同步源码，远端 buildx 构建并推送）：

```bash
REMOTE_HOST=docker-builder.example.com \
REMOTE_USER=root \
REMOTE_KEY=~/.ssh/id_ed25519 \
./scripts/build-image.sh
```

脚本使用环境变量 `REMOTE_HOST`、`REMOTE_USER`、`REMOTE_KEY`、`REMOTE_BUILD_DIR`、`REGISTRY`、`CCR_NAMESPACE`、`IMAGE_NAME`、`VERSION`、`NODE_IMAGE`、`BUILDER`；`CCR_NAMESPACE` / `REGISTRY` / `IMAGE_NAME` 请按自己的仓库调整。远端主机需已 `docker login` 到镜像仓库。`NODE_IMAGE` 可替换为基础镜像源（默认 `docker.m.daocloud.io/library/node:24-bookworm-slim`）。

## 8. 升级、回滚与备份

- **升级**：修改 Compose 中的镜像版本（或 `docker compose pull` 后 `up -d`）即可。升级会使现有内存会话失效，需要重新登录。
- **回滚**：切回旧版本标签（历史标签保留）后 `docker compose up -d`。
- **审计备份**：定时备份数据卷中的 `/app/data/audit.jsonl`（及轮转文件）；需要清零审计时停服务后删除该文件再启动。
- **目录备份**：OpenLDAP 数据、`cn=config` 与 schema 依赖目录自身备份流程；Lumen 不保存目录数据。
- **升级前**：备份审计卷、目录数据、`cn=config` 与当前环境变量文件。

## 9. 验证清单

```bash
# 健康检查（无默认连接时 HTTP 仍为 200，ldap.ok=false 是正常的空白待连接状态）
curl -s http://127.0.0.1:18080/api/health

# 未登录会话应返回空默认连接
curl -s http://127.0.0.1:18080/api/auth/session
```

- [ ] 登录页字段为空（未设置 `LDAP_*` 时），能手动填写并连接目标目录
- [ ] 使用有写权限的账号登录成功；只读账号被拒绝（`403 ADMIN_WRITE_REQUIRED`）
- [ ] 概览、用户、用户组、服务账号、组织架构、审计、设置页面正常加载
- [ ] 创建/修改/删除操作出现在审计中，CSV/LDIF 导出正常
- [ ] 启用 HTTPS 后 `COOKIE_SECURE=true`，浏览器会话 Cookie 带 `Secure` 且功能正常
- [ ] 升级/重启后重新登录；审计文件持久化

## 10. 故障排查

| 现象 | 排查方向 |
| --- | --- |
| `/api/health` 返回 200 且 `ldap.ok=false`、登录页空白 | 正常：未配置默认连接。登录页手动填写目标即可 |
| 登录返回 `403 ADMIN_WRITE_REQUIRED` | 账号对 Base DN 没有写权限；换管理员账号，或把 Base DN 指向该账号可管理的子树 |
| 登录返回 `CONTAINER_MISSING` | 关闭了自动创建容器且缺少 `ou=users/groups/services`；在高级选项指定容器或开启自动创建 |
| 登录返回 `503 LDAP_UNAVAILABLE` / 超时 | 容器到 LDAP 的网络不通；检查地址端口、防火墙、TLS/CA、容器网络（同机 `127.0.0.1` 需 host 网络） |
| 保存连接后刷新页面密码为空 | 预期行为：保存的连接从不保存密码 |
| 重启/升级后需要重新登录 | 预期行为：会话保存在服务端内存；重启即失效 |
| HTTPS 下登录后立刻掉线 | 检查 `COOKIE_SECURE=true` 是否确实走 HTTPS，反向代理是否透传协议/Cookie |
| 登录频繁被限流 | 默认每 IP 6 次 / 10 分钟；等窗口结束，或按需调整 `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` |
| 反向代理后审计里都是同一个 IP | 服务端未启用 `trust proxy`；属已知限制，在代理/网络层做访问控制 |

## 11. 安全基线

- 控制台入口限制在可信网络；公网访问必须走 HTTPS 反向代理
- 使用**专用、最小权限**的目录管理账号；不要把密码写入 Compose/仓库
- 设置 `LDAP_ALLOWED_HOSTS` 限制服务端可连接的目录主机（如控制台并非仅可信管理员使用）
- 设置 `COOKIE_SECURE=true`（HTTPS）；控制台仅监听内网/回环地址
- 限制系统设置、LDIF 导出等敏感操作的访问来源
- 定期备份审计文件与目录数据；升级/切换连接后重新登录
- 按需安装 `lumenPasswordPolicy` schema/ACL，并为自助改密配置受限服务账号

## 12. 已知限制（部署视角）

- 会话与登录限流计数保存在单进程内存，**不支持多实例水平扩展**；如需高可用，需在前面做会话粘滞或改造为外部会话存储。
- 仅 LDAP simple bind；不支持 StartTLS/SASL、多主/引用追踪。
- 未启用 OpenLDAP `ppolicy` overlay；首次改密与过期拦截依赖 Lumen 侧策略及可选 schema/ACL。
- 无本地 RBAC/多管理员体系：管理权限完全由目标目录的写权限与 ACL 决定。
- 手动连接允许服务端访问任意可达 LDAP 主机；请用 `LDAP_ALLOWED_HOSTS` 与网络隔离降低 SSRF 风险。
