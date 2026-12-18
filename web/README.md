# Lumen LDAP Console — Web

Lumen 的 Web 前端：React 19 + TypeScript + Vite + Tailwind CSS v4 + react-router-dom + lucide-react。
视觉与交互规格见 [`../docs/DESIGN.md`](../docs/DESIGN.md)，接口契约见 [`../docs/API.md`](../docs/API.md)。

## 快速开始

```bash
cd web
npm install                 # 本机 npm registry 已指向 npmmirror

npm run dev                 # 开发服务器 http://127.0.0.1:5173，/api 代理到 127.0.0.1:18080
npm run build               # tsc --noEmit && vite build → web/dist
npm run preview             # 预览构建产物 http://127.0.0.1:4173，/api 同样代理到 127.0.0.1:18080
npm run typecheck           # 仅类型检查
```

- API 代理目标默认 `http://127.0.0.1:18080`，可用环境变量 `VITE_API_PROXY` 覆盖。
- 生产环境由后端同源托管 `web/dist`（Express static + SPA fallback），接口同源 `/api`。
- 字体本地打包：`@fontsource-variable/manrope`（标题/数字）、`@fontsource-variable/inter`（正文），
  中文回退 PingFang SC / HarmonyOS Sans SC / Noto Sans SC / Microsoft YaHei；无任何外部 CDN 或外链图片。

## 页面与路由

| 路由 | 页面 | 说明 / 深链参数 |
| --- | --- | --- |
| `/login` | 登录 | `?from=<内部路径>` 登录后回跳；短名 `admin` 与完整 DN 均可登录 |
| `/` | 概览 | 目录脉搏、凭据覆盖率、统计、部门分布、目录构成、最近加入、最近操作 + 近 7 天活动 |
| `/users` | 用户 | `q` `departmentDn` `groupDn` `status` `page` `user=<dn>`（详情抽屉）`new=1`（新建弹窗） |
| `/groups` | 用户组 | `q` `category` `group=<dn>`（抽屉）`new=1`（新建弹窗） |
| `/services` | 服务账号 | `service=<dn>`（高亮并滚动到卡片）`new=1`（新建弹窗） |
| `/organization` | 组织架构 | `node=<dn>`（选中节点，缺省为 `ou=users`；可直接深链到任意部门/系统容器） |
| `/audit` | 操作审计 | `category` `q` `page`；CSV 导出 |
| `/settings` | 系统设置 | 只读状态与连接信息、目录结构、LDIF/审计导出、外观主题、安全说明、关于 |
| `*` | — | 重定向到 `/`；未登录时由路由守卫带到 `/login?from=…` |

登录页、抽屉、弹窗、筛选、分页与命令面板均与 URL 同步，刷新后可恢复。
未登录访问任意受保护路由 → `/login?from=<原路径>`；已登录访问 `/login` → `/`（或 `from`）。

### 全局命令面板

- `⌘K` / `Ctrl+K` 打开（有弹窗/抽屉打开时不叠加），顶栏搜索按钮与移动端搜索图标同样可打开。
- 输入 250ms 防抖调用 `GET /api/search?q=`；空输入显示快捷前往；结果分用户 / 用户组 / 服务账号 / 组织单元。
- `↑` `↓` 选择、`Enter` 打开、`Esc` 关闭；点击结果跳转到对应深链（用户抽屉 / 组抽屉 / 服务卡片定位 / 组织节点）。
- 移动端为全屏 sheet。

## 目录结构

