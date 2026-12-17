# Changelog

`dsh-cron-panel` 的版本变更记录。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [0.1.20] - 2026-12-17

### Added

- **AI 能查定时任务的日志了**：新增模型可见工具 `cron_panel_logs`（传任务 id，返回 lastStatus + 最近日志尾部，最多 120 行）——「为什么昨天备份没跑成功？」AI 可以自己看日志定位。
- `cron_panel_list` / `create` / `update` 的返回带 `nextRuns`（接下来 3 次执行时间）；guidance 同步提到新工具。
- 测试补到 314 项断言（新增 `cron_panel_logs` 正常 / 异常路径、`nextRuns` 预览）。
- 三语 README 补充 AI 工具说明（英语 / 西语之前缺少这段）。

## [0.1.19] - 2026-12-16

### Added

- 从零补齐 305 项断言的离线测试：单元、集成、冒烟（`tests/unit.test.mjs`、`integration.test.mjs`、`smoke.test.mjs` + `scripts/test-runner.mjs`），覆盖 cron 表达式与 next 时间、中英文自然语言、crontab 读写、routes 全链路、`cron_panel_*` AI 工具与 guidance。`npm test` 一键运行。
- README 三语新增「开发与测试」；新增 `.github/workflows/test.yml`（Node 22：npm ci → typecheck → npm test）。

## [0.1.18] - 2026-12-16

### Fixed

- **兼容旧版 DSH（0.2.2-rc.5，仍有很多用户）**：`guidance` 字段只有 DSH 0.3 的 `tools.register` 支持；改为用两代都有的 `systemPrompt.section` 注册同一段「cron_panel_* vs schedule_*」提示。已在 0.2.2-rc.5 隔离实例实测：工具 schema 与 guidance 均进入模型请求，`cron_panel_list` 真机调用成功。

## [0.1.17] - 2026-12-16

### Fixed

- **AI 用工具改完定时任务，侧边栏面板不自动刷新**：之前要等页面重载才看得到 `cron_panel_create` / `cron_panel_delete` 的结果。现在面板每 5 秒轻量刷新（页面隐藏时跳过），窗口获得焦点时立即刷新 —— 实测 AI 创建后自动出现、删除后自动消失。

## [0.1.16] - 2026-12-16

### Added

- **给 AI 用的 `cron_panel_*` 工具**（`ctx.tools.register`）：`cron_panel_list` / `cron_panel_create` / `cron_panel_update` / `cron_panel_delete`。装好插件后，用户在对话中说「创建一个定时任务」「我有哪些定时任务」，模型可直接读写本机 crontab，并与侧边栏「定时任务」面板保持同步（写入 `# dsh-cron:` 标记）。
- 工具随带 `guidance` 系统提示：明确区分 dsh-cron-panel 的系统 crontab 任务与 DSH 内置 `schedule_*` 的会话提醒，提示模型优先使用 `cron_panel_*`。
- 缺少 `tools` 服务的旧版 DSH 会自动跳过注册，不影响既有面板功能。

## [0.1.15] - 2026-12-16

### Changed

- 侧边栏「定时任务」区块头对齐宿主「工作区」区块头：次级文字色、14px 字号 / 20px 行高 / 400 字重、12px 左内边距与 36px 高度；新增、收起按钮改用宿主 28×28 图标按钮（`--dsw-radius-sm`、hover 底色、focus-visible 描边）并补上 `aria-label`。
- 面板内边距统一为 12px，文字/边框/悬停/强调色全部改用宿主语义 token（`--dsw-alias-*`、`--dsh-sidebar-*`），深浅主题自动跟随并移除手写深色覆盖。(#2)

## [0.1.14] - 2026-11-21

### Changed

- 移除 0.2 已不存在的 `@deepseek-ai/dsh-client-runtime` 注入与 peer 声明，devDependencies 升到 0.2.2-rc.5 / Cordis 4.1。
- 在 DSH 0.2.2 包上重跑 typecheck 与构建；`subprocess.spawn`、`webServer.register` 与侧栏 DOM 注入点在该版本仍可用。

## [0.1.13] - 2026-09-17

### Added
- **侧边栏收起时的任务列表全屏弹窗 (`TaskListOverlay`)**：
  - 当用户收起 workbench 侧栏（56px）时，原面板在侧栏底部以一个 **36×36 主题自适应入口按钮** 替代完整面板；
  - 点击按钮**弹出全屏任务列表**，包含 `DSH 任务` 与 `系统任务` 分组、状态点（成功/失败/未执行）、cron 表达式、命令；
  - 弹窗右上角「+ 新增」按钮一键创建任务、任意一行点击进入编辑；
  - 支持 **Esc 关闭**，**点击空白区域关闭**，**点击卡片本身不关闭**；
  - 三语文案（中/英/西）+ 完整暗色模式 + 完整无障碍语义。
- 新增依赖注入仅复用原有 `locale`。

### Changed
- 收起态下的按钮主题自适应：浅色主题极淡灰底 + 深图标；暗色主题半透明白底 + 浅图标；hover 时切到强调色蓝。徽标保留红色 `+` 主题相关描边环，避免在两种主题下都过于刺眼。
- 侧栏展开态行为不变；面板收起态现在仅渲染一个图标入口，把完整列表挪到弹窗里。

### Fixed
- 之前对侧栏收起的处理只是把完整面板挤压成 36×40 图标，视觉上像是「按钮丢了」；现在明确分离入口与内容：入口常驻侧栏底部，列表按需从弹窗查看。

## [0.1.12] - 2026-09-12
