# Open ASL 三项需求 · A 档实施说明

日期：2026-11-26　对象：`D:\AI_workspace\21_openASL\open-asl`（commit `1d38355` + 本地中文改造）
范围：**已实现**②手机顶部 HUD 缩放（A+B 档）、①剧本卡三项按账号类别门禁（显示层）、③4 人单败锦标赛（含轮时长手动调节）。
**未做**：未部署、未 git commit；①未做服务端拦截（按拍板：无权限用户仍可开局）；③未做自动结算/瑞士轮/8、16 人前端入口。

---

## 0. 一句话总结

| 需求 | 交付 | 规模 |
|---|---|---|
| ② 手机顶部 HUD 缩放 | 纯 CSS：≤900px/≤560px 紧凑 + `--hud-k` 等比缩放 + 安全区；桌面零变化 | `styles.css` +104 行、`index.html` 1 行 |
| ① 剧本卡三项门禁 | 新增 `accountClass`（test/player）+ `entitlements`；Briefing 三块 + 对局侧栏 + 部署面板平衡文案 + AAR 胜利条件卡按权限占位；账号分类脚本 | 新增 3 文件、改 5 文件 |
| ③ 4 人单败锦标赛 | 8 个 callable + `tournaments/entries/rounds` 三集合 + 赛事页（创建/报名/开桌/记录结果/轮时长调节）；8/16 人后端已支持、前端暂关 | 后端 354 行 + 纯逻辑 80 行、前端 ~500 行 |

---

## 1. 需求②：手机顶部 HUD 缩放（A+B 档）

### 改了什么

| 文件 | 内容 |
|---|---|
| `apps/web/src/styles.css` | 文件末尾追加「phone top bar」块（+104/−0，未删改任何既有规则） |
| `apps/web/index.html` | viewport 增加 `viewport-fit=cover` |

- `@media (max-width: 900px)`：`.game, .board-pane { --hud-k: .86 }`，用 `calc(Npx * var(--hud-k,1))` 等比缩放剧本代号、回合轨、side chip、ELR/SAN、阶段条的字号与间距；`.hud-tools` 加 `flex-wrap`（这正是手机端骰子/图表/设置按钮被 `.board-pane{overflow:hidden}` 裁掉的原因）。
- `@media (max-width: 560px)`：`--hud-k: .74`；隐藏次要信息（剧本长名、side 的 role/玩家名、ELR/SAN 表；天气只隐藏地面标签，EC/Gusts 保留）；阶段条/回合轨允许换行；按钮保持 32–36px 触控高度；HUD 改单列，END PHASE 按钮移到条下方右对齐。
- 安全区：`.hud` 顶部 `calc(… + env(safe-area-inset-top))`，横屏刘海不再压住顶栏。
- **没有用** `transform: scale` / `zoom`：`Hud.tsx` 用 ResizeObserver 把 `offsetHeight` 写进 `--hud-h` 给「your call」条定位，视觉缩放会让这个读数失真。

### 实测（真 Chrome，非推演）

| 视口 | 改造前 | 改造后 |
|---|---|---|
| 375×667 | HUD 293px，工具行右侧按钮被裁 | HUD **248px**，工具行两行全部可点，无横向溢出 |
| 390×844 | 同上 | HUD 248px（棋盘行 464px） |
| 844×390 横屏 | 工具行 3 个按钮被裁 | HUD 178px，工具行一行 666px 全在 pane 内 |
| 1024/1440 桌面 | — | 逐项数值与改造前**完全一致** |

行为细节：桌面（>900px）`--hud-k` 未设置，所有新规则都在 `max-width` 查询内，不进桌面分支。

### 已知遗留

- **横屏手机仍挤**：844×390 时 `.game` 的棋盘行只有 `55vh=214px`，HUD 占 178px（83%）。要彻底解决需改 `.game` 行高或做可折叠 HUD（要动 TSX），本次未做。
- ≤560 的「单列 + END PHASE 下移」是结构改动；实测收益 HUD 287→248px。若不接受可删除那两条规则回退。
- 旧仓库里没有 HUD 的布局测试（jsdom 不算布局），本次靠 headless Chrome 截图/量尺寸验证。

---

## 2. 需求①：剧本卡三项按账号类别门禁（显示层）

### 策略（按你的拍板）

