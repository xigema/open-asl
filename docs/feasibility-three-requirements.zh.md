# Open ASL 三项需求可行性评估

日期：2026-11-26　对象：`D:\AI_workspace\21_openASL\open-asl`（commit `1d38355` + 本地中文改造，线上站 <SERVER_DOMAIN>）
范围：只做评估与方案设计，**本次未改动任何代码**。

## 0. 结论速览

| # | 需求 | 结论 | 推荐档 | 规模 | 最大风险 / 硬约束 |
|---|---|---|---|---|---|
| ① | 按「用户 × 模组」授权；无权限时胜利条件 / 特殊规则 / 平衡改显示「请以实体产品为准」 | **有条件可行**：显示层可以做到，但它只是「合规姿态」，不是数据隔离 | A 档（授权字段 + 展示占位 + 服务端拒绝开局 + AAR 裁剪） | 约 4–5 人日、800–1200 行 | 剧本数据已整体打进浏览器 bundle，技术用户可直接从 JS 里取；AAR 公开可读是最大漏点；公开 GitHub 仓库本身即再分发 |
| ② | UI 顶部内容缩放，方便手机查看 | **可行，而且手机端现状确有 bug**（不只是「不好看」） | A（≤560px 紧凑）+ B（`--hud-k` 等比）+ 可选 D（用户缩放设置） | A 约 0.5 人日；A+B 约 1 人日；+D 约 1.5 人日 | HUD 没有自动化布局测试，必须真机/截图验证；字号缩小与 44px 触控热区天然矛盾 |
| ③ | 玩家自设 4/8/16 人小型锦标赛（淘汰赛 / 瑞士轮） | **有条件可行**：纯「编排层」，不用改规则引擎与服务器裁决 | A 档 MVP（4/8 人单败、主办方手工配对/开桌、结果自动回填） | 约 600–750 行、2–3 人日 | 目前只有 Live 节奏（每步 10 分钟），只能办「当晚赛」；一人同时只能一局，轮次必须串行；部署版定时函数全部不可用，不能自动开轮/自动判负；16 人档期难凑 |

建议落地顺序：**②（当天见效）→ ③A（社区运营）→ ①A（先决策法律与范围，再动手）**。理由见第 4 节。

---

## 1. 需求①：用户 × 模组权限 + 无权限占位文案

### 1.1 现状：模型齐备，但授权体系完全空白

| 能力 | 现状 | 证据 |
|---|---|---|
| 用户权限 | 只有两个 custom claim：`member`（邀请制准入）、`admin`（公告/Full ASL 开发门）。没有用户组、角色、产品授权字段 | `functions/src/profile.ts:35-38`、`functions/src/lib/auth.ts:12-16`、`functions/src/announcements.ts:14`、`packages/platform/src/types.ts:29-57` |
| 产品（模组） | 产品目录已就绪：`ProductDef.id` 与 `ScenarioDef.product` 一一对应，能直接作为权限键 | `packages/content/src/products.ts:7-69`、`packages/rules/src/common/statics.ts:610` |
| 剧本内容 | 免费 29 个（sk-dl 15、lma 8、demo 6）；付费 70 个（sk1 6、sk2 8、sk3 8、sk4 8、sk-ep1 2、sk-ep2 8、sk-ep3 8、sk-bt1 12、sk-ops 10） | `packages/content/src/scenarios/*.ts`、`packages/content/src/catalog.ts:117-129` |
| 授权操作入口 | 生产上**没有 UI、没有 callable、没有 API** 能给某用户加「某模组」；只能跑脚本设 Auth claim | `deploy/scripts/seed-admin.mjs:67-71`、`deploy/README.md:410-456` |
| 展示面 | 胜利条件/SSR/平衡在至少 10 处渲染（详见 1.3） | 见下表 |
| 服务端开局入口 | 唯一收口在 `prepareScenario`，可一处加权限校验覆盖全部开局方式 | `functions/src/lib/scenarios.ts:18-29` |
| 数据打包 | `@asl/content` 被前端直接 import，含英文卡片原文与 `zh.ts` 中文翻译（victoryText/ssr/balance/history/aftermath），全部进浏览器 bundle | `apps/web/src/panels/Briefing.tsx:4-5`、`packages/content/src/catalog.ts:117`、`packages/content/src/scenarios/zh.ts:12-28` |
| 战后报告 | `aars/{id}` **免登录可读**，且含 `victoryText` 与逐条胜利条件达成度 | `firestore.rules:31`、`packages/aar/src/build.ts:624,645`、`apps/web/src/aar/AarPage.tsx:146-163`、`apps/web/src/App.tsx:45` |

