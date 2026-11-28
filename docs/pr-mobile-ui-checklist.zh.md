# PR 准备：手机端两个 UI 优化（Open-ASL/open-asl）

> 状态：**分支与提交已就绪，尚未 push，也未发 PR。** 等你核对下面清单并确认后我再发。

## 1. 分支与提交

- 工作树（隔离，不影响当前开发目录）：`D:\AI_workspace\21_openASL\open-asl-mobile-pr`
- 分支：`feat/mobile-ui-cc-drawer`
- 基线：`main` @ `1d38355`（Release 2026-11-18-2）
- 两个提交：
  1. `29268ef` `feat(web): scale the top bar on phones`
  2. `d49f89f` `feat(web): bottom drawer and foldable unit pools for close combat on phones`
- 改动文件 **仅 2 个**：`apps/web/src/styles.css`（+242）、`apps/web/src/panels/CloseCombat.tsx`（+20/−3）
- 不含任何剧本/产品/规则数据，不含中文汉化改动（PR 面向上游英文版）
- 补丁文件：`.deploy-tmp/mobile-ui-pr/0001-*.patch`、`0002-*.patch`
- PR 正文草稿：`.deploy-tmp/mobile-ui-pr/PR_BODY.md`

## 2. 功能说明（请核对）

### ① 手机端顶部栏缩放

问题：375–390px 手机上顶栏溢出，工具行被 `.board-pane` 的 `overflow:hidden` 裁掉，日志/键位/结束阶段等右侧按钮点不到；剧本编号、回合轨、双方信息、阶段条过大。

做法：用 `--hud-k` 缩放因子做真正的字号/间距缩放，**不用 transform/zoom**——`Hud.tsx` 用 `ResizeObserver` 量顶栏并写 `--hud-h`（“your call”条用），transform 会让测量和点击区错位。

- ≤900px：`--hud-k: 0.86`；工具行换行；刘海屏 `safe-area-inset-top`；控件/回合点/双方徽章/阶段条按比例缩。
- ≤560px：`--hud-k: 0.74`；顶栏移走长剧本名、双方角色与玩家名、ELR/SAN 表、天气地面标签（这些简报里都有）；回合轨与阶段条换行；触控目标保持 32–36px。
- 桌面（>900px）完全不受影响：所有规则都在 max-width 媒体查询内，`--hud-k` 不生效。

### ② 近战（Close Combat）下半屏抽屉 + 单位池可折叠

问题：手机上 CC 面板铺满棋盘区（棋盘区仅 55vh），两个单位池上下堆叠，中间内容滚不到，底部「Everyone in / Lock in attacks」按钮点不到。

做法：

- `.cc-overlay` 改为贴在顶栏下方（`top: var(--hud-h)`）的底部抽屉，顶部浅色渐变让棋盘露出来；`z-index:70`，高于在线座位条（60）。
- `.cc-panel` 高 55vh：抓手、固定的标题/伏击行、可滚动的 `.cc-body`（两池并排、下方攻击组/结果）、固定 `.cc-foot`，两个按钮始终可点。
- ≤560px：底部按钮改为整行堆叠，触控高度 44px。
- 横屏矮屏（≤900px 且 max-height:520px）：面板占满整屏。
- 单位池在所有屏幕都可折叠：`.cc-col-head` 内 `▾/▸` 按钮，带 `aria-expanded`、`aria-label`/`title`（Hide/Show units）和人数；`.cc-pool.folded` 隐藏 `.cc-stacks`。折叠纯视觉，不改变游戏状态，展开后拖放目标恢复。

## 3. 验证结果

| 项目 | 结果 |
|---|---|
| `pnpm typecheck`（全部包，干净基线分支） | ✅ 通过 |
| `pnpm --filter @asl/web build` | ✅ 通过 |
| 全量 `pnpm test`（干净基线分支） | 1557 通过 / 1 失败 / 3 跳过 |
| 唯一失败 | `apps/web/test/medals.test.tsx`（日期本地化成中文，未触及文件；干净 HEAD 同样失败，属本机环境/上游既有问题，CI 英文环境通常通过） |
| 桌面布局 | 未变（>900px 无规则生效） |
| 手机视口自测 | 375×667 / 390×844 / 844×390：棋盘露出、按钮可点、折叠/展开正常 |
| 生命周期 | 纯展示层，无网络/存储/规则改动 |

## 4. 发 PR 前需要你确认的清单

- [ ] **功能说明**（第 2 节）符合你的预期，不需要增删行为。
- [ ] **一个 PR 还是拆两个 PR**：仓库 CONTRIBUTING 要求“一个 PR 一个主题”。按你的原话我默认**一个 PR**（手机端 UI 优化）；若你同意拆成 HUD / CC 两个 PR，我也可以拆。
- [ ] **Git 作者身份**：目前两个提交作者是占位 `OpenASL Contributor <<EMAIL>>`，且未签 DCO。请给我你的 GitHub 用户名 + 邮箱（建议 `<EMAIL>`），我会 `git commit --amend --reset-author -s` 给两个提交补 `Signed-off-by`。
- [ ] **Fork / 推送方式**：本机没有 `gh` CLI；`origin` 是上游仓库（无写权限）。请确认：
  - (a) 我通过 Git 凭据管理器推送到你的 fork（如果你已配置 HTTPS 凭据），或
  - (b) 你手动上传补丁/推分支，我只提供补丁与 PR 正文。
- [ ] **Before/After 截图**：CONTRIBUTING 要求玩家可见的改动附前后截图。我现有 CC 抽屉后截图（375/390/844 横屏）；还缺顶栏前后对比。可以：
  - (a) 你自己用手机截前后图（最真实），或
  - (b) 我用 headless Chrome 生成模拟前后图（顶栏 + CC 各一组）。
- [ ] **PR 模板勾选**：类型检查/测试、本人运行并理解代码（含 AI 辅助）、无版权素材、UI 风格一致、DCO 签核——发之前需要你确认接受这些 contributor terms。
- [ ] **PR 标题/正文**：草稿见 `.deploy-tmp/mobile-ui-pr/PR_BODY.md`，确认后我按 GitHub 模板填写。

## 5. 确认后我会做的事

1. 用你的身份 amend 两个提交并加 `-s` 签核；
2. 推送 `feat/mobile-ui-cc-drawer` 到你的 fork；
3. 以 `Open-ASL/open-asl:main` 为 base 打开 PR（按模板填 What/How tested/Screenshots/Checklist）；
4. 把 PR 链接发给你，并在合并前处理维护者意见。

## 6. 备注：与当前线上中文版的关系

这个 PR 是**上游英文版的干净改动**：只含 CSS + CloseCombat 折叠逻辑，不含汉化、权限、锦标赛、CC 中文文案。线上中文站已经包含同样效果（外加汉化与其它功能），PR 不会影响现有部署。