- 分类规则（你 2026-11-26 拍板）：**账号名里包含 `test` 的是测试账号**（如 `xian-test1`、`test2`）——这类账号对**付费模组**不显示胜利条件 / 特殊规则 / 平衡，只显示占位；**其他账号是玩家账号，暂时按全部可见处理**（付费门禁等后续再开）。
- **只遮三项**：胜利条件、特殊规则（SSR）、平衡；**不拦开局**，服务器零改动。
- 分类存储：`users/{uid}.accountClass = 'test' | 'player'`；**没设置时前端直接按账号名推导**（邮箱 local part 或 displayName 含 `test` → test，否则 player），所以即使不跑脚本，规则也已生效。
- `entitlements` 字段保留给以后「按模组放开」用，当前不参与判定。

### 数据与代码

| 位置 | 内容 |
|---|---|
| `packages/platform/src/types.ts` | `UserDoc.accountClass?: 'test'\|'player'`、`UserDoc.entitlements?: string[]` |
| `apps/web/src/auth/entitlements.ts`（新） | `FREE_PRODUCTS`（sk-dl/lma/demo；sk-bp1/sk-bp2 按付费产品处理）、`mayReadCard(product, profile)`、`useMayReadCard`；`accountClassOf` 在字段缺失时按账号名推导；loading/未登录/读取失败一律按不可见（防付费内容闪现） |
| `apps/web/src/panels/Briefing.tsx` | 胜利条件、特殊规则、平衡三块：无权限时保留标题、内容替换为占位；对局侧栏 `VictoryPanel` 同样处理；OB/历史/地图/AAR 未动 |
| `apps/web/src/lobby-v2/DeployPanel.tsx` | 开局面板的平衡选项说明文案也换占位（开关仍可用，不影响开局） |
| `apps/web/src/aar/AarPage.tsx` | 「How it was won」卡：无权限时隐藏 `victoryText` 与逐条胜利条件，改占位（判定结果、伤亡、控制图、战绩仍显示） |
| `deploy/scripts/set-account-class.mjs`（新） | `--auto` 按账号名批量分类（名字含 test → test，其余 → player）；`--test/--player` 手工覆盖；`--list` 查看；中文注释，仿 `seed-admin.mjs` |
| `apps/web/test/entitlements.test.ts`（新） | 10 个用例覆盖免费产品、账号名推导、test/player、profile 缺失、hook |

占位文案（中英双语）：**「请以实体产品为准 · Refer to the physical product」** + 小字「该剧本出自实体产品；当前账号未获该模组权限。」

自动生效的复用面：剧本图鉴详情、等候室、大厅剧本链接弹窗、对局内简报弹窗、对局侧栏胜利面板、公开观战页里的对局界面（匿名访问同样安全降级）；另外，对局过程中会显示卡片 SSR 原文的提示也一并门禁：`GameScreen` 的 once-per-game dr、1PTC、fortified buildings，以及 `EntryGroupsPicker`、`EntryTurnsPicker`、`GameLengthPicker`、`ScatterPlanner` 的规则提示——无权限时显示占位，但选择/操作本身仍可用。

### 账号分类脚本

```bash
node deploy/scripts/set-account-class.mjs --list        # 看现有账号（含按名字推导的有效类别）
node deploy/scripts/set-account-class.mjs --auto        # 推荐：名字含 test → test，其余 → player
# 需要人工纠正时再显式覆盖：
node deploy/scripts/set-account-class.mjs --test <EMAIL> --player <EMAIL>
```

脚本按邮箱查 Auth uid，更新 Firestore `users/{uid}.accountClass`；用户还没登录过（无档案）会跳过并提示。前端在字段缺失时也会按账号名推导，脚本只是把分类「固化」下来、便于审计与以后改规则。

### 明确不做 / 现实边界

- **UI 门禁不是数据隔离**：付费剧本数据（含中文卡片文本）仍在浏览器 bundle 里，DevTools 可直接取；服务器不拦开局。
- AAR 文档（`aars/{id}`）本身仍含 `victoryText`，页面显示已门禁，但文档是公开可读的——若要进一步收紧需改 AAR 生成/读取模型。
- 单位编制（OB）、历史/余波、照片、地图仍正常显示（按你的「只遮三项」）。

---

## 3. 需求③：4 人单败锦标赛（含轮时长手动调节）

### 后端（`functions/src/tournaments.ts` + `functions/src/lib/bracket.ts`）