### 1.2 构想可行性：先分清两个目标

你的设想本身是**成立的**，但必须先确定它要达成哪一层目标，因为两层的成本和效果差一个数量级：

- **目标 1（显示层「合规姿态」）**：无权限用户看不到胜利条件/SSR/平衡的文字，改为「请以实体产品为准」；有权限用户正常显示。**可行**，只动前端 + 授权数据 + 服务端拒绝开局，约 4–5 人日。
- **目标 2（真正的数据隔离，防懂行者拿）**：**当前架构下不可行**。原因：剧本定义（含卡片原文与中文翻译）在构建时被整体打进 `apps/web` 的 JS，任何人打开浏览器就能拿到；中文翻译 `zh.ts` 也一并打包。把 UI 遮住，只是「不显示」，不是「拿不到」。
- 另外**公开仓库问题**：仓库是公开的 AGPL + Commons Clause 项目。付费剧本数据一旦提交进公开 GitHub，就等于向全世界再分发，UI 门禁无法补救。Commons Clause 只禁止「售卖」，并不解决 MMP 的版权。

**所以结论是：把①定位为「尊重版权的提示 + 开门前的门槛」，可行且值得做；不要把它当成防拷贝方案。**

### 1.3 展示面清单（要替换成占位文案的位置）

| 位置 | 渲染内容 | 证据 |
|---|---|---|
| 任务简报 · 胜利条件 | `victoryText`、引擎判读的逐条 VC | `apps/web/src/panels/Briefing.tsx:741-758`（`describeVictory` 在 `:46-133`） |
| 任务简报 · 特殊规则 | `ssr[].text`、增援表/可变编制 | `Briefing.tsx:871-887` |
| 任务简报 · 平衡 | `balance[].text` | `Briefing.tsx:889-915` |
| 对局侧栏 · 胜利面板 | 逐条 VC（每局常驻） | `Briefing.tsx:963-999` |
| 图鉴详情 | 整个 `<Briefing>` + 感知平衡 | `apps/web/src/lobby-v2/ScenarioExplorer.tsx:566,572` |
| 对局顶栏 | 剧本代号/名称 | `apps/web/src/hud/Hud.tsx:200,217-220` |
| 大厅列表/邀请/等待室 | 剧本名、平衡选项、点开即简报 | `GameListings.tsx:180,272`、`ScenarioLink.tsx:12`、`MatchList.tsx:87`、`InviteListener.tsx:67,71,129`、`DeployPanel.tsx:86-93`、`WaitingRoom.tsx:118-120` |
| 战后报告 AAR | `victoryText` + 逐条达成度（**免登录可读**） | `packages/aar/src/build.ts:624,645` → `AarPage.tsx:146-163` |
| 公开观战 | 客户端用 `scenarioById` 重建剧本 | `apps/web/src/match/PublicReplay.tsx:32-59` |

> 建议的占位文案（中英双语，风格与现有 UI 一致）：
> **「请以实体产品为准 · Refer to the physical product」**
> 副行：「该剧本出自 *ASL Starter Kit #1* 等实体产品；当前账号未获该模组权限。」+「申请权限」链接。
> 注意：`zh.ts` 里的中文卡片文本与英文原文一起打包，权限判定必须同样作用到中文 overlay 上，不能只遮英文。

### 1.4 A 档落地方案（推荐）

**1）数据模型**

```ts
// packages/platform/src/types.ts —— UserDoc 追加（服务端 Admin SDK 写，客户端只读自己的文档）
interface UserDoc {
  // ...
  /** 已获授权的产品 id（PRODUCTS.id）。'*' 表示全开；旧账号缺省时按免费集处理。 */
  entitlements?: string[];
  /** 用户组（可选）：组 → 产品集合的映射放配置或 entitlementGroups/{id}，便于批量授权。 */
  groups?: string[];
}
```

