# Lumen LDAP Console — 视觉与交互设计说明（v1.1）

> 版本说明：§1–§9 为 v1.0 基线设计（保留作历史与通用视觉规范）；**v1.1 手动多连接改造以 §10 为准**（登录页字段、写权限校验、审计连接标识、文案与错误映射等如有冲突，按 §10 与 `docs/API.md` 执行）。

> 产品名：**Lumen**（中文副标：目录管理台 / OpenLDAP Console）。
> 定位：给运维与 IT 管理员使用的 OpenLDAP 管理台。气质要**精致、克制、有呼吸感**——像 Linear / Stripe / Notion 的质感，但拥有自己的「光谱 / 节点」视觉语言。拒绝模板化后台、拒绝廉价渐变与堆砌卡片。

## 1. 设计原则

1. **一眼看懂目录**：概览页用真实数据回答「有多少人、在哪些部门、最近发生了什么、服务是否健康」。
2. **操作有掌控感**：危险操作有清晰的后果说明与二次确认；每个成功/失败都有明确反馈；表单错误就地提示。
3. **编辑感而非后台感**：大标题 + 英文眉题（eyebrow）、Manrope 展示字体、充足留白、细腻的边框与层级。让管理目录像使用一件好工具。
4. **光的语言**：品牌名 Lumen = 光。在深色侧边栏与登录页用星点、轨道、柔光（aurora）营造「目录节点被点亮」的意象；主内容区保持干净明亮，装饰克制。
5. **真实数据，不造假**：不展示虚构的同比增幅或假曲线。所有数字、图表、动态来自 API。

## 2. 技术栈与工程约束

- React 19 + TypeScript + Vite + **Tailwind CSS v4**（`@tailwindcss/vite`），`react-router-dom`，`lucide-react`。
- 字体本地打包：`@fontsource-variable/manrope`（标题/数字/拉丁）、`@fontsource-variable/inter`（正文/拉丁）；中文回退 `PingFang SC, HarmonyOS Sans SC, Noto Sans SC, Microsoft YaHei`。**禁止外部 CDN / 外链图片**。
- 不要引入重型 UI 库（MUI/AntD/shadcn 生成物）。组件自己实现，保证视觉统一。
- 目录：`web/`；构建产物 `web/dist`。API 同源，开发时 Vite 代理 `/api` → `http://127.0.0.1:18080`（可通过 `VITE_API_PROXY` 覆盖）。
- 所有 API 细节、错误结构、字段以 `docs/API.md` 为唯一准绳。不要改后端文件；发现契约问题告知 Lead。
- 图标统一使用 `lucide-react`（1.75–2px stroke），品牌 Logo 与空状态插画可用自绘 inline SVG。

## 3. 设计 Token

用 CSS 变量 + Tailwind `@theme` 映射，支持 `data-theme="light|dark"`，记忆在 `localStorage("lumen-theme")`，默认 light。切换时在 `<html>` 上加 `.theme-transition` 做 200ms 过渡。

### Light（默认，暖纸感）
| Token | 值 | 用途 |
| --- | --- | --- |
| `--bg` | `#F6F6F3` | 主背景（带极淡噪点/光晕质感） |
| `--surface` | `#FFFFFF` | 卡片 |
| `--surface-2` | `#FAFAF8` | 次级面板/表头 |
| `--ink` | `#16181D` | 主文字 |
| `--ink-2` | `#4B505A` | 次文字 |
| `--muted` | `#7A808B` | 辅助文字 |
| `--line` | `#E8E8E3` | 边框 |
| `--line-strong` | `#D9D9D2` | 强边框/分割 |
| `--primary` | `#4F46E5` | 主色（iris indigo） |
| `--primary-2` | `#6366F1` | 渐变亮端 |
| `--primary-soft` | `#EEEEFF` | 主色浅底 |
| `--accent` | `#0EA5E9` | 天青辅助 |
| `--success` | `#0F9F6E` | 成功 |
| `--warning` | `#D97706` | 警告 |
| `--danger` | `#DC2626` | 危险 |
| `--sidebar` | `#0B0E14` | 侧边栏（始终深色） |
| `--sidebar-ink` | `#F4F5F7` | 侧边栏文字 |
| `--sidebar-muted` | `#8B93A3` | 侧边栏辅助文字 |
| `--shadow-sm` | `0 1px 2px rgba(16,24,40,.04), 0 1px 3px rgba(16,24,40,.03)` | 卡片 |
| `--shadow-md` | `0 12px 32px -12px rgba(16,24,40,.16), 0 2px 8px rgba(16,24,40,.04)` | 浮层/悬停 |