| callable | 谁 | 做什么 |
|---|---|---|
| `createTournament` | 任意成员 | 名称/剧本/人数/每轮分钟（60–480，默认 240）；剧本需可玩且属于当前规则集 |
| `joinTournament` / `leaveTournament` | 成员本人 | 报名/退赛，仅报名期，上限 size |
| `startTournament` | 主办方 | 按 Elo 定种子、建第一轮；≥2 人即可（不足按轮空），可跳过整轮轮空 |
| `openTournamentMatch` | 主办方 | 把某桌开成标准 **Live online 对局**（friendly/public、随机抽边、带 `tournamentId/round/table`），双方写 `activeMatchId` |
| `resolveTournamentTable` | 主办方 | 记录本桌胜者（可从对局结果预填）；自动更新战绩、晋级、建下一轮或完赛；对仍进行中的对局会按弃赛处理（不计分、释放双方） |
| `setTournamentRoundMinutes` | 主办方 | **手动调节轮时长**：立即重算当前轮 `closesAt = opensAt + 分钟`，后续轮按新值 |
| `cancelTournament` | 主办方 | 取消赛事（已开对局不取消） |

数据：`tournaments/{id}` + `entries/{uid}` + `rounds/{n}`；对局文档追加 `tournamentId/tournamentRound/tournamentTable`。纯对阵逻辑在 `functions/src/lib/bracket.ts`（种子序、轮空、下一轮配对），10 个单测在 `functions/test/bracket.test.ts`。

### 前端（`TournamentsPage.tsx` + `TournamentBracket.tsx`）

- 入口：大厅 **Games → Tournaments 赛事** 卡片（导航栏加第 5 项在 360px 手机会溢出，故未加）；也可直接访问 `/app/<ruleset>/tournaments`。
- 列表实时读 Firestore；创建弹窗（剧本下拉、4 人、每轮时长）；详情展示参赛者/种子/战绩/对阵表（BYE、对局链接、胜者标记）/当前轮倒计时。
- 主办方：开始赛事、逐桌开桌、记录结果（读 `matches/{id}` 预填胜者，也可手选）、调整本轮时长、取消（二次确认）。
- 其他玩家：报名/退赛；手机端单列布局。

### 关于「计时轮可否手动调节」

- **轮时长：可以，已实现。** 创建时选 60/120/180/240/360/480 分钟；赛事进行中主办方可随时改，当前轮截止时间立即重算，后续轮沿用。
- **每步时钟（Live 的 10 分钟/2 分钟）目前不可调**：它写死在 `packages/platform/src/clock.ts` 的 `PACES` 常量里，对局只存 `pace` 名字（`live`/`daily`），没有按对局自定义上限的字段。若要做「每场自定义每步时限」，需要：`MatchDoc` 增加自定义 limits 字段 → `deadlineFor` 改用对局上的 limits → 开桌/UI 暴露设置 → 服务端校验；大约 0.5–1 人日。赛事 MVP 不需要它：每轮窗口已可调，具体对局沿用 Live。

### 已知限制（MVP 有意的取舍）

- 结果由主办方手工记录（不接触发器、不改 `online.ts`），所以没有自动结算；主办方需在对局结束后点一次「记录结果」。
- 部署版 `onSchedule` 全部不可用，所以没有自动超时判负/自动开轮；超时由主办方调轮时长或直接判定。
- 只有 Live 节奏（Correspondence 仍未开放），赛事只能「当晚赛」；一人同时只能一局，轮次必须串行。
- 开赛后不支持退赛；平局需主办方指定胜者；8/16 人后端已支持、前端暂禁（放开一个 `disabled` 即可）。
- 跨轮 `activeMatchId`：开桌要求双方空闲；对进行中的对局判弃赛会释放双方，不会卡住下一轮。

---

## 4. 部署与上线步骤（按你的裸机部署）

```bash
cd /opt/open-asl
sudo systemctl stop open-asl                 # 触发数据导出
# 同步本次改动（git pull 或 rsync/scp 本地未提交文件）
sudo -u openasl pnpm install --frozen-lockfile
sudo -u openasl pnpm --filter @asl/functions build   # 新增的 8 个 callable 必须在启动前构建
sudo -u openasl pnpm --filter @asl/web build
sudo -u openasl cp -r apps/web/icons apps/web/dist/icons
sudo systemctl start open-asl                # 启动时加载新的 firestore.rules
```

启动后：

```bash
# 1) 确认服务与函数
curl -s https://<你的域名>/__fn/ping 等（见 deploy/README §8）
# 2) 账号分类（名字含 test → 测试账号，隐藏付费卡三项；其余 → 玩家账号，暂时全可见）
sudo -u openasl node deploy/scripts/set-account-class.mjs --list
sudo -u openasl node deploy/scripts/set-account-class.mjs --auto
# 前端在字段缺失时也会按名字自动推导，--auto 只是把分类固化下来便于审计
```