- 为什么用用户文档而不是 custom claim：`AuthProvider` 已经实时订阅自己的 `users/{uid}`（`apps/web/src/auth/AuthProvider.tsx:66-78`），改完立刻生效、无需重新登录；服务端 Admin SDK 读起来也方便；不受 claim 1000 字节限制。claim 方案需要强制刷新 token，体验差。
- 免费白名单：`sk-dl`、`lma`、`demo` 以及 `product` 缺省的剧本永远放行。

**2）授权入口（三选一或组合）**

- 运维脚本 `deploy/scripts/grant-entitlements.mjs`（最省事，仿 `seed-admin.mjs` 的结构）：
  `--email a@b.c --product sk1,sk2` / `--all` / `--revoke sk4` / `--group 核心组`。
- 管理员 callable `adminSetEntitlements`（校验 `req.auth.token.admin === true`，仿 `announcements.ts:14`），给将来的管理员页面用。
- 可选：用户「申请权限」→ 写入一个申请表 → 管理员在 `/app/:ruleset/admin/entitlements` 审批（工作量再加约 1 人日）。

**3）判定与服务端强制**

- 前端：`canSeeProduct(profile, scenario.product)`，在 `Briefing`/`ScenarioExplorer`/`HUD`/大厅组件里决定渲染内容还是占位。
- 服务端：在 `prepareScenario`（`functions/src/lib/scenarios.ts:18-29`）内加 `requireEntitlement(auth, scenario)`。这是所有开局方式的唯一收口，能一次覆盖：`createMatch`（含热座/电脑局，`functions/src/matches.ts:68-118`）、`joinOpenMatch`、`sendInvite`/`respondToInvite`（`invites.ts:15-105`）、`createGameListing`/`startScheduledGame`（`lobbyListings.ts:38-179`）。
  - 注意 `prepareScenario` 目前签名是 `(scenarioId, balance)`，不带 auth；需要改成传入 auth，或在每个调用处先判权再调用，改动量都很小。
  - 热座局限：服务器只能拒绝「创建」，拦不住已开局的本机继续记录（`firestore.rules:66-71` 允许 owner 写记录）。对邀请制小站可以接受。

**4）AAR 与历史（最容易漏的一环）**

- `aars/{id}` 公开可读、免登录分享页，且包含 `victoryText` 和逐条达成度。A 档至少要：AAR 页对未授权查看者隐藏「胜利条件」段与 `victoryText`；分享卡片不渲染 VC 原文。
- 更稳的做法：AAR 只对参赛双方与有权限者展示 VC 段；或 AAR 文档生成时按「查看者」裁剪（需要改 AAR 读取模型，工作量明显上升）。

**5）范围建议（需你拍板）**

| 选项 | 遮挡范围 | 工作量 | 评价 |
|---|---|---|---|
| 最小 | 只遮胜利条件 / SSR / 平衡（你点名的三项） | 4–5 人日 | 符合原始构想；但单位编制、地图、历史、照片仍会泄露卡片信息 |
| 推荐 | 再加：历史/余波、照片、单位编制（OB）、平衡选项 | 5–6 人日 | 与「以实体产品为准」的说法一致；编制本来就是卡片数据 |
| 彻底 | 加 AAR 裁剪、观战按查看者权限、公开观战页 | 再加 2–3 人日 | 才谈得上「信息分区」 |

### 1.5 B 档（真隔离，15–20 人日）与法律边界

- 拆包：`content-core`（规则 + 免费剧本）与 `content-paid`（付费卡片文本/参数）；付费卡由 callable 按权限下发，带 `versionHash` 缓存与离线降级；`scenarioById` 改异步；AAR/观战/历史按查看者裁剪；热座先下卡再开局。冲击面几乎覆盖全部前端与部分 functions。
- 前提：**付费数据必须不进入公开 git**（私有子模块 / 服务端私有库），否则 B 档也白做。
- 法律建议：公开部署只面向能证明持有实体产品的邀请用户；保留「请以实体产品为准」与免责声明；如要对外大规模开放，最稳妥仍是上游策略——付费剧本不随站点分发。必要时请法务确认。