```
web/
├─ index.html                 # 首屏前读取 localStorage 主题，避免闪白
├─ public/favicon.svg         # 自绘品牌 mark
├─ src/
│  ├─ main.tsx / App.tsx      # 路由、登录守卫、主题/Toast/Auth Provider、BootSplash
│  ├─ index.css               # 设计 Token（light/dark）、Tailwind @theme、动画、组件基础样式
│  ├─ lib/
│  │  ├─ api.ts               # fetch 封装：{data} 解包、{error} → ApiError、CSRF、401 广播、下载
│  │  ├─ auth.tsx / theme.tsx / toast.tsx
│  │  ├─ hooks.ts             # useAsyncData、useDebouncedValue、useHealth、useDocumentTitle
│  │  ├─ overlay.ts           # 弹层栈：Esc 只关最上层、焦点陷阱/恢复、滚动锁定
│  │  ├─ format.ts            # Asia/Shanghai 时间、相对时间、姓名拆分、校验正则、cx
│  │  ├─ visuals.ts           # 头像确定性渐变、分类/状态/审计色彩与图标映射
│  │  ├─ random.ts            # 密码生成与强度评估（crypto.getRandomValues）
│  │  ├─ nav.ts / data.ts     # 导航与快捷入口、全量用户/组/服务拉取
│  │  └─ types.ts             # API 契约类型
│  ├─ components/             # 通用 UI 与业务弹层
│  │  ├─ AppShell.tsx         # 深色侧栏、顶栏、移动抽屉、管理员菜单、⌘K 全局监听
│  │  ├─ CommandPalette.tsx
│  │  ├─ Logo.tsx / Button.tsx / Inputs.tsx / Misc.tsx / Modal.tsx / Menu.tsx
│  │  ├─ PageHeader.tsx / MemberSelector.tsx / ResetPasswordDialog.tsx
│  │  ├─ users/               # UserDrawer、UserFormModal、DeleteUserDialog
│  │  ├─ groups/              # GroupDrawer、GroupFormModal、AddMembersDialog
│  │  ├─ services/            # ServiceFormModal（新建含凭据结果页、编辑）
│  │  └─ organization/        # CreateOuModal、NodePreviews（部门成员/用户组/服务账号预览）
│  └─ pages/                  # Login / Overview / Users / Groups / Services / Organization / Audit / Settings
└─ dist/                      # npm run build 产物（后端同源托管）
```

## 交互与实现要点

- **主题**：`data-theme="light|dark"` + CSS 变量；默认浅色，记忆在 `localStorage("lumen-theme")`；
  顶栏与「系统设置 → 外观」都可切换；切换时在 `<html>` 上加 240ms `.theme-transition`。首屏前内联脚本避免闪白。
- **认证**：`GET /api/auth/session` 探测会话；`POST /api/auth/login` 使用 `credentials: same-origin`；
  写请求带 `X-CSRF-Token`；401 广播后清空本地态并由路由守卫跳转登录页。退出登录先请求服务端再清本地态。
- **弹层**：`Modal` / `Drawer` / `ConfirmDialog` / `Menu` / 命令面板共用 `useOverlay` 栈：
  Esc 仅关闭最上层；焦点陷阱与关闭后焦点恢复；打开时锁定 body 滚动；遮罩点击关闭（提交中禁用）；移动端弹窗为底部 sheet。
- **表单**：前端即时校验 + 后端错误映射（`UID_TAKEN` → 用户名、`INVALID_EMAIL` / `INVALID_PHONE` → 对应字段、
  `GROUP_EXISTS` / `OU_EXISTS` / `SERVICE_EXISTS` / 409 → 名称字段、其余 → 顶部提示）；错误字段自动聚焦。
- **删除保护**：删除用户需输入 `uid`；`LAST_GROUP_MEMBER` 在弹窗内列出阻止删除的用户组与链接；
  用户组至少保留 1 名成员（最后一人移除被拦截）；`OU_NOT_EMPTY` 展示数量；系统 OU 不提供删除入口。
- **重置凭据**：自动生成（服务端返回一次，等宽展示 + 复制 + 仅显示一次提示）与自定义（≥8 位 / 服务账号创建自定义 ≥12 位，二次确认）；
  用户组/服务账号/部门等删除均有二次确认与 loading。
- **审计**：类别 tabs 计数与统计为全量口径（`categories` 求和），列表受 `category`/`q` 过滤；时间按 Asia/Shanghai `MM-DD HH:mm:ss`；
  CSV / LDIF 通过 `fetch` + Blob 下载并读取 `Content-Disposition` 文件名；下载后提示并刷新列表。