`firestore.rules` 本次只加了 `tournaments/{id}` 的成员只读（子集合沿用原有的公开读），重启模拟器即生效；若你的流程单独部署规则，记得 `firebase deploy --only firestore:rules`（真实项目时）。

---

## 5. 验证结果

| 检查 | 结果 |
|---|---|
| `pnpm -r typecheck`（8 个包） | ✅ 全绿 |
| `pnpm test`（全仓） | ✅ **2519 通过 / 2 失败 / 3 跳过**；两个失败均为**改造前既有**、由本地中文改造导致：`briefing.test` 的入场边措辞（zh overlay 追加中文）、`medals.test` 的日期本地化（与你的「观战模式-A档」说明里记录的 2 个历史失败一致） |
| `pnpm --filter @asl/web test`（门禁最终版复跑） | ✅ 181 通过 / 2 既有失败 / 3 跳过（同上两项） |
| `pnpm --filter @asl/web exec tsc --noEmit` | ✅ 0 错误 |
| `pnpm --filter @asl/functions test` | ✅ 7 文件 / 24 测试（含新增 10 个对阵用例） |
| `pnpm --filter @asl/functions build` | ✅ `lib/index.js` 4.0MB，包含 8 个新 callable |
| `pnpm --filter @asl/web build` | ✅ 4.9s，`TournamentsPage-*.js` 18.5KB 已产出 |
| 手机 HUD | ✅ headless Chrome 实测 375/390/844 + 桌面回归 |
| 端到端（模拟器/真机） | ⏸ 未做：本机只有 Java 8，Firebase 模拟器需要 11+；部署后在服务器上按第 4 节验收 |

---

## 6. 文件清单

**新增**

- `packages/platform/src/tournaments.ts`、`packages/platform/test/tournaments.test.ts`
- `functions/src/tournaments.ts`、`functions/src/lib/bracket.ts`、`functions/test/bracket.test.ts`
- `apps/web/src/auth/entitlements.ts`、`apps/web/test/entitlements.test.ts`
- `apps/web/src/lobby-v2/TournamentsPage.tsx`、`apps/web/src/lobby-v2/TournamentBracket.tsx`
- `deploy/scripts/set-account-class.mjs`

**修改**

- `packages/platform/src/types.ts`（UserDoc、MatchDoc、Callables）、`collections.ts`（tournaments/entries/rounds）、`index.ts`（导出）
- `firestore.rules`（tournaments 父文档成员只读）
- `functions/src/index.ts`（导出 8 个 callable）
- `apps/web/src/panels/Briefing.tsx`、`aar/AarPage.tsx`、`lobby-v2/DeployPanel.tsx`、`lobby-v2/GamesHub.tsx`、`App.tsx`、`i18n/zh.lobby.ts`、`lobby-v2/lobby.css`
- `apps/web/src/GameScreen.tsx`、`panels/EntryGroupsPicker.tsx`、`panels/EntryTurnsPicker.tsx`、`panels/GameLengthPicker.tsx`、`panels/ScatterPlanner.tsx`（对局中 SSR 原文提示的门禁）
- `apps/web/src/styles.css`（手机 HUD 块）、`apps/web/index.html`（viewport）

---

## 7. 建议的下一步

1. 部署后先跑账号分类脚本，再让 1 个测试账号 + 1 个玩家账号各看一眼付费剧本，确认占位与正常内容的边界符合预期。
2. 找 4 个人试一场 4 人单败（建议 1 个剧本、每轮 60 分钟）：主办方开赛 → 两桌开桌 → 打完记录 → 决赛 → 冠军。重点关注：`activeMatchId` 是否卡住、对局链接是否正确、轮倒计时显示。
3. 若要 8 人档：把前端人数选项与「满 8 人」提示放开即可（后端已支持）。
4. 若要每步时钟可调：按第 3 节末的改造点做（平台 `Pace` 自定义 limits + 开桌面板 + 服务端校验）。
5. 若①要更严：把 AAR 文档也按查看者裁剪（或付费剧本 AAR 不公开），并把付费卡片文本移出浏览器 bundle（那是 B 档，15–20 人日）。

---

## 8. 补充：手机端近战（CC）面板修复（2026-11-27）