### 1.6 需要你拍板的 4 个问题

1. 目标是「显示层合规姿态」（A 档）还是「真数据隔离」（B 档）？
2. 无权限用户：只看得到剧本目录/封面但打不了，还是连棋盘、编制都看不到？
3. 遮挡范围：只遮胜利条件/SSR/平衡，还是连编制、历史、照片一起？
4. 授权方式：运维脚本、管理员页面，还是「用户申请 + 人工审批」？

---

## 2. 需求②：UI 顶部内容缩放

### 2.1 先确认「上面的内容」= 对局内顶部 HUD（置信度高）

- HUD 是绝对定位覆盖在棋盘上的（`apps/web/src/styles.css:279-292`），而棋盘本身可缩放（滚轮 + 双指，见 `apps/web/src/board/BoardView.tsx` 的视图变换与 `fit()`）——「棋盘能缩放、上面一排不能」，正对应你的描述。
- HUD 全部是固定 px（`styles.css:300-380`），唯一做过自适应的是阶段条：`@container (max-width:1400px)`（`styles.css:363-366`）。
- 大厅/页头已做窄屏适配（`apps/web/src/lobby-v2/lobby.css:209,225`：顶栏 74px 收窄、导航 10px、页头改列），不是主要矛盾。

### 2.2 手机端现状：不只是小，而是有 bug

- 375px 竖屏时 `.hud-bar` 只剩约 351px 宽，而内容总宽约 1200px+（标题块、回合条、两个 side-chip 含 tally/PF/OBA、ELR/SAN 表、天气、阶段条），会折成 **4–6 行、约 180–220px 高**；900px 断点下棋盘行只有 `55vh`（≈367px），HUD 吃掉一半。
- **`.hud-tools` 是 `display:flex`，没有 `flex-wrap`**（`styles.css:368`），内容约 590px > 351px，右侧 200+px 溢出后被 `.board-pane{overflow:hidden}`（`styles.css:240`）裁掉——手机上**骰子、图表、设置按钮点不到**。这是功能性 bug。
- 横屏 844×390 时棋盘行仅约 214px，HUD 占比更糟。
- 没有 `safe-area` 与 `100dvh` 处理（`index.html:5` 有 viewport，但没有 `viewport-fit=cover`），罗盘/骰盘可能被刘海或地址栏压住。
- `--hud-h` 由 `ResizeObserver` 把 `.hud.offsetHeight` 写进 `.board-pane`（`apps/web/src/hud/Hud.tsx:206-213`），唯一消费者是 `.your-call` 条（`styles.css:716-719`）——**这决定了不能用 transform/zoom 伪装缩放**：`offsetHeight` 不会随 transform 变，`--hud-h` 会失真、下方面板错位。

### 2.3 方案对比与推荐

| 档 | 做法 | 改动量 | 风险 | 棋盘可视面积 |
|---|---|---|---|---|
| A 窄屏紧凑布局 | 纯 CSS `@media (max-width:560px)` | 约 60–80 行 | 低（不碰桌面） | +60–120px |
| B 等比缩放 `--hud-k` | 媒体查询设 `--hud-k`（.86/.74），关键尺寸改 `calc(Npx * var(--hud-k))` | 约 40 行 | 字号可能 <9px，需 clamp 与 36px 热区兜底；布局尺寸真实变化，`--hud-h` 仍正确 | 同上，横屏也生效 |
| C `transform:scale` / `zoom` | 一行 | **不建议** | `offsetHeight` 与 `getBoundingClientRect` 不一致 → `--hud-h` 失真、`your-call` 错位、触控坐标隐患 | 视觉缩小、布局不变 |
| D 用户可调缩放 | 设置项 75/85/100/115%，localStorage 持久化 | 约 60 行 TS + CSS | 极低；单独做无效（固定 px 不响应），必须配合 B | 用户自定 |
| E 折叠成一行 | 需改 `Hud.tsx` 状态 + 折叠按钮 | 约 80 行 | 可发现性差 | 横屏最佳 |

**推荐 A + B（+ D 作为二期）**：A 保证手机端可用，B 提供真正意义上的「缩放」并覆盖横屏，D 把控制权交给玩家。

