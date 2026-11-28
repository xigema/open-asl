# GitHub 可公开内容盘点（不含剧本数据）

> 目标：把当前工作区里**与剧本/卡牌数据无关**的成果整理出来，放到你的 GitHub（fork / 独立仓库 / gist / issue），但**不进入** `feat/mobile-ui-cc-drawer` 这个手机 UI PR。
> 结论先讲：**可公开的主要是 4 块代码 + 1 套运维脚本 + 若干文档/工具；剧本数据、卡图、规则/SSR 译文、模拟器数据导出、服务器凭据一律不进公开仓库。**

## 0. 当前 PR 里已有什么

`feat/mobile-ui-cc-drawer`（已推到 `xigema/open-asl`）：只含
`apps/web/src/styles.css`、`apps/web/src/panels/CloseCombat.tsx`。
其余内容都不在这个 PR 里。

---

## 1. ✅ 可以放到 GitHub（建议放 fork 的独立分支，暂不 PR）

### A. 锦标赛 v2（4/8 人单败 + 瑞士轮 + 每轮剧本）

版权/隐私：**干净**。只用现有剧本的 id/名称，不复制任何卡面/剧本正文；无账号数据。
建议分支：`feat/tournaments-v2`（或在 fork 上拆 `feat/tournaments-backend` / `feat/tournaments-ui`）。

文件：
- `packages/platform/src/tournaments.ts`、`packages/platform/test/tournaments.test.ts`（新增）
- `packages/platform/src/types.ts`（callables / MatchDoc 字段，含其它改动，需挑拣）
- `functions/src/tournaments.ts`、`functions/src/lib/bracket.ts`、`functions/test/bracket.test.ts`（新增）
- `apps/web/src/lobby-v2/TournamentsPage.tsx`、`TournamentBracket.tsx`（新增）
- `apps/web/src/lobby-v2/GamesHub.tsx`、`apps/web/src/lobby-v2/lobby.css`（改）
- `firestore.rules`（tournaments 只读规则）
- UI 文案依赖 `apps/web/src/i18n/zh.lobby.ts`（若分支保留汉化）

说明：功能较大，上游不一定接收；放分支便于展示/复用，也可日后拆成小 PR。

### B. 账号权限 / 测试账号「当季开放」显示层

版权/隐私：**干净**（不含剧本正文；免费产品列表只是产品 id）。
建议分支：`feat/card-access`。

文件：
- `apps/web/src/auth/entitlements.ts`、`apps/web/test/entitlements.test.ts`（新增）
- 三块遮挡与提示的接入点（改）：`apps/web/src/panels/Briefing.tsx`、`apps/web/src/GameScreen.tsx`、`apps/web/src/aar/AarPage.tsx`、`apps/web/src/lobby-v2/DeployPanel.tsx`、`apps/web/src/panels/{EntryGroupsPicker,EntryTurnsPicker,GameLengthPicker,ScatterPlanner}.tsx`
- `deploy/scripts/set-account-class.mjs`（改；注意该文件当前中文注释编码已损坏，需先修）
- `packages/platform/src/types.ts` 的 `accountClass` / `entitlements` 字段

注意：这是**站点运营策略**，上游未必要；建议放 fork 或作为 issue/设计说明，不直接 PR。

### C. 中文汉化（仅 UI 层；规则/SSR 译文另议）

版权/隐私：**部分有风险**。
- `apps/web/src/i18n/bi.ts` + `zh.hud/lobby/match/misc/pages/profile/game` 等 **UI 文案**：相对安全，可放 fork。
- `apps/web/src/i18n/zh.rules-a.ts`、`zh.rules-b.ts`、`zh.panels.ts` 含**规则/SSR 正文译文**，属于衍生翻译，**不建议公开上传**；若要公开，先剥离这些文件或改为仅 UI。
- 699 个被改的 web 文件是汉化包装（`bi()`），体量很大，建议单独分支 `feat/i18n-zh-ui`，不要和功能分支混。
- `functions/src/i18n/zh.ts`（服务端文案）同理，仅 UI 类安全。

说明：上游 HEAD 没有 i18n 框架，这个分支依赖整棵改动；作为 fork 展示/自我备份合适，直接 PR 会很重。

### D. 部署 / 运维脚本（需先脱敏）