**问题**：近战 CC 面板在手机端被 `.board-pane` 的 55vh 高度限制，三块内容（双方单位池 + 攻击组）纵向堆叠后超出可视区；`.cc-foot` 里的「Everyone in 确定所有单位进入」和「Lock in attacks 锁定进攻」被挤出屏幕，无法点击。

**修复**（只改 `apps/web/src/styles.css`，纯 CSS，≤900px 生效；桌面完全不变）：
- `.cc-overlay` 在手机上改为 `position: fixed`：竖屏从 HUD 下方（`top: var(--hud-h)`）铺到屏幕底部，横屏矮屏（`max-height:520px`）直接全屏；`z-index:70` 高于底部在线对局条，避免它盖住按钮。
- 面板整体可滚动，双单位池并排（`poolA/poolB` 网格），攻击组/结果在下方；底部留出按钮高度，内容不会被按钮永久挡住。
- `.cc-foot` 固定在屏幕底部（`position: fixed`，含 `safe-area-inset-bottom`），两个按钮 `min-height:44px`；≤560px 时两个按钮改为上下堆叠、各占整行，长中英双语标签不会挤在一起。
- ≤560px 同步缩小单位图（48→40/34px）、赔率字号（40→26px）、间距，减少滚动。

**验证**：headless Chrome + 真实 `styles.css` 渲染 CC 结构，375×667 / 320×568 / 844×390 / 1440×900 四档截图；手机上两个按钮始终完整可见、可点，桌面与改造前一致。

**部署**：纯静态文件替换（`dist/index.html` + `dist/assets`），**未重启模拟器、未改 functions/rules/数据**；旧 hash 的 JS/CSS 保留，正在对局的玩家刷新前不受影响。
- 线上新 index：`assets/index-BWBTLhwm.js`，新 CSS：`assets/index-DPBPqmv7.css`
- 回滚备份：`/opt/backups-deploy/20261127-223322/web-old.tar.gz`
- 验证：首页/应用路由/新 index/新 CSS 均 200，CSS 内含 `poolA`、`z-index:70` 等新规则。

> 数据恢复仍按你的决定「等下次备份」处理；本次修复没有触碰模拟器数据。

---

## 9. 补充：锦标赛 v2（4/8 人 · 单败或瑞士轮 · 每轮剧本）— 2026-11-27

**新需求**：创建赛事时由玩家设置第一轮/第二轮/第三轮剧本；支持 4 人或 8 人的单败淘汰赛，或瑞士轮。

**实现**
- 平台契约（`packages/platform/src/tournaments.ts`）：`TOURNAMENT_SIZES=[4,8]`；`format: 'elim'|'swiss'`；轮数：4 人单败 2 轮、8 人单败 3 轮、瑞士轮 3 轮；`TournamentDoc.scenarios` 每轮一个剧本；`TournamentRoundDoc.scenarioId`；新增瑞士轮助手 `firstSwissPairings / swissStandings / nextSwissPairings / compareStanding`。
- 后端（`functions/src/tournaments.ts`）：`createTournament` 接收 `format/size/scenarioIds[]` 并逐轮校验剧本；`startTournament` 按赛制定首轮；`openTournamentMatch` 用本轮剧本；`resolveTournamentTable` 单败必须有胜者，瑞士轮允许平局（各 0.5 分）；轮空即判并记分；单败按对阵晋级、瑞士轮按积分/布赫霍尔茨配对，3 轮后按积分排名定冠军。旧的单剧本赛事文档仍可兼容读取/收尾。
- 前端（`TournamentsPage` / `TournamentBracket`）：创建弹窗可选赛制、4/8 人、逐轮剧本（2 或 3 个下拉）、每轮时长；详情页逐轮显示剧本，单败显示对阵表，瑞士轮显示积分榜（名次/玩家/积分/胜-平-负/布赫霍尔茨）+ 本轮对阵；记录结果弹窗在瑞士轮增加「平局（各得半分）」；8 人赛事可创建。
- i18n 与手机样式同步（`zh.lobby.ts`、`lobby.css`）。

**验证（本地）**
- `pnpm --filter @asl/platform test`：44 通过（含 13 条瑞士轮/单败对阵用例）。
- `pnpm --filter @asl/functions typecheck`：通过；`test`：38 通过（24 条对阵/流程用例，含整场单败与瑞士轮模拟）。
- `pnpm --filter @asl/web exec tsc --noEmit`：0 错误。
- 注意：`pnpm -r typecheck` 目前会被 `packages/content` 中**另一个并行会话正在写入的内容**（23:0x 仍在改）挡住，与本改动无关；因此**尚未部署**。