### 2.4 补丁级改动清单

**P1：纯 CSS，追加到 `styles.css` 末尾（桌面零影响）**

```css
/* 手机顶部 HUD：压缩次要信息、允许工具行换行、保证触控热区 */
@media (max-width: 560px) {
  .hud { padding: 4px 8px 8px; }
  .hud .scenario-name,
  .hud .weather-chip .ground,
  .hud .side-chip .role,
  .hud .side-chip .player,
  .hud .ratings { display: none; }              /* ELR/SAN 在简报里仍有，见 Briefing.tsx:807-810 */
  .hud .scenario-code { font-size: 15px; }
  .turn-track { padding: 0 8px; gap: 6px; }
  .turn-track .pip { width: 18px; height: 18px; font-size: 10px; }
  .side-chip { font-size: 11px; padding: 3px 6px; }
  .phase-strip { padding: 0 4px; gap: 3px; }
  .phase-strip .ph { padding: 3px 4px; font-size: 10px; }
  .hud .hud-tools { flex-wrap: wrap; min-width: 0; gap: 4px; justify-content: flex-end; }
  .hud .log-btn, .hud .keys-btn { margin: 0; padding: 6px 8px; min-height: 36px; }
  .hud .end-btn { min-height: 36px; }
}
```

**P2：真正的等比缩放（`--hud-k`）**

```css
@media (max-width: 900px) { .board-pane { --hud-k: .86; } }
@media (max-width: 560px) { .board-pane { --hud-k: .74; } }
.hud .scenario-code { font-size: calc(20px * var(--hud-k, 1)); }
.turn-track .pip      { width: calc(22px * var(--hud-k, 1)); height: calc(22px * var(--hud-k, 1)); }
.side-chip            { font-size: calc(13px * var(--hud-k, 1)); }
.phase-strip .ph      { font-size: calc(12px * var(--hud-k, 1)); }
/* …其余只缩字号/间距，不缩按钮热区 */
```

**P3：用户设置（可选，二期）**

- 仿 `apps/web/src/fx/settings.ts` 的 localStorage hook 加 `useHudScale()`（键 `asl.hudScale`，值 0.75/0.85/1/1.15）。
- `apps/web/src/settings/SettingsPanel.tsx` 加「界面缩放」分段按钮，props 串两处（`LobbyShell.tsx:61` 与 `GameScreen.tsx` 的 Settings 渲染）。
- `GameScreen` 在 `.board-pane` 上设置 `--hud-k`；`--hud-h` 不用改（ResizeObserver 会重跑）。

**P4：安全区与棋盘不再钻到 HUD 底下（建议一起做）**

- `index.html` 的 viewport 加 `viewport-fit=cover`；`.hud` 加 `padding-top: calc(8px + env(safe-area-inset-top))`。
- 罗盘/骰盘/操作轮加 `env(safe-area-inset-bottom)`。
- 可选：`.board-host { inset: var(--hud-h) 0 0 0 }`，让 Pixi 的 `fit()` 不再把地图顶部藏在 HUD 下（目前 `styles.css:253` 是 `inset:0`）。

### 2.5 验证方法

- jsdom/vitest 没有布局与媒体查询能力（`apps/web/test/` 也没有 Hud 测试），只能测类名渲染、`useHudScale` 持久化、stub `ResizeObserver` 后 `--hud-h` 的值；像素必须靠截图。
- 仓库已有裸 CDP 截图脚本（`apps/web/e2e/*.mjs`，`smoke.mjs:116` 用 `Emulation.setDeviceMetricsOverride`，写死 1600×1000），复制一份改视口即可出图：375×667、390×844、393×851、844×390。
- 真机重点看：HUD 实际高度、`--hud-h` 与 `.your-call` 条位置、骰子/图表/设置按钮是否可点、刘海与地址栏。

### 2.6 工作量

| 范围 | 工作量 |
|---|---|
| P1（手机紧凑布局） | 约 0.5 人日（含 4 个视口截图验证） |
| P1 + P2（等比缩放） | 约 1 人日 |
| 再加 P3（用户缩放设置） | 约 1.5 人日（含设置持久化与双侧 Settings 接线） |
| 再加 P4（安全区 + 棋盘顶部让位） | 约 0.5 人日 |