- **头像**：按 `uid`（或 seed）确定性哈希映射 6 组柔和渐变 + 首字；管理员固定 `AD`；无外链图片。
- **无障碍**：图标按钮均带 `aria-label`；表单 `label` 关联；全局 `:focus-visible`；弹层 `role="dialog"`/`aria-modal`/焦点陷阱；
  `prefers-reduced-motion` 下关闭动画与过渡。
- **响应式**：≥1280 桌面表格/三列卡片；1024 双列；<1280 用户/审计转卡片列表；<1024 侧栏收为抽屉；
  <640 弹窗为底部 sheet、抽屉全屏、筛选与分页自适应；全站无横向溢出（表格/标签条在自身容器内滚动）。

## 验收自查记录（本地 18080 + 真实后端）

已用真实后端在浏览器（1440×900 与 390×844）验证：

- 登录：错误密码错误提示、短名 `admin` 与完整 DN、`?from=` 回跳、退出后访问 `/users` 被重定向、刷新保持登录、429/网络错误文案（代码路径）。
- 概览：统计/部门分布/目录构成/最近加入/最近操作/7 天活动均为真实数据；图例、组规模、覆盖环无截断；离线/错误/骨架态路径齐全。
- 用户：搜索/部门/组/状态筛选、防抖与 URL 同步、分页、重置；新建（校验、随机密码、重复 uid 映射、部门归属、创建后置顶高亮）；
  抽屉深链；编辑（含移动部门后深链自动更新为新的 DN）；重置密码（自动生成结果页可复制、自定义 + 二次确认）；删除（输入 uid、`LAST_GROUP_MEMBER` 阻止与组链接）；
  删除后分页回退。
- 用户组：类别 tabs 计数、搜索、卡片、抽屉、成员搜索、添加成员、移除成员（失败回滚）、最后成员保护、编辑信息、创建（至少 1 人校验）、删除。
- 服务账号：新建自动生成（结果页 Bind DN + 凭据 + 复制 + 完成高亮定位）、自定义凭据、编辑、重置凭据、删除。
- 组织架构：树展开/收起、节点选中与深链、部门成员预览、部门一览、群组/服务预览、新建部门（重名校验）、编辑描述、
  删除空部门、非空部门 `OU_NOT_EMPTY` 拦截并展示数量、系统容器无删除入口。
- 审计：分类筛选、搜索、重置、分页、统计、CSV 导出（UTF-8 BOM 中文表头）；新操作即时入审计并出现在列表。
- 设置：连接/目录/策略/控制台信息与真实环境一致；LDIF 与审计 CSV 导出、会话内最近导出记录、刷新状态、外观切换与刷新保持。
- 命令面板：`⌘K`、空态快捷前往、搜索、`↑↓`/`Enter`、跳转抽屉/卡片定位、`Esc` 关闭、移动端全屏。
- 响应式与暗色：六个主页面 + 登录 + 弹窗/抽屉/命令面板在 390px 与 light/dark 下无横向溢出、无不可读区域；控制台无 error / 失败请求。
- 构建：`npm run build` 通过（`tsc --noEmit` 0 错误）。

说明：以上交互测试中创建的临时用户/用户组/服务账号/部门均已在测试后清理，演示数据恢复为 13 用户 / 7 用户组 / 3 服务账号 / 4 部门；
测试产生的审计事件保留在审计日志中，可用后端的 `--reset-demo` 重置为干净演示数据。

## 已知边界

- 仅目录管理员可进入控制台；非管理员登录由后端 403/401 拒绝，前端按服务端错误文案展示。
- 用户/组/服务列表按后端默认排序；创建成功后用户列表会临时按 `sort=created` 展示新成员，之后交互恢复默认排序。
- 服务账号不提供独立详情抽屉：`?service=<dn>` 会高亮并滚动到对应卡片，编辑/重置/删除通过卡片菜单与按钮完成（符合 DESIGN §6.5）。
- 未实现的非必需项：登录页「跟随系统」主题（按 DESIGN 允许简化，仅浅色/深色两态）、审计类别的独立 URL 深链分享按钮。