**部署前提（等 content 工作收尾后）**
1. 把线上旧的单剧本赛事文档补齐 `format='elim' / rounds / scenarios[]`（当前线上只有一场 0 人报名的「测试」赛事）。
2. 先在线导出一次 `.emulator-data`（防止停机导出失败），再重建 functions/web、重启服务。
3. 验证：创建 4 人单败（2 轮剧本）与 4/8 人瑞士轮（3 轮剧本）各一场，走完开桌 → 记录结果 → 晋级/积分榜 → 冠军。

### 8.1 追加：CC 面板改为「下半屏抽屉」+ 单位池可折叠（2026-11-27 晚）

- **下半屏抽屉**：手机上 CC 面板不再铺满 HUD 以下，而是固定高度 55vh（≤560px 同）从屏幕底部升起，顶部露出棋盘（抽屉上沿约在棋盘行底部），带抽屉把手与上沿阴影；横屏矮屏仍整屏。面板内部：头/伏击信息固定、中间可滚动、底部按钮固定，`Everyone in / Lock in attacks` 始终可点。
- **单位池可折叠**：双方单位池标题右侧新增折叠按钮（▾/▸，含中英文 tooltip/aria-label）；折叠后只留标题与人数，给中间的攻击组/结果腾出高度。桌面同样可用。
- 手机 ≤560px 时池标题隐藏角色与人数、折叠按钮缩小，保证两栏并排不溢出。
- 验证：用 iframe 精确模拟 375×667 / 390×844 / 844×390 视口（Chrome headless 最小窗口 500px，直接截图会把 512px 布局裁成 375，故改用 iframe）；375 下可见棋盘顶部条带、两池并排（一池可折叠）、两个按钮在底部完整可点；桌面 1440 布局不变。
- 状态：**本地已构建通过（web build exit 0），尚未部署**（与 §9 的锦标赛 v2、以及另一个会话正在改的 content/rules 一起等统一发布）。

### 10. 测试账号「当季剧本」开放（2026-11-28）

- **规则**：测试账号（账号名含 test）对付费模组剧本，若**剧本卡面日期（月/日，忽略年份）与今天的偏差 ≤ 30 天**，则正常显示胜利条件、特殊规则、平衡等全部卡面内容，可正常游玩；不在当季的剧本仍显示「请以实体产品为准」。
- 免费产品（sk-dl / lma / demo）对所有账号始终可见；玩家账号（非 test）维持全部可见。
- 判定逻辑在 `apps/web/src/auth/entitlements.ts`：`scenarioMonthDay()` 解析卡面日期（"7 June 1944"、"June 7, 1944"、"June 1944" 取月初），`isInSeason()` 用无闰年序日做环形 30 天窗口，`mayReadCard(scenario, profile, today)` 统一判定；所有调用点改为传完整剧本对象（Briefing、GameScreen、AAR、部署面板、进场/入场/游戏长度/散布选择器）。
- 测试：`apps/web/test/entitlements.test.ts` 13 项全过（含跨年、恰好 ±30 天、无日期、免费产品、玩家账号、未登录）。
- 部署：2026-11-28 19:26 仅静态 Web（index `BhbQjGyI.js`），**未重启服务、未动数据**；旧 index 备份 `/opt/backups-deploy/20261128-192643/index.html`。
- 另：同日修复一次误操作导致的 8 个本地化源文件编码损坏（PowerShell 批量替换把 UTF-8 当 GBK 读写），已按反向编码 + git HEAD 还原并重新构建；个别符号（箭头/省略号/图标）为按上下文推定，若发现显示异常请指出。

#### 10.1 免费产品补充 The General 杂志剧本（2026-11-28 19:59）

- 免费产品集合由 `sk-dl / lma / demo` 扩为 **`sk-dl / lma / demo / gen`**：`gen` = The General（Avalon Hill 杂志，含 A–W、G1–G46、T1–T16 及杂志 Historic/Deluxe 卡，共 35 个剧本）。
- 效果：所有账号（含测试账号、未登录）对 `gen` 剧本正常显示胜利条件/特殊规则/平衡，不再遮挡；其余付费产品规则不变。
- 测试：`entitlements.test.ts` 13 项通过（免费集合断言已更新为 4 个产品）；Web tsc / build 通过。
- 部署：19:59 仅静态 Web（index `HhZO9WeI.js`，entitlements chunk `laBFhiyd.js`），未重启服务、未动数据；旧 index 备份 `/opt/backups-deploy/20261128-195920/index.html`。