> 附带提醒：HUD 组件目前是英文单语（`apps/web/src/hud/Hud.tsx` 未使用 `bi()`，如 "End phase"、"Dice"、"Charts"）。如果后续要汉化，字符串会变长约 40%，届时需要重新核算宽度预算——建议先做缩放，再做汉化。

---

## 3. 需求③：小型锦标赛（4 / 8 / 16 人，淘汰赛或瑞士轮）

### 3.1 定位：可行，且不需要改规则引擎

锦标赛本质是「按轮次批量创建普通 online 对局 + 自己记分」的编排层。服务器裁决/重放（`functions/src/online.ts`）完全不用动；对局结束后 Elo/XP/勋章/AAR/公开战绩会自动产生，可直接复用。

### 3.2 可复用 / 需新增

| 可复用 | 证据 | 用途 |
|---|---|---|
| `baseMatch` / `forViews` / `seedNewOnlineMatch` | `functions/src/matches.ts:20-50`、`lib/viewStore.ts:61-65` | 生成桌子 |
| 邀请开局范式（写双人 `activeMatchId`） | `functions/src/invites.ts:95-101` | 开赛桌 |
| 到点开桌、检查空闲 | `functions/src/lobbyListings.ts:147-179` | 复用其事务写法 |
| 终局结算（result/Elo/统计/AAR） | `functions/src/matches.ts:312-386`、`applyMatchResult` | 自动回填 |
| 超时认输 | `functions/src/online.ts:150-194`（只有对手调用 `claimTimeout` 才生效） | 判负兜底 |
| 集合与规则 | `packages/platform/src/collections.ts:2-40`；`firestore.rules:157` 早已允许 `tournaments/**` 公开读 | 新增集合不用改读规则，写仍走 Admin SDK |
| 大厅导航/路由 | `apps/web/src/lobby-v2/LobbyShell.tsx:16-22`、`App.tsx:55-63` | 加一个「赛事」入口 |

| 必须新增 | 内容 |
|---|---|
| 集合 | `tournaments/{id}` + `entries/{uid}` + `rounds/{n}`（`COL` 里加常量） |
| Callable | `createTournament`、`joinTournament`、`withdrawTournament`、`startTournament`（抽签/开轮）、`startTournamentMatch`（开桌）、`reportTournamentResult`（主办方覆盖结果）、`forfeitTournamentEntry`（判负） |
| 对局字段 | `matches` 追加可选 `tournamentId / tournamentRound / tournamentTable`（旧文档兼容） |
| UI | 赛事列表页、赛事详情页（报名、对阵/积分榜、开桌、我的比赛）、创建对话框、手机适配 |

### 3.3 三个硬约束（决定赛制设计）

1. **只有 Live 节奏**：`Pace` 目前只有 `live`（每步 10 分钟、first-fire 2 分钟）；`daily` 标着 `soon` 未启用（`packages/platform/src/clock.ts:26-34`），前端也把 pace 写死为 `'live'`（`apps/web/src/lobby-v2/DeployPanel.tsx:33-34`）。ASL 一局通常 2–6 小时（`packages/platform/src/lobby.ts:177-180` 估算 120–480 分钟）→ **赛事只能办成一个晚上打完一轮**；4 人 2 轮 = 2 晚，8 人 3 轮，16 人 4 轮。
2. **一人同时只能一局**：`users/{uid}.activeMatchId` + `requireFree`（`functions/src/lib/users.ts:46-51`）→ 轮次必须串行，不能像棋类那样同一晚并行多轮。
3. **部署版定时函数全部不可用**：`deploy/README.md:850-858` 明确 `onSchedule` 被忽略 → **不能自动开轮、不能自动超时判负、不能自动发提醒**。所有推进必须由主办方按钮触发；超时只能靠对手点 `claimTimeout`（`online.ts:188`）或主办方「判负」按钮。若一定要自动，需要用 systemd timer 打一个 onRequest 端点（照 `open-asl-backup.timer` 的做法），但 MVP 不需要。