可公开（放 fork `ops/` 或 gist）：
- `deploy/scripts/set-account-class.mjs`（修编码后可）
- 通用的部署/备份脚本（从 `.deploy-tmp` 整理后）：`remote.py` 去掉服务器地址/端口/账号，`.deploy-tmp/deploy-cc2/deploy.sh` 等去掉 `/opt` 路径与域名
- 备份/导出校验脚本（`.deploy-tmp/3feat/exportcheck.sh`、`safetybackup.sh` 等）可整理成通用 runbook

**不要公开**：
- `.deploy-tmp/server.json`（服务器连接信息/口令）
- `.deploy-tmp/**` 里的备份、导出、日志、构建包
- `.deploy-check/**`（auth 导出、用户账号、Firestore/RTDB 数据）——**含 PII，必须只留本地**
- 任何含 `<SERVER_IP>`、root/SSH 凭据、Firebase 服务账号的文档

### E. 文档（中文，建议 gist / fork `docs/`，先脱敏）

可公开（去掉服务器 IP/账号后）：
- `OpenASL-三项需求可行性评估-2026-11-26.md`
- `OpenASL-三项需求-A档实施说明-2026-11-26.md`
- `PR-手机端UI优化-核对清单.md`（PR 说明，可作 gist）

**不建议公开**：
- `云服务器部署方案.md`（含服务器 IP/部署细节）
- 各「建卡记录」「全规批次」「地图修复」文档：含剧本/卡面/规则内容与制作细节
- `DaE-OBA-UI-实施记录.md`、`S4-S6…地图修复记录.md`、`决战埃尔斯特-建卡记录.md` 等含服务器 IP 的文档

### F. 工具

- `.estimate/check-coverage.mjs`（i18n 覆盖率检查）——安全，可 gist 或 `tools/` 分支
- 手机 UI mock 脚本（`.deploy-tmp/ccfix/*.js`、`3feat/cc-mock.js`）——无版权/隐私问题，但价值一般，可 gist
- 不要公开 `tools/_*` 诊断脚本（依赖本地数据/临时状态）

---

## 2. ❌ 明确不要放公开 GitHub

| 内容 | 位置 | 原因 |
|---|---|---|
| 剧本/卡牌/SSR 数据 | `packages/content/**`（426 个改动） | 商业版权 |
| 卡图/板图/计数器图 | `apps/web/art/**`（699 个改动的一部分）、`packages/content/art` | 扫描件/版权素材 |
| 规则/SSR 译文 | `apps/web/src/i18n/zh.rules-*.ts`、`zh.panels.ts` 中相关条目 | 衍生翻译，版权风险 |
| 模拟器数据导出 | `.deploy-check/**`、`.emulator-data/**` | 用户账号/邮箱/密码哈希等 PII |
| 服务器凭据/配置 | `.deploy-tmp/server.json`、部署脚本里的地址/口令 | 安全 |
| 日志/备份/构建包 | `.deploy-tmp/**`、`/var/backups` | 含数据/内部信息 |
| 账号清单/测试邮箱 | 部署脚本、文档中散落 | 隐私 |
| 其它会话进行中的规则/内容改动 | `packages/rules/**`（121 个）、`tools/vasl-import/**` | 非本次成果、未审阅，且可能含版权内容 |

---

## 3. 建议的 GitHub 落地方式

1. **分支（fork，公开）**
   - `feat/tournaments-v2` ← A
   - `feat/card-access` ← B（只放代码，不写运营策略细节）
   - `feat/i18n-zh-ui` ← C（仅 UI 文案；规则/SSR 译文留在本地）
   - `ops/deploy-runbook` ← D（清理 IP/口令后）
2. **Gist（公开/私密可选）**
   - `check-coverage.mjs`、可行性/实施说明、PR 说明。
3. **Issue / Discussion（上游）**
   - 锦标赛功能建议（可附分支链接）
   - 手机端 UI 优化（已有 PR，无需另开）
   - 部署可靠性（emulator export 在重启时失败）可作为运维 issue/discussion，不上传服务器细节。
4. **私有仓库（推荐）**
   - 全量汉化 + 规则/SSR 译文 + 建卡/批次记录：放私有仓库最稳，避免版权与服务器信息外泄。

---

## 4. 需要你确认

- 上述 A、B、C、D 分支，哪些要我现在整理并推到 fork？（我会从干净基线 `1d38355` 逐个建分支，不混入剧本数据/其它会话改动。）
- 文档/工具走 **gist** 还是 fork 的 `docs/`？
- 全量汉化（含规则/SSR 译文）是否改为**私有仓库**，只公开 UI 文案？

确认后我按分支逐一整理，每个分支附文件清单与验证结果，再推送到 `xigema/open-asl`（或你新建的私有仓库）。