### Dark
| Token | 值 |
| --- | --- |
| `--bg` | `#0A0C11` |
| `--surface` | `#11151D` |
| `--surface-2` | `#161B25` |
| `--ink` | `#F2F4F7` |
| `--ink-2` | `#B9C0CC` |
| `--muted` | `#7F8899` |
| `--line` | `#222834` |
| `--line-strong` | `#2E3645` |
| `--primary` | `#8587FF` |
| `--primary-2` | `#A5A6FF` |
| `--primary-soft` | `rgba(99,102,241,.14)` |
| `--accent` | `#38BDF8` |
| `--success` | `#34D399` |
| `--warning` | `#FBBF24` |
| `--danger` | `#F87171` |
| `--sidebar` | `#07090D` |
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,.4)` |
| `--shadow-md` | `0 18px 40px -16px rgba(0,0,0,.65)` |

### 字体与节奏
- 展示标题：Manrope 700/750，字距 `-0.03em`；页面 H1 `28–32px`，登录页主标题 `44–56px`。数字使用 `font-variant-numeric: tabular-nums`。
- 正文：Inter 14px / 1.6；辅助 12.5–13px。
- 圆角：卡片 `20px`（大卡）/`16px`（小卡），按钮 `12px`，输入框 `12px`，chips `999px`，弹窗 `24px`。
- 间距基准 4px；页面内边距桌面 `32–40px`，内容最大宽度 `1320px`；卡片内边距 `22–28px`。
- 边框 1px `--line`；卡片用白底 + 极淡描边 + `--shadow-sm`，悬停时轻微抬升与边框加深；避免重阴影。
- 动效：150–240ms `cubic-bezier(.22,1,.36,1)`；列表进入 stagger 20ms；支持 `prefers-reduced-motion`。

## 4. 品牌与图形

- **Logo**：圆角方形（28px）深色/渐变底，内部用三个发光节点 + 连线构成抽象的「L / 目录树」，`linear-gradient(135deg,#6366F1,#22D3EE)`。侧边栏顶部：Logo + `Lumen` 字标 + 小字 `LDAP CONSOLE`；登录页同款放大版。favicon 复用。
- **头像**：无照片。按 `uid` 做确定性哈希，从 6 组柔和渐变（iris / sky / emerald / amber / rose / violet）选一组，显示姓名首字（中文取第一个字，英文取首字母大写），深色下保持对比。尺寸 28/36/44/64。
- **装饰**：登录页/概览 Hero 使用 SVG 轨道节点、点阵、径向柔光（iris + cyan，低透明度）；不要大面积俗气紫渐变。侧边栏底部有微弱星点与光晕。
- **空状态**：自绘简洁线条插画/图标组合 + 一句温和说明 + 主 CTA。
- **图标容器**：`rounded-xl` 40px 方块，浅色 tinted 背景 + 同色系图标（如用户=iris，组=emerald，服务=amber，部门=sky，审计=violet）。

## 5. 信息架构

侧边栏（深色，宽 252px，桌面固定；`< lg` 收为抽屉）：
- 品牌区 + 组织切换卡（`Test Org` / `dc=test,dc=org`，在线绿点；非下拉，纯展示）。
- 导航分组：
  - 工作台：**概览**（`/`）
  - 目录：**用户**（`/users`）、**用户组**（`/groups`）、**服务账号**（`/services`）、**组织架构**（`/organization`）
  - 系统：**操作审计**（`/audit`）、**系统设置**（`/settings`）
- 底部：LDAP 在线状态 mini 卡（延迟 ms、`LDAPv3`）；管理员行（头像 AD、目录管理员、退出登录图标按钮）。
- 当前项：浅色光晕 pill + 左侧 2px 高亮 indicator + 图标高亮；悬停有柔和背景。

顶栏（sticky，高 64px，背景半透明模糊）：
- 左：移动端菜单按钮；桌面端显示当前页面小眉题或面包屑（如 `目录 / 用户`）。
- 右：全局搜索触发按钮（放大镜 + “搜索目录、用户、用户组…” + `⌘K` 键帽）、主题切换（Sun/Moon）、管理员头像菜单（退出登录、系统设置）。移动端隐藏搜索文字、保留图标。

页面路由：`/login`、`/`、`/users`、`/groups`、`/services`、`/organization`、`/audit`、`/settings`。未登录访问任意页 → `/login`；已登录访问 `/login` → `/`。404 → 返回概览。

## 6. 页面规格

### 6.1 登录页 `/login`
- 双栏：左 46% 暖白/纸感表单区（桌面）；右 54% 深色沉浸视觉区。移动端仅表单 + 顶部品牌 + 精简状态。
- 左侧：顶部品牌；中部大标题 **“让目录管理，清晰而优雅。”**（可再一行小字：集中管理用户、用户组、服务账号与组织架构。）；下方登录表单：
  - 小眉题 `ADMIN ACCESS`
  - H2 “欢迎回来”，副文 “使用 LDAP 管理员凭据登录控制台。”
  - 字段：管理员 DN（默认预填 `cn=admin,dc=test,dc=org`，等宽字体，可改）；密码（显示/隐藏切换）。
  - 主按钮 “进入控制台” →（加载态 spinner；Enter 提交）。下方提示小字：凭据仅用于 LDAP 绑定，不写入磁盘。
  - 错误：按钮上方红色提示条（带 AlertCircle），服务端错误信息原样显示；429 显示限流提示。
  - 底部：`Lumen v1.0 · OpenLDAP 目录管理台`。
- 右侧：深色 `#0B0E14`，aurora 光晕 + 网格/点阵；顶部右侧实时状态胶囊（绿点 + “目录服务在线” + 延迟 ms，来自 `/api/health`，失败显示“连接检测中/离线”）。中央为「目录星图」：中心发光核心“dc=test,dc=org”，环绕 4 个节点：用户 / 用户组 / 服务账号 / 组织部门，连线与呼吸脉冲；旁边或下方小字 `OpenLDAP 2.6.15 · LDAPv3 · TLS`。底部引用式文案：“一个目录，连接每一个人与每一项服务。” 视觉要有层次但不喧宾夺主。
- 未登录时 `/api/health` 可公开调用。登录成功写入状态并跳转 `from` 或 `/`。

### 6.2 概览 `/`
- 页头：眉题 `DIRECTORY OVERVIEW`；H1 问候语（按本地时间：早上好/下午好/晚上好，管理员）+ 副文 “这里是 Test Org 目录的实时概览。”；右侧：日期 chip（如 `12月16日 · 周三`）与主按钮 “新建用户”（打开用户创建弹窗或跳转 `/users?new=1`，建议直接跳转并自动打开创建弹窗）。
- **Hero 行（12 栅格）**：
  - 左 8 栏：深色「目录脉搏」大卡（圆角 24px，`#0D1118` 底 + aurora + 细网格）。左侧：小眉题 `DIRECTORY PULSE`、标题 “目录服务运行正常”、副文 `dc=test,dc=org · OpenLDAP 2.6.15`；3 个内联指标（延迟、在线状态、Base DN）；右侧装饰轨道图（核心 + 3 节点，CSS/SVG 动画）与一个“查看系统设置 →”链接。若离线，卡面切换为警示态：标题“目录服务不可达”、红点、显示错误说明/重试按钮。
  - 右 4 栏：浅色「账户安全」卡：标题 “凭据覆盖率”、大号 `13/13`、环形/线性进度、说明 “已设置密码的用户”；下方快捷入口 2 个小按钮：“创建用户组”、“新建服务账号”。（数据来自 `passwordCoverage`。）
- **统计卡 4 张**（`grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`）：用户账户、用户组、组织部门、服务账号。每张：图标 tint、标签、大数字、底部一句真实上下文（如 “分布在 4 个部门” / “平均 3.6 人/组” / “含 4 个部门” / “均可用于绑定”）。整卡可点击跳转对应页面；悬停上浮 + 箭头显现。卡片右上可加极小 sparkline/装饰条（不要假数据）。
- **中间行**：三段式分布区。左「部门分布」卡：条形图（每行：部门名、人数、占比条、人数），按人数倒序；无部门时展示空状态；点击某行跳 `/users?departmentDn=…`。中「目录构成」卡：环形图（用户/组/服务/部门 4 段，使用真实 `counts`，中心显示总数或“目录条目”），图例带数量与颜色圆点；配色：iris / emerald / amber / sky。右「用户组规模」卡：`groupSizes` 的 Top 3（组名、人数、条），底部 “共 N 个用户组 / 查看全部 →”，无组时展示空状态。栅格：`xl`（≥1280）为 4 / 5 / 3 栏；`lg`（1024–1279）部门 7 栏 + 构成 5 栏、用户组规模整行 12 栏且 Top 3 横排三列；`lg` 以下单列堆叠。
- **底部行**：`xl` 为 7 / 5 栏、`lg` 为 6 / 6 栏。左「最近加入」卡（`recentUsers`，最多 5 条）：头像、姓名/uid、职位·部门、相对时间；右上 “全部用户 →”。右「最近操作」卡（`recentAudit`，最多 6 条）：动作图标、`操作人 → 对象`、相对时间、结果小点；右上 “全部审计 →”；7 天活动条固定在卡片底部。空状态要精致。
- 所有数据并行加载；整页骨架屏；失败显示错误卡 + 重试。
- 快捷按钮：点击“新建用户”跳转 `/users?new=1`；组/服务按钮跳转对应页并 `?new=1`。

### 6.3 用户 `/users`
- 页头：眉题 `DIRECTORY / USERS`，H1 “用户”，副文 “管理目录成员、部门归属与访问组。”；右侧主按钮 “新建用户”（Plus）。
- 工具栏：圆角搜索框（Search 图标、placeholder “搜索姓名、用户名、邮箱或职位…”，清空按钮；输入 250ms 防抖）；部门筛选下拉（全部部门 / 各 dept / 未分组，数据来自 `/api/ous`）；用户组筛选下拉（全部用户组 + 各组）；状态筛选（全部状态 / 正常 / 未设密码 / 已锁定，可收进下拉）；结果计数 “共 N 位用户”；若有筛选条件显示“重置”。URL 查询参数同步：`q`、`departmentDn`、`groupDn`、`status`、`page`、`user`（打开抽屉）、`new=1`（打开新建弹窗）——便于深链与测试。
- 表格（桌面）：卡片容器，圆角 20px，表头浅底。列：成员（头像+姓名+uid+邮箱，两行）、部门（chip 或文字）、职位、用户组（最多展示 2 个 chip + `+n`，无则 “—”；hover chip 显示全名）、状态（绿点/灰点/红点 + 文案）、操作（“…” 菜单：查看详情 / 编辑 / 重置密码 / 删除）。行悬停高亮，整行点击打开详情抽屉。加载时骨架行；空状态（区分“无数据”与“筛选无结果”）。
- 分页：左侧 “第 x–y 位，共 N 位”；右侧上一页/页码/下一页；每页 10。移动端：表格改为卡片列表（姓名、邮箱、部门、组、状态、菜单），不横向滚动破版。
- **用户详情抽屉**（右侧，宽 480–520px，`rounded-l-3xl`，遮罩模糊）：
  - 顶部：大号渐变头像、姓名、`@uid`、状态 pill、职位；右上关闭。
  - 操作条：主按钮 “编辑资料”、次按钮 “重置密码”、危险 “删除”（图标按钮或菜单）。
  - 信息区：部门、邮箱（mailto）、电话、工号、创建时间、更新时间、DN（等宽、带复制按钮）。
  - “所属用户组”：chips 列表（可点击跳转 `/groups?group=…`）；空状态 “尚未加入任何用户组”。
  - “备注”：description 或 “暂无备注”。
  - 关闭：Esc / 点遮罩；打开后焦点管理；URL `?user=<dn>` 同步，可刷新恢复。
- **新建/编辑用户弹窗**（居中，宽 ~720px，圆角 24px，遮罩模糊，移动端全屏 sheet）：
  - 标题行：图标 + “新建用户” / “编辑用户”，副文说明。
  - 两栏布局（桌面）：左列「基本信息」：姓名 cn*、用户名 uid*（编辑时禁用并注明不可修改）、邮箱、手机、职位；右列「组织与安全」：部门*（下拉，来自 `/api/ous` 的 departments；可含“未分组”）、工号、初始密码*（仅新建；密码显示切换、随机生成按钮、强度条/至少 8 位提示）、备注。编辑模式密码区替换为提示 “密码请通过「重置密码」单独操作”。
  - 底部：取消 / 创建用户（提交中 spinner）。前端校验 + 后端错误就地映射到字段或顶部提示（如 `UID_TAKEN` 映射到 uid 字段）。成功关闭并刷新列表，toast。
  - 编辑时可改部门（调用 PATCH 移动）；成功后刷新。
- **重置密码弹窗**：单选/分段：自动生成强密码（默认，推荐）/ 自定义密码；自定义需 ≥8 位与确认；提交后自动生成的结果展示在一个等宽密码框 + 复制按钮 + “仅显示一次，请立即保存” 提示；自定义则直接成功 toast。错误保留弹窗内提示。
- **删除用户确认弹窗**：红色危险图标、标题 “删除用户 林辰？”、说明将移除其目录条目并从所有用户组/负责人中移除；展示所属组列表；要求输入 `uid` 才能启用 “确认删除”；若用户是某组最后一名成员，删除后该组保留为空组（不再阻止删除）。成功后关闭抽屉/弹窗、刷新列表、toast。

### 6.4 用户组 `/groups`
- 页头：眉题 `DIRECTORY / GROUPS`，H1 “用户组”，副文 “用组来组织团队与访问权限。”；主按钮 “新建用户组”。
- 概览条/筛选：类别分段控件（全部 / 团队 / 权限 / 未分类，带数量）；搜索框（组名或描述）。URL 同步 `q`、`category`、`group`（打开抽屉）、`new=1`。
- 卡片网格（`sm:grid-cols-2 xl:grid-cols-3`）：每张卡：
  - 顶行：类别图标 tile（团队=UsersRound iris，权限=ShieldCheck amber，项目=FolderKanban sky，未分类=Shapes slate）+ 类别 pill + 右侧 “…” 菜单（编辑信息 / 删除）。
  - 组名（20px 粗）+ 描述（2 行截断）。
  - 成员头像叠放（最多 5 个，其余 `+n`）+ “N 位成员”。
  - 底部：“管理成员 →” 链接（整卡点击也可打开抽屉）；微妙 hover 抬升 + 顶部淡色光条。
  - 空状态区分无数据/筛选无结果；加载骨架卡。
- **用户组抽屉**（右侧 500px）：组图标、名称、类别 pill、描述；操作：编辑信息、删除。成员区：标题 “成员 · N”，搜索框（本地过滤已加载成员），成员列表行（头像、姓名、职位/部门、移除按钮）；底部“添加成员”按钮。添加成员打开子弹窗/内嵌搜索选择：列出不在组内的用户（搜索姓名/uid/邮箱），可多选，确认后 PATCH 更新（允许移除最后一名成员，组保留为空组并显示空态引导）。每次变更即时保存 + 失败回滚 + toast。若从用户详情跳转 `?group=` 可打开。
- **新建/编辑用户组弹窗**：组名*（编辑禁用）、类别分段（团队/权限/项目/其他）、描述、成员选择器（搜索 + 可选用户列表 + 已选 chips；**初始成员可选，可留空创建空组**，不再有“至少 1 名成员”必填校验；编辑时成员变更在抽屉管理）。若成员选择器复杂，可用两栏：左可搜索用户列表，右已选成员。
- **删除组确认**：说明“仅删除用户组，不会删除成员账户”；确认后 toast。

### 6.5 服务账号 `/services`
- 页头：眉题 `DIRECTORY / SERVICES`，H1 “服务账号”，副文 “供应用与自动化任务绑定的非人类账号。”；主按钮 “新建服务账号”。
- 顶部提示条（info）：服务账号位于 `ou=services`，使用 `organizationalRole + simpleSecurityObject`，可通过 `cn=<名称>,ou=services,dc=test,dc=org` 进行 LDAP simple bind；建议最小权限、定期轮换。右侧 “查看系统设置 →”。
- 卡片网格（`md:grid-cols-2`，宽屏仍 2 列留白大气）：每张：
  - 顶行：KeyRound 图标 tile（amber）+ 名称 + 状态 pill “凭据已配置”；右侧 “…” 菜单（编辑信息 / 重置凭据 / 删除）。
  - 描述（2 行）。
  - Bind DN 代码条：`cn=jenkins-bind,ou=services,dc=test,dc=org` 等宽、深色/浅灰底、复制按钮。
  - 负责人：头像 + 姓名 + 部门；无则 “未指定负责人”。
  - 底部：创建/更新时间小字；操作按钮 “重置凭据”。
  - 空状态；加载骨架。
- **新建服务账号弹窗**：名称*（cn，正则 `^[a-z][a-z0-9._-]{1,31}$` 或允许字母数字._-，提示将作为 DN 一部分）、用途描述、负责人（用户下拉，可选）、初始凭据（自动生成 / 自定义，至少 12 位）。成功后展示 “凭据已生成” 状态：Bind DN + 生成密码（等宽 + 复制 + 仅显示一次提示），按钮 “完成”。若自定义则 toast 并刷新。
- **编辑服务账号**：描述、负责人；名称只读。
- **重置凭据**：同用户重置密码的交互，结果仅显示一次。
- **删除确认**：说明使用该凭据的应用将立即无法绑定；确认后删除。

### 6.6 组织架构 `/organization`
- 页头：眉题 `DIRECTORY / ORGANIZATION`，H1 “组织架构”，副文 “浏览目录树，管理部门与系统容器。”；主按钮 “新建部门”（Plus；仅允许在用户 OU 下）。
- 两栏：左 5 栏「目录结构」卡（sticky 可选）：顶部展示根节点 `Test Org` / `dc=test,dc=org` 与总人数；下方可展开树：
  - 根的直接子节点：用户（ou=users，含部门子节点）、用户组、服务账号；部门可继续展开子部门。
  - 每行：展开箭头（有子节点时）、类型图标 tile（小）、名称、计数 pill（用户数/组数/服务数）；当前选中高亮。点击行选中；点击箭头展开/收起。默认展开 `ou=users`。
  - 系统节点标签（“系统容器”）；部门节点 hover 显示 “+ 子部门” 小按钮（可选）。
- 右 7 栏「节点详情」卡：
  - 选中节点时：眉题（`DEPARTMENT` / `SYSTEM CONTAINER` / `ROOT`）、大标题 + 图标 + 描述、完整 DN（等宽 + 复制）、统计块（部门：用户数；users：用户数+部门数；groups：组数；services：服务数；root：全部）。
  - 操作：`ou=users` → “新建部门”；部门 → “查看该部门用户”（跳 `/users?departmentDn=…`）、“新建子部门”（若允许）、“编辑描述”、“删除部门”（非空时禁用/提示或允许点击后展示后端返回的阻止原因）；groups → “查看用户组”；services → “查看服务账号”；root → 刷新/总览。
  - 部门：成员预览列表（调用 `/api/users?departmentDn=…&pageSize=6`）：头像、姓名、职位、邮箱；底部 “查看全部 N 人 →”。空部门精美空状态。
  - groups/services 节点：预览列表（组名+成员数/服务名+描述）与跳转链接。
  - 未选中或初始：选中 `ou=users` 或 root；URL `?node=<dn>` 同步。移动端上下堆叠，树卡不 sticky。
- **新建部门弹窗**：部门名称*、上级部门（默认 `ou=users`，可选已有部门；展示路径）、描述。成功后刷新树并选中新节点。错误就地显示（重名等）。
- **编辑描述弹窗**：仅 description。
- **删除部门确认**：说明仅可删除空部门（无子部门且无用户）；若失败展示后端 `OU_NOT_EMPTY` 给出的数量（用户/子部门）。
- 数据：`/api/ous` + 按需用户预览；加载骨架。

### 6.7 操作审计 `/audit`
- 页头：眉题 `SECURITY / AUDIT TRAIL`，H1 “操作审计”，副文 “记录每一次登录与目录变更，便于追溯与合规检查。”；右侧按钮 “导出 CSV”（Download，调用 `/api/audit/export`，带加载态；通过 fetch blob 下载）。
- 统计条（4 张小卡或一条分段卡）：今日操作、近 7 天、成功登录、失败操作（来自 `stats`）。
- 筛选：类别 tabs（全部 / 认证 / 用户 / 用户组 / 服务账号 / 组织架构 / 系统，带数量）；搜索框（操作人/对象/详情/动作）；右侧结果计数。URL 同步 `category`、`q`、`page`。
- 审计列表（卡片内表格，桌面列：时间、动作、对象、操作人、IP、结果；移动端两行卡片）：
  - 动作：彩色 tinted 圆角图标（按类别）+ 中文动作名（`actionLabel`）+ 细 mono `action` 可省略（可放 tooltip）。
  - 对象：主文字 `target` + 下方 detail 摘要（1 行截断，hover 可 title 全量）。
  - 时间：`MM-DD HH:mm:ss`，hover 显示完整本地时间。
  - 结果：成功=绿色 pill “成功”，失败=红色 pill “失败”；登录失败归 auth。
  - 空状态；加载骨架；分页 12/页。
- 分类颜色：auth=sky、user=iris、group=emerald、service=amber、ou=violet、system=slate。
- 导出 CSV 后 toast。

### 6.8 系统设置 `/settings`
- 页头：眉题 `SYSTEM / SETTINGS`，H1 “系统设置”，副文 “查看 LDAP 连接、目录结构与控制台运行信息。”；右侧 “刷新状态” 按钮（带旋转动画）。
- 顶部「服务状态」大卡：左侧在线状态（脉冲绿点）+ “OpenLDAP 运行正常” + `LDAPv3 · TLS`；右侧三项：响应延迟、Base DN、控制台版本；若离线红色提示与重试。
- 网格卡片（2 列）：
  1. **LDAP 连接**：LDAP 地址、LDAPS 地址、管理员 DN、组织、产品/版本；每行右侧复制按钮（mono）。
  2. **目录结构**：`ou=users`、`ou=groups`、`ou=services`、Base DN；当前统计（用户/组/服务/部门）。
  3. **数据与备份**：说明 “导出完整目录 LDIF（包含密码哈希，请妥善保管）”；按钮 “导出 LDIF”（fetch blob 下载，loading）与 “导出审计 CSV”；上次导出时间可仅本会话显示（optional）。
  4. **外观**：主题选择三选一卡片（浅色 / 深色 / 跟随系统）或简化为浅色/深色切换；说明会保存在本机浏览器。
  5. **控制台与安全**：会话时长 8 小时、HttpOnly + SameSite Cookie、CSRF 校验、凭据仅存内存、密码 SSHA 哈希、审计日志；每项小图标 + 说明，做成紧凑清单。
  6. **关于 Lumen**：Logo、版本、构建、服务地址 `http://127.0.0.1:18080`、数据来源；小字 “Lumen · 为 OpenLDAP 设计的目录管理台”。
- 数据来自 `/api/system`；加载骨架；错误重试。
- 注：所有配置只读展示，不提供修改 LDAP 连接或管理员密码的功能（避免误操作）。

### 6.9 全局命令面板（⌘K / Ctrl+K）
- 顶栏搜索按钮打开；也可快捷键打开（已登录页面）。模态居中顶部（top 12vh，宽 640px），圆角 20px，遮罩模糊。
- 输入框（自动聚焦）：搜索用户、用户组、服务账号、组织单元；250ms 防抖调 `/api/search?q=`；空输入显示 “快捷前往” 列表（概览、用户、用户组、服务账号、组织架构、审计、设置）与操作提示（↑↓ 选择，↵ 打开，Esc 关闭）。
- 结果按类别分组展示，图标 tint + 标题 + 副标题；键盘 ↑↓ 高亮、Enter 打开；点击也可。选中用户 → `/users?user=<dn>`；组 → `/groups?group=<dn>`；服务 → `/services?service=<dn>`（打开该服务详情/编辑，或定位卡片并高亮；至少高亮并 toast 或打开重置弹窗均可，建议支持 `?service=` 高亮卡片并滚动）；OU → `/organization?node=<dn>`。
- 加载态、无结果空态（带搜索词）；失败提示。
- 移动端可点顶部搜索图标打开（全屏 sheet）。

## 7. 通用组件与交互

- **按钮**：primary（iris 渐变/实色，白字，阴影）、secondary（白底描边）、ghost（透明 hover）、danger（红字/红底确认）、icon-button（36px 圆角 10px）。`active:scale-[.98]`；禁用态降低对比 + `cursor-not-allowed`；loading 显示 spinner 且锁定。
- **输入框/下拉/文本域**：高 42px，圆角 12px，1px 边框，focus 时 iris 环（3px soft）；错误态红边 + 字段下方红字；下拉用自绘 popover 或原生 select 美化（原生 select 可接受，但需统一高度与箭头样式）。必须适配深色。
- **Modal**：居中；遮罩 `bg-black/40 backdrop-blur-sm`；入场 scale .97→1 + fade；Esc/遮罩关闭（提交中禁止关闭）；焦点陷阱与恢复；`role="dialog" aria-modal`。
- **Drawer**：右侧滑入；遮罩；Esc 关闭；body 滚动锁定。
- **Dropdown menu**：圆角 14px，浮层阴影，菜单项 hover；点击外部关闭；键盘可用（可选）。
- **Toast**：右下角堆叠（移动端底部居中），深色胶囊或白卡加阴影，成功/失败/信息图标 + 文案 + 关闭；3.5s 自动消失；可同时多个。
- **Skeleton**：shimmer 动画，匹配真实布局；避免加载时大跳动。
- **复制按钮**：点击后图标变 Check + toast/内联提示；支持 `navigator.clipboard` 失败降级。
- **确认危险操作**：统一红色图标、影响说明、取消/确认；删除用户需输入 uid；其余删除可仅按钮确认（组/服务/部门）；提交时 loading。
- **时间**：中文相对时间（刚刚 / N 分钟前 / N 小时前 / 昨天 / M月D日）；>7 天显示日期；title 完整时间。时区按浏览器本地或 Asia/Shanghai（`Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai' })` 可确保一致，但相对时间用当前时间差）。
- **响应式**：≥1280 宽松桌面；1024 双栏；768 单栏；390 手机：侧栏抽屉、顶栏紧凑、表格转卡片、弹窗变底部/全屏 sheet、操作按钮保持可点。所有页面不能横向溢出。
- **可访问性**：所有图标按钮有 `aria-label`；表单 label 关联；focus-visible 环；对比度达标；Esc 关闭浮层；`prefers-reduced-motion` 降级。

## 8. 验收清单（QA 会逐项检查）

1. 登录：错误密码显示错误；`admin` 短名与完整 DN 均可登录；刷新保持登录；退出后回登录页且访问 `/users` 被重定向；`?from=` 或直接进入 `/users` 生效。
2. 概览：所有数字与真实数据一致；部门分布/构成图正确；最近加入/最近操作渲染；卡片/按钮可达对应页面；离线态（可选模拟）不崩溃。
3. 用户：搜索、部门/组/状态筛选、分页、重置、空态；新建（含校验、重复 uid、部门归属正确、新用户可用密码绑定 LDAP）；编辑（含改部门后组成员关系仍正确）；重置密码（生成/自定义，生成密码可复制，且能通过新密码绑定验证）；删除（含唯一成员阻止提示、输入 uid 确认）；详情抽屉深链刷新恢复。
4. 用户组：卡片、搜索/类别筛选；新建至少 1 人、之后加/减成员、编辑描述、删除；成员移除保护；组详情深链。
5. 服务账号：新建（生成/自定义凭据）、编辑、重置凭据、删除；生成凭据可绑定验证（QA/后端会验证）。Bind DN 复制。
6. 组织架构：树展开/收起、选择节点、部门成员预览、新建部门、编辑描述、删除空/非空部门、系统 OU 保护、深链。
7. 审计：列表、分类筛选、搜索、分页、统计、CSV 导出、时间显示；所有刚才操作应出现在审计中。
8. 设置：信息与真实环境一致（baseDn、URL、port、version、计数），LDIF 导出可下载、非空、编码正确。
9. 命令面板：⌘K 打开、搜索、↑↓/Enter、跳转/打开详情、Esc 关闭。
10. 暗色主题：所有页面/弹窗/抽屉/表格/输入框可读、无白块；主题刷新后保持。
11. 手机 390px：登录、概览、用户、组、组织、审计无横向溢出；侧栏抽屉正常。
12. 控制台无报错（除预期 401 会话探测外），无失败网络请求，无 React key/警告。
13. 视觉：层级清晰、对齐一致、留白舒适、没有文字截断异常/重叠、没有未完成占位；登录页与概览首屏有“惊艳感”。

## 9. 交付物

- `web/` 完整源码 + 可构建；`npm run build` 成功；`web/dist` 产出。
- 不修改 `server/`；如需契约调整，在 `docs/API.md` 提议或告知 Lead。
- 提交前自查：`npm run build`、TypeScript 无错误、上述验收清单最少手动过一遍核心流程（能用浏览器更好）。

---

# 10. 多连接 / 手动连接改造（v1.1）

> 背景：原版 LDAP 连接固定由服务端环境变量提供。v1.1 将 LDAP 连接剥离为**登录时手动填写**的会话级配置，可连接任意 LDAP 目录；服务端环境仅作为默认预填（`LDAP_*`）与兼容脚本的缺省连接。视觉语言、品牌与既有页面布局保持不变。

## 10.1 登录页 `/login`（重点改造）

### 布局
- 保持双栏：左侧暖纸质感表单区（46%），右侧深色「目录星图」视觉区（54%）；移动端仅表单 + 顶部品牌/状态。
- 表单区高度可能因字段增加而超过 900px：允许页面纵向滚动；桌面 1440×900 下应尽量把基础 4 字段 + 主按钮收在一屏内（可压缩顶部 hero 文案与字段间距），高级选项折叠。
- 左侧顶部品牌不变；主标题改为 **“让目录管理，清晰而优雅。”**（可保留），副文建议：**“连接任意 LDAP 目录，集中管理用户、用户组、服务账号与组织架构。”**
- 眉题：`LDAP ACCESS`；H2：**“连接目录”**；副文：**“填写 LDAP 目录地址与管理凭据，登录后仅作用于该目录。”**（登录错误/加载状态保留）。

### 字段与交互
1. **已保存连接**（有本地保存记录时显示）：
   - 位于表单字段上方。桌面显示为一行可换行的连接 chip 列表（最多 8 个 + 新建）：每个 chip 显示连接名（或主机名）与主机；当前选中高亮（iris 软底 + 边框）；点击填充该连接的字段（**不回填密码**）并把焦点移到密码框。
   - 另有一个 `＋ 新建连接` chip：点击清空连接专属字段（url/baseDn/dn/容器/CA/名称）并恢复默认连接预填，清空密码，聚焦第一个字段；不删除已保存记录。
   - 选中的已保存连接旁提供删除按钮（Trash2 图标，`aria-label="删除已保存连接：<name>"`），仅删除本机保存记录（需轻确认或直接删除 + toast，不发起网络请求）；若删的是当前选中项，切回默认/下一条或清空。
   - 无保存记录时不显示该区域（不要留空占位）。
2. **服务器地址** `name="url"`（必填）：
   - 默认值来自 `defaults.url`（如 `ldap://ldap.example.com:389`）；placeholder `ldap://host:389 或 ldaps://host:636`；等宽字体。
   - 辅助文案：`支持 ldap:// 与 ldaps://；省略协议时按 ldap:// 处理`。
   - 当用户修改为与默认连接不同的 URL 时，右侧状态胶囊显示中性态 **“登录时校验连接”**（不再显示默认目录延迟）；恢复为默认 URL 时显示 health 状态与延迟。
3. **Base DN** `name="baseDn"`（可选）：
   - 默认值来自 `defaults.baseDn`；placeholder `dc=example,dc=com`；等宽字体。
   - 辅助文案：`留空则在登录时自动探测；有多个 namingContext 时需手动填写`。
4. **管理员 DN** `name="dn"`（必填）：
   - 默认值来自 `defaults.adminDn`；placeholder `cn=admin,dc=example,dc=com`；等宽字体。
   - 辅助文案：`支持完整 DN 或短名（如 admin，映射为 cn=admin,<Base DN>）`。
   - 注意：不再固定默认管理员 DN；登录账号需对 Base DN 具有写权限（后端非破坏性写权限探测，只读账号 `403 ADMIN_WRITE_REQUIRED`），写操作仍受目录 ACL 约束。
5. **密码** `name="password"`（必填）：显示/隐藏，不预填，`autoComplete="current-password"`。
6. **高级连接选项**（折叠，默认收起）：
   - 折叠触发器：`高级连接选项` + ChevronDown；展开后显示：
     - **连接名称** `name="connectionName"`（可选）：placeholder `例如 测试目录`；辅助：`留空则使用目录组织名或主机名；仅用于界面显示与保存连接`。
     - **用户容器** `name="usersBaseDn"`：默认空白；placeholder 随 Base DN 动态变化 `ou=users,<Base DN>`；辅助：`留空自动使用 ou=users,<Base DN>`。
     - **用户组容器** `name="groupsBaseDn"`：placeholder `ou=groups,<Base DN>`。
     - **服务账号容器** `name="servicesBaseDn"`：placeholder `ou=services,<Base DN>`。
     - 三容器辅助：`必须位于 Base DN 子树内；组/服务容器不可等于 Base DN；留空使用默认容器`。
     - **TLS CA 证书** `name="tlsCaPem"`（文本域，4 行，等宽小字）：placeholder `-----BEGIN CERTIFICATE-----…`；辅助：`仅使用 ldaps:// 且为自签证书时填写；PEM 文本 ≤16KB；不填写则按系统信任链校验`。
     - **自动创建缺失容器**（checkbox，默认勾选）：标签 `自动创建缺失的容器`；辅助：`登录时若用户/组/服务容器不存在，将以当前账号权限创建为 organizationalUnit；关闭后缺失将报错并拒绝登录`。
7. **恢复默认**：表单右上方（或已保存连接行右侧）提供小文字按钮 `恢复默认`，仅恢复默认连接的预填值并清空密码/高级字段（不删除保存记录）。
8. **错误提示**：沿用 InlineAlert。将后端错误就地展示；若错误码属于 URL/Base DN/管理员 DN（`INVALID_LDAP_URL`、`LDAP_HOST_NOT_ALLOWED`、`BASE_DN_NOT_FOUND`、`BASE_DN_REQUIRED`、`ADMIN_DN_REQUIRED`、`CONTAINER_MISSING`、`CONTAINER_NOT_OU`、`INVALID_CONTAINER_DN`、`INVALID_CA_CERT`、`INVALID_DN`），除顶部提示外尽量给出字段红边/字段下错误；`UNAUTHENTICATED` 显示“账号或密码不正确…”；`RATE_LIMITED` 显示服务端文案；`LDAP_UNAVAILABLE`/`LDAP_TIMEOUT`/`LDAP_ERROR` 原样显示并在下方提示检查地址、网络与 CA。
9. **`ADMIN_WRITE_REQUIRED` / `ADMIN_CHECK_UNSUPPORTED`**：不绑定具体字段；顶部原文 + hint「控制台仅允许对 Base DN 具有写权限的目录管理员账号登录；普通目录用户即使可以绑定也会被拒绝」，焦点回密码/地址均可（按现有 default 分支保持焦点）；不自动展开高级。
10. **提交按钮**：`连接并进入控制台`；加载状态 `正在连接目录…`；提交时禁用；成功 toast 可显示 `已连接 {connectionName}` 并跳转 `from` 或 `/`。
11. **密码与安全说明**：保留 `凭据仅用于本次 LDAP 绑定校验，不写入磁盘；会话 Cookie 为 HttpOnly，8 小时滑动过期。` 追加/合并：`连接配置（不含密码）仅保存在本机浏览器。`

### 本地保存（前端实现）
- `localStorage` key：`lumen-connections`，数组（最近使用在前，最多 8 条）：
  ```ts
  { id: string; name: string; url: string; baseDn: string; adminDn: string;
    usersBaseDn?: string; groupsBaseDn?: string; servicesBaseDn?: string;
    tlsCaPem?: string; autoProvision?: boolean; lastUsedAt: string }
  ```
- **绝不保存密码**。CA PEM 为公开证书，可保存。
- 登录成功后保存/更新：用登录响应 `server` 的归一化值（`ldapUrl`、`baseDn`、`adminDn`、三个容器、`connectionName`）作为 URL/Base/容器，`name` 优先取表单连接名称，其次 `server.connectionName`；按 `ldapUrl + baseDn + adminDn` upsert；`autoProvision` 存表单值；`tlsCaPem` 存表单值（空则省略）。清空密码。
- 页面加载：读取 profiles + `/api/auth/session` 的 `defaults`；若存在 profiles，默认选中最近使用的一条并填充其字段（密码空）；否则用 defaults 预填。URL 参数 `from` 保持。
- 失败登录不保存 profile（或仅保留用户已填内容，不持久化）。

### 右侧视觉与文案
- 星图中心 Base DN 改为跟随表单 `baseDn`（为空显示 `自动探测 Base DN`）；状态胶囊：
  - 表单 URL 等于默认 URL → 沿用 health 的“目录服务在线 + 延迟” / 离线态；
  - URL 已修改 → 中性态 `登录时校验连接`（LiveDot 灰/琥珀，无延迟）。
- 右下角信息改为：
  - 第一行：`LDAPv3 · 手动连接`（或 `LDAP / LDAPS`）
  - 第二行：`{form.baseDn || '自动探测 Base DN'}`
- 引文保留：“一个目录，连接每一个人与每一项服务。”
- 副标：`Lumen · 为 LDAP 目录设计的控制台`。
- 左侧 footer：`Lumen v1.1.1 · LDAP 目录管理台`；右侧小字：`需具备目录写权限的管理员账号 · 凭据不落盘`。
- 文案中避免把连接写死为 OpenLDAP / 2.6.15 / ldap.test.org；仅在 `defaults.product/version` 存在时可在视觉区极弱化展示，或直接使用通用文案。

## 10.2 应用外壳（AppShell）
- 侧栏组织卡：
  - 主行：`server?.organization || server?.connectionName || 'LDAP 目录'`；
  - 次行：`server?.baseDn || '未连接'`（mono）；`title` 可显示 `连接名 · URL`。
  - 在线点沿用 health（`/api/health` 已按会话连接检测）。
- LDAP 状态卡：`LDAPv3` 标签优先显示 `server?.protocol || 'LDAPv3'`；延迟来自健康检查。
- 管理员菜单：
  - 顶部仍显示头像、姓名、角色、DN；追加一行当前连接：`server?.connectionName`（截断，title 显示 URL/Base DN）。
  - 菜单项：`系统设置`；**`切换 LDAP 连接`**（图标 `Unplug` 或 `Cable`/`RefreshCw`）；`退出登录`（danger）。
  - 点击“切换 LDAP 连接”：调用 `logout()`，toast `已断开连接` / `请选择或新建 LDAP 连接`，`navigate('/login', { replace: true })`。与普通退出共用 loading/保护。
- 头像用户名、菜单默认 fallback 不再写死 `cn=admin,dc=test,dc=org`；使用 `user?.name ?? '目录管理员'`、`user?.dn ?? ''`。
- 移动端侧栏/顶栏同步。

## 10.3 系统设置 `/settings`
- 页头描述：`查看当前 LDAP 连接、目录结构与控制台运行信息。`
- 页头操作：次要按钮 **`切换 / 新建连接`**（Unplug 图标；退出并跳 `/login`） + `刷新状态`。
- 服务状态 Hero：`{server.name || server.product || 'LDAP'} 运行正常`（离线 `目录服务不可达`）；副行：`baseDn · {product}{version ? ' '+version : ''} · {protocol || 'LDAPv3'} · {tls ? 'LDAPS' : '未启用 TLS'}`。
- “LDAP 连接”卡改为 **“当前连接”**：
  - `连接名称`：`server.connectionName`（copy=false 或 copy）
  - `服务器地址`：`server.ldapUrl`（mono，copy）
  - `传输安全`：`server.tls ? 'LDAPS（已启用）' : 'LDAP（明文；可改用 ldaps:// 连接）'`（若 `tlsCaConfigured`，追加 `· 自定义 CA`）
  - `管理员 DN`：`server.adminDn`（copy）
  - `Base DN`：`server.baseDn`（copy）
  - `目录产品`：`{server.name || server.product || 'LDAP'}{server.version ? ' '+server.version : ''}`（mono=false, copy=false）
  - `目录地址`：`{server.host}:{server.port}`（可与服务器地址合并；可选）
  - 说明块：`连接信息在登录时手动填写并仅保存在当前会话；切换到其他目录请点击“切换 / 新建连接”。管理员密码不落盘、不回显。`
  - 不再展示写死的 LDAPS 地址 `ldap.test.org`；若 `server.ldapsUrl` 为 null，不显示该行或显示“—”。
- “目录结构”卡：容器 DNs 直接取 `directory.usersBaseDn / groupsBaseDn / servicesBaseDn / baseDn`（已有）；保留统计与策略。
- “关于 Lumen”：
  - 文案：`为 LDAP 目录设计的控制台 —— 让目录管理清晰而优雅。`
  - `服务地址` 改用 `window.location.origin`（不要用 `server.host`，它是 LDAP 主机）；
  - `数据来源`：`{server.name || 'LDAP'} {server.version} · {baseDn}`；
  - 底部：`Lumen · 为 LDAP 目录设计的控制台`。
- 连接信息卡上的“切换连接”行为复用 logout→`/login`。

## 10.4 其他页面与文案
- **概览**：
  - `orgName` fallback 不再写死 `Test Org`：`server?.organization || server?.connectionName || '当前目录'`；“这里是 {orgName} 目录的实时概览。”
  - baseDn fallback 不用 `dc=test,dc=org`（用 `server?.baseDn || '—'`）；产品/版本行按 `product + (version ? ' '+version : '')` 拼接，不显示多余空格；`dc=test` 写死处全部替换为 `server`。
- **服务账号**：`servicesBaseDn` 改用 `server?.servicesBaseDn ?? 'ou=services,<Base DN>'`；顶部说明中的容器 DN 与 `organizationalRole + simpleSecurityObject` 文案动态化；bind 示例的 Base DN 不再写死。
- **用户/用户组/组织架构**：检查并移除写死的 `dc=test,dc=org`、`ou=services,dc=test,dc=org` fallback；全部以 API 返回的 DN/`server` 字段为准。
- **操作审计**：
  - `AuditEvent.connection?: string`；在每条记录中展示当前连接标识（如时间下方小字或对象/操作人区的灰色小字，截断 + title 完整；移动端卡片同样展示；空字符串不显示）。建议样式：tiny mono 10px、`text-muted/80`，可带小圆点或连接图标，避免抢主信息。
  - 搜索提示可保持；导出 CSV 仍调用 `/api/audit/export`（后端已加连接列）。
  - 类型 `AuditEvent` 增加 `connection?: string`。
- **全局文案**：
  - `index.html` title/description、`useDocumentTitle` fallback：`Lumen · LDAP 目录管理台`（不再写死 OpenLDAP）。
  - 页面中 `OpenLDAP` 字样仅允许出现在来自服务端的产品名变量中，不写死在文案里；需要通用表述时用 `LDAP`。
  - 登录页/设置页的 `Lumen v1.1.1 · LDAP 目录管理台`。
- **数据/类型**：
  - `ServerInfo`：新增 `connectionName`, `usersBaseDn`, `groupsBaseDn`, `servicesBaseDn`, `protocol`, `tlsCaConfigured`, `default`；`ldapsUrl: string | null`；`name` 与 `product`；`version` 可为空。
  - `SessionData` 未登录时含 `defaults`（见 API.md）。
  - `LoginData` 不变（user/csrfToken/server）。
  - `auth.login(input: LoginRequest)`：`{ dn, password, connection?: ConnectionInput }`；`LoginRequest`/`ConnectionInput` 类型补齐；其他调用方不变。
- **验证要求**：
  - `npm run build` 通过、无 TS 错误；桌面 1440×900 登录页能完整展示默认字段与登录按钮，高级选项可展开/收起，无横向溢出；390×844 表单可滚动可提交。
  - 默认连接登录成功；修改 URL 为默认值等价地址成功（如显式 `ldap://ldap.example.com:389` + Base DN）；显式容器参数登录成功；Base DN 清空自动探测成功；错误密码/错误 URL/错误 Base DN/缺失容器（关闭 autoProvision）/非法 URL 均显示明确错误；保存连接后刷新页面可选回填（密码为空）；切换连接/退出登录后回登录页，profiles 保留；删除保存连接不发起网络请求。
  - 设置页显示实际连接信息；服务账号页容器 DN 来自当前连接；审计事件显示连接；切换连接后概览数据重新从新目标加载。
  - 在第二套 LDAP（QA/Lead 提供）上验证：连接、自动探测、自动创建容器、增删改、切换回默认目录互不串数据。
  - 保持既有全部功能与暗色/移动端/命令面板可用。

---

## 11. 清空连接信息与 Docker 镜像（2026-12-17）

- **默认空白登录**：源码、环境模板、生产 `/etc/ldap-console.env` 均不内置 LDAP URL / Base DN / 管理员 DN / 组织 / 产品；`GET /api/auth/session` 未登录时 `defaults` 与 `ServerInfo` 为空，登录页字段全空、状态胶囊显示「登录时校验连接」、星图中心显示「自动探测 Base DN」；错误提示示例域名改为通用 `ldap.example.com`。手动连接成功后侧栏/概览/设置按实际连接显示，设置页标注「登录时手动连接」。
- **`01-login-light.png`** 替换为清空后的空白登录页；`02–16` 仍为手动连接演示目录后的功能界面，`17–20` 为验收期间临时第二目录场景（已清理），仅作多连接/已保存连接能力展示。
- **旧保存连接清理**：`localStorage` 键迁移为 `lumen-connections-v2`；`readSavedConnections()` 在读取前删除旧键 `lumen-connections`，避免历史连接残留；新键仍最多 8 条且不含密码。
- **可选默认预填**：如运维显式在 `/etc/ldap-console.env` 设置 `LDAP_*`（部署脚本/镜像不设置），则恢复旧版预填行为；`GET /api/health` 未配置默认连接时返回 HTTP 200 + `ldap.ok=false`，登录页不显示离线错误，仅「登录时校验连接」。
- **容器 / 镜像**：`Dockerfile` 多阶段（`$BUILDPLATFORM` 原生构建 + 目标架构 `node:24-bookworm-slim` 运行）；仅复制 `server/dist`、生产 `node_modules`、`web/dist` 与 `/app/data` 卷，不含 `scripts/`/`docs/`/演示默认值/连接信息；暴露 18080，非 root `node` 用户，内置 healthcheck。Compose 示例 `docker-compose.yml` 不含凭据；多架构标签 `1.1.0-amd64`、`1.1.0-arm64`、`1.1.0`、`latest`（v1.1.1 新增同名 `1.1.1-*` 标签，`latest` 指向 1.1.1）与 `scripts/build-image.sh`。
- **验证**：空白登录/手动登录/旧键清除无头浏览器通过；amd64 镜像拉取运行 + 内容扫描无连接信息；arm64 镜像 QEMU 运行通过；生产已清空默认配置与审计。


---

## 12. v1.1.1 空用户组（2026-12-17）

- 用户组创建/编辑/成员移除不再要求至少 1 名成员；删除唯一成员用户不再阻止；空组保留。
- LDAP 层沿用 `groupOfNames`：空组以组自身 DN 作为隐藏 `member` 占位满足 schema；`mapGroup` 过滤自引用占位，API/UI 的 `members`/`memberCount`/用户组关系只显示真实成员。外部 LDAP 工具直接查看空组时会看到该占位。
- 弹窗/抽屉/删除用户/空态/成员选择器文案与校验同步更新（初始成员标注可选；移除最后一名成员允许；空组提示可继续添加成员）。
- 版本与镜像升级 `1.1.1`；`1.1.0` 标签保留。

---

## 13. v1.2 密码策略、自助入口与委托管理员（2026-12-17）

- **登录页**：保持暖纸色编辑感与右侧「目录星图」；表单下方新增一行低干扰链接「普通用户 / 首次登录 / 密码已过期？前往用户自助改密 →」，与管理员登录明确分流；管理入口错误提示（`PASSWORD_CHANGE_REQUIRED` / `ADMIN_WRITE_REQUIRED` / `ADMIN_REQUIRED`）引导到 `/account`。
- **用户自助页 `/account`**：沿用品牌排版（Logo + 暖纸背景 + 单列卡片），不使用深色侧栏，降低普通用户压迫感。状态依次为：未登录（用户名+密码）→ 首次/过期/重置强制改密（橙色警示 + 当前/新/确认三字段）→ 成功页（绿色勾 + 新有效期 + 下一步：进入管理台/退出登录）。普通用户页面仅展示本人姓名、角色与 DN；不出现管理导航。改密成功后若为委托管理员，提供「进入管理台」。
- **用户列表**：状态列由单列状态扩展为状态 + `LDAP 管理员`（iris 徽标）+ `需改密`（amber 徽标），移动端在姓名行内展示；搜索/筛选不变。
- **用户抽屉**：在所属组与备注之间增加两个区块：
  - 「LDAP 管理员权限」：标题 + 已授权/普通用户 Pill，说明+组名；操作按钮为授予（secondary）/移除（danger-soft）；当前登录账号自身禁用移除并提示；错误就地 InlineAlert。
  - 「密码策略」：当前状态 Pill（正常/需首次改密/密码已过期）、最近改密、有效期至；需改密时补充行为说明。
- **管理员菜单**：新增「修改密码 / 账号自助」跳转 `/account`；重置密码弹窗说明首次登录改密与旧会话失效。
- **路由守卫**：`/login` 与受保护路由对 `mustChangePassword/passwordExpired/!canAdmin` 统一重定向 `/account`；避免普通用户误入管理框架。管理台仍仅对写权限通过者开放；委托管理员看到与管理员的同一套导航。
- **无新增视觉 token**：复用现有 primary/iris、amber、emerald、surface2、圆角与阴影；字号/间距与既有抽屉区块一致。

---

## 14. v1.2.1 修改密码页改为无需登录（2026-12-17）

- **交互简化**：`/account` 从“先登录/受限会话，再强制改密”改为**单页直改**：用户名（uid 或完整 DN）+ 当前密码 + 新密码 + 「修改密码」。移除登录步骤与“确认新密码”字段，减少首次登录/默认密码用户的操作层级；不创建会话、不跳转管理台。
- **信息层级**：页头保留 Logo 与「管理员登录」；卡片标题「修改密码」，副文案明确“无需登录”；首个输入框自动聚焦；新密码提示“至少 8 位，不能与当前密码相同”；底部说明默认有效期 180 天、普通用户去 Jenkins、LDAP 管理员去 `/login`。
- **成功页**：绿色勾 + 「密码已修改」+ 新有效期；说明原密码/默认密码失效与后续去向；「继续修改其他账号」重置表单、「管理员登录」ghost 按钮跳转 `/login`（不再把管理员登录作为普通用户主 CTA）。
- **错误与旧会话**：错误就地 InlineAlert（当前密码错误、新密码过短/相同、限流等）；若浏览器原持有同一账号旧会话，改密成功后自动调用 logout 清理，避免持有过期密码会话；修改其他账号不影响当前会话。
- **登录页**：入口链接改为「前往修改密码（无需登录）→」；管理入口错误提示统一指向 `/account`。
- **委托管理员**：不再经 `/account` 登录；使用 `/login` 管理员入口（短名可解析部门 OU 的 uid），管理台/抽屉/列表视觉不变。

---

## 15. v1.2.3 宽屏 / 放大窗口布局修复 + 用户表列宽平衡（2026-12-17）

- **问题**：主容器固定 `max-w-[1320px]`。在 2893×1448 宽屏下内容仅占约 46%，两侧各约 740px 空白；顶栏、标题与表格挤在中间，呈现“窄列漂浮”。
- **方案**：抽离 `.app-container`：`width:100%; max-width: clamp(1320px, 92vw, 2800px); margin-inline:auto`；顶栏与页面内容共用；`2xl:px-12` 增加超宽屏留白。≤1440 保持原 1320 网格与所有断点；1920/2560/2893 铺满；3522 封顶 2800 居中。
- **用户表列宽（v1.2.3 追加）**：表格改 `table-fixed`，列宽 `成员 30% / 部门 13% / 职位 14% / 用户组 23% / 状态 14% / 操作 6%`；超宽屏下首列不再独占全部剩余宽度、部门/职位/组/状态均匀分布；1280px 下状态列 132px 可容纳「正常 + LDAP 管理员」纵向双徽标（10% 时仅 95px，单元格溢出 4px）。1440/1280 的列宽较旧固定列略有变化，但行内容与截断规则不变。
- **保持不变的视觉**：字号、卡片圆角/阴影、移动/卡片断点（xl=1280 切换表格→卡片）、侧栏 252px、顶栏高度 64px。
- **验证**：见 QA §18；截图 `31`（修复前）与 `32–35`（修复后宽屏用户页/概览/设置/用户组，v1.2.3 实拍）；1440×900 保持原节奏，3522/2893/1280 无横向或单元格溢出。

---

## 16. v1.2.4 概览页布局优化（2026-12-18）

- **问题**：概览中间行由「部门分布 7 + 目录构成 5」两卡组成，用户组规模嵌在目录构成卡底部，导致构成卡偏高、部门分布卡被动同高；底部「最近操作」内容少时下方空白明显。
- **方案**：中间行拆为三卡「部门分布 / 目录构成 / 用户组规模」：`xl` 4 / 5 / 3 栏；`lg` 部门 7 + 构成 5、用户组规模整行 12 栏且 Top 3 横排三列；`lg` 以下单列堆叠。用户组规模卡显示 Top 3（组名、人数、相对条），底部「共 N 个用户组 / 查看全部 →」，空态引导创建。底部行 `xl` 改为 7 / 5 栏（`lg` 保持 6 / 6）；近 7 天活动条固定在最近操作卡底部。骨架屏同步为新栅格。
- **验证**：见 README「v1.2.4」验收记录；截图 `36`（优化前）/ `37`（优化后）；390–1920 无横向溢出。