另外：按 11-26 运营日报，账号总数 22、当日活跃 8；**16 人赛需要 16 个能同时到场的账号，档期是最大现实风险**；建议先做 4 人、再 8 人。

### 3.4 数据模型草案

```ts
// tournaments/{id}
interface TournamentDoc {
  name: string;
  rulesetId: RulesetId;
  format: 'elim' | 'swiss';
  size: 4 | 8 | 16;
  status: 'registration' | 'running' | 'complete' | 'cancelled';
  hostUid: string; hostNickname: string;
  registrationEndsAt: Timestamp; startsAt: Timestamp;
  roundWindowMinutes: number;          // 建议 240–360
  rounds: number;                      // 单败 log2(size)；瑞士见 3.5
  scenarioPool: string[];              // 每轮从中定一个
  scored: false;                       // 恒 false：赛事走 friendly，不动 Elo
  entryCount: number;
  createdAt: Timestamp; updatedAt: Timestamp; completedAt: Timestamp | null;
}

// tournaments/{id}/entries/{uid}
interface TournamentEntryDoc {
  uid: string; nickname: string; seed: number;
  wins: number; losses: number; draws: number; points: number;  // 胜 1 / 平 0.5 / 负 0
  buchholz: number; opponents: string[];                        // 禁重赛 + tiebreak
  withdrawn: boolean; byed: boolean; joinedAt: Timestamp;
}

// tournaments/{id}/rounds/{n}
interface RoundDoc {
  n: number; status: 'pending' | 'running' | 'complete';
  scenarioId: string; balance: string[];
  opensAt: Timestamp; closesAt: Timestamp;
  tables: { table: number; a: string | null; b: string | null;   // null = bye
            matchId: string | null; result: 'a' | 'b' | 'draw' | null;
            winnerUid: string | null; reportedBy: 'auto' | 'host' }[];
}

// matches/{id} 追加（可选，旧文档兼容）
tournamentId?: string; tournamentRound?: number; tournamentTable?: number;
```

- 写入全部走 `runTransaction`（报名、抽签、开桌、回填），与现有 `lobbyListings` 的事务写法一致。
- 赛事文档公开可读（`firestore.rules:157` 已允许），**不要**在赛事文档里放 email 等隐私字段。

### 3.5 算法要点

**单败（elim）**

- 轮数 `log2(size)`：4→2、8→3、16→4。
- 种子按 Elo 降序；16 人标准种子序 `[1,16,8,9,5,12,4,13,3,14,6,11,7,10,2,15]`。
- 非满位（如 6 人）时 `byes = size − n`，轮空发给最高种子；下一轮胜者按 bracket 位自动晋级。
- 季军赛可选（半决赛负者追加一桌）。

**瑞士轮（swiss）**

- 轮数建议 4 人 3 轮、8 人 4 轮、16 人 5 轮（`ceil(log2 n) + 1`）。
- 每轮配对：按 `(points ↓, buchholz ↓, seed ↑)` 排序 → 同分组内优先未交过手的对手 → 配不上向下浮动 → 仍不行回溯换配；奇数人时给最低分且未轮空者 bye（+1 分，不计对手）。
- 攻守/先后手平衡：ASL 没有「颜色」，用 `scenario.firstSide` 轮换或平衡选项来平衡。
- 平局 0.5/0.5；弃权、超时 1/0。
- tiebreak：Buchholz（对手积分和）→ Buchholz cut-1 → 直接交手 → 种子。

> 配对算法必须写成**纯函数 + 单元测试**（放 `packages/platform` 或 `packages/rules` 之外的新包），这是 C 档最容易出 bug 的地方。

### 3.6 赛事流程

1. 主办方建赛：选赛制（单败/瑞士）、人数（4/8/16）、公开或仅邀请、报名截止、每轮时间窗、剧本池、是否计入 Elo（建议否）。
2. 玩家报名（公开可报名；也可由主办方代报）。
3. 报名截止 → 主办方点「开始」：写种子、生成第一轮对阵（含 bye）。
4. 每轮：主办方点某桌「开桌」→ 生成 online match（带 `tournamentId/round/table`），给双方写 `activeMatchId`；若一方正忙则报错并提示。
5. 对局结束：以 `matches.result` 为准自动回填（Firestore 触发器，仿 `functions/src/aar.ts:22` 的写法；或直接在 `applyMatchResult` 事务里更新赛事）；主办方可手工覆盖（平局/弃权/判负），并记审计字段。
6. 主办方点「下一轮」→ 自动按赛制生成下一轮；决赛后完赛，产出冠军 + 赛事 AAR 合集。
7. 冠军展示：个人主页/大厅「赛事」页。

### 3.7 分档与工作量

| 档 | 内容 | 代码量 | 工作量 |
|---|---|---|---|
| **A MVP（推荐先做）** | 主办方手工配对 + 4/8 人单败 + 报名 + 开桌 + 结果自动回填 + 赛事页（对阵表，非图形） | 600–750 行 | 2–3 人日 |
| B | 自动 bracket/晋级/bye/平局/退赛/季军赛 + 图形对阵图 + 自动回填触发器 | +400–550 行 | 3–4 人日 |
| C | 瑞士自动配对 + 积分榜 + tiebreak + 站内/邮件提醒（需扩 `packages/platform` 与 outbox kind） | +500–700 行 | 4–6 人日 |

### 3.8 风险清单

- 赛事主办方权力过大（可改结果）→ 加审计字段、限定只有 host/admin 可操作、对局结果优先以 `matches.result` 为准。
- 双方不在线时开桌失败 → 按 `lobbyListings.ts:163` 的范式报错，提示「对手正忙 / 不在线」。
- 「判负」的公平性争议 → 规则写进赛事说明；超时只有等待方点 `claimTimeout` 才生效，不能自动。
- 弃赛/轮空规则要先定义清楚（退赛者已打的对局怎么算、对手分怎么处理）。
- 触发器重入/幂等（自动回填）→ 校验 `round.status`，同一桌只回填一次。
- 16 人报名不足/档期冲突 → 先 4 人、再 8 人。
- callable 冷启动（只有 `submitAction` 配了 minInstances）→ 开桌偶发慢，可接受。
- 手机端对阵图布局。

### 3.9 与需求①的联动

- 「剧本池限定在参赛者拥有授权的模组内」**要等①落地**才有数据。MVP 建议「每轮统一一个剧本」——最公平、最好做 UI；①落地后再加「剧本池 ∩ 参赛者授权」校验。
- 「报名即锁定空闲时间」可复用 `bookingSlots`（`lobbyListings.ts:23-29,93-106`，成员可读全部时段，`firestore.rules:50-53`），报名时按轮次窗口预占，退赛时释放。

---

## 4. 三件事的关系与建议顺序

| 顺序 | 事项 | 理由 |
|---|---|---|
| 1 | **② 顶部 HUD 缩放（A+B）** | 纯前端、桌面零影响、当天可验证；手机可读性是所有玩家的共性痛点，且现在有「工具按钮点不到」的功能 bug |
| 2 | **③ A 档 MVP（4 人单败）** | 社区运营价值最高；先小规模验证「当晚赛」流程与档期，再上 8/16 人与瑞士轮 |
| 3 | **① A 档（先决策再动手）** | 涉及数据架构与法律边界，需要你先拍板范围；建议先做「授权字段 + 服务端拒绝开局 + 展示占位 + AAR 裁剪」，并把付费数据移出公开仓库 |

**不建议做的事**：用 `transform:scale`/`zoom` 伪装 HUD 缩放（会破坏 `--hud-h` 定位）；把 UI 遮挡当成防拷贝；把付费剧本数据提交进公开 GitHub。

---

## 5. 需要你拍板的决策

1. **②**：「上面的内容」确认是对局内顶部 HUD 吗？要不要我直接做 A+B 档（CSS + `--hud-k`，桌面零影响），还是连用户缩放设置 D 一起做？
2. **①**：目标是「显示层合规姿态」还是「真数据隔离」？无权限用户能否开局？遮挡范围只三项还是加编制/历史/照片？授权用脚本、管理员页还是申请审批？
3. **③**：先做 4 人单败 MVP 吗？接受「主办方手工开桌、当晚赛」吗？赛事是否计入 Elo（建议不计）？
