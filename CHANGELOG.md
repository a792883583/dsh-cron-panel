# Changelog

`dsh-cron-panel` 的版本变更记录。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [0.1.23] - 2026-12-19

### Added

- **完成通知附上任务最近输出**：Shell 任务完成后，推送正文在描述与退出码后追加日志末尾最多 3 行非空内容（只读末尾 4KB，最多 600 字符、单行 200 字符并截断，剥离 ANSI 控制码）；成功时一眼看到产物，失败时手机通知即可看到最后报错，不必再回工作台翻日志。读不到日志时自动省略、绝不影响退出码。
- 通知 DSN 升级为 v2 并携带 `taskId`：`withRunner` 在创建/更新（含 AI 工具）时写入任务 id；解析兼容旧版 `platform|target|description`，非法 taskId 被忽略，日志读取前再次校验 id 防路径穿越。旧任务重新保存一次即可启用摘要。
- 测试 352 → 362：新增 v2 DSN 往返与含竖线描述、非法/篡改 taskId、异常 JSON、日志摘要剥离颜色码与超长截断、缺失/非法 id、大日志只读尾部 4KB、网关通知携带摘要共 10 项断言。

### Fixed

- **矮窗口下编辑/新建任务弹窗底部被裁切、保存按钮要滚很远**：`.dsh-cron-card` 自身补 `box-sizing:border-box`，让 `max-height:calc(100vh - 64px)` 真正把卡片外框约束在视口内并恢复上下各 32px 留白（600px 高窗口由 top=11px 修正为 top=32px、bottom=568px）。操作栏 `.dsh-cron-actions` 改为 sticky 底栏（主题背景 + 顶部分隔线，暗色变量自动适配），内容滚动时「保存 / 取消」始终贴底可见，滚到底不会再被内容遮挡。已在最新 rc.4 用 600px 高视口截图与滚轮验证。

## [0.1.22] - 2026-12-18

### Changed

- **两个通知渠道都没启用时隐藏整个「完成后通知」区域**：新增任务若既没有已连接的 DSH 原生连接器（飞书 / 企业微信 / 钉钉），`message-gateway` 也没有已连接的可用平台，则不再显示无意义的下拉框与提示；已有 `notify` 配置的任务仍显示该区域，方便查看或清除旧配置。
- 网关平台下拉不再固定罗列四个选项，而是只显示当前已连接可推送的平台（通过 `messageGateway.pushablePlatforms()` 获取）；没有原生连接器时，新任务自动默认选第一个已连接网关平台（例如已连接的企微智能机器人，而不是固定 Telegram）。探测失败或旧版网关无快照时保留全部网关选项，避免误隐藏。

### Added

- `/cron-panel/connectors` 响应新增 `gateway: { available, platforms }`；新增 `listGatewayChannels(ctx)` 结构化探测，不读取凭据。
- 测试 347 → 352：新增网关渠道探测 5 项（无服务、旧版未知、仅已连接 id、空连接、异常降级）。

## [0.1.21] - 2026-12-18

### Added

- **通过 DSH 官方连接器推送通知**：打开任务详情时读取 `connectorAccounts` 公开账号快照，列出飞书 / 企业微信 / 钉钉三个支持发消息的连接器；已连接的会出现在「DSH 连接器」分组并优先成为新任务默认渠道，任务结束后用官方 `lark-cli / wecom-cli / dws` 发送，插件不读取也不保存任何凭据。未开启 / 检查中 / 未连接 / 不可用的选项会显示状态并禁用。
- 新路由 `POST /cron-panel/connectors`（`refresh:true` 触发一次官方账号检查）；详情弹窗按「DSH 连接器 / 消息平台（dsh-message-gateway）」分组，给出各自的 target 占位与说明（中 / 英 / 西）。
- `cron_panel_create` / `cron_panel_update` 支持可选 `notify: { platform, target }`，`platform` 可为 `dsh-feishu / dsh-wecom / dsh-dingtalk` 或网关平台 id；guidance 同步说明。
- 新增 `src/host/notify-bridge.ts`：仅监听 `127.0.0.1` 的随机端口 + 每次启动随机令牌（`x-cron-token`，0600 环境文件），把 crontab runner 的回调安全交给宿主插件。
- 测试 314 → 347：`tests/connectors.test.mjs` 32 项断言覆盖连接器状态映射、刷新、CLI 参数（含空格保持单参数）、errcode 非 0 / success=false / 超时 / 非 0 退出码判定、网关分发、桥令牌拒绝、非法负载、未知路径与环境文件清理。

### Fixed

- **旧通知脚本在 DSH 0.3 下静默失败**：它硬编码 `http://127.0.0.1:3080/gateway/push` 且不带会话鉴权，实测新版 webserver 返回 401。现在 runner 通过回环桥交给宿主，`messageGateway.push` 直接调用宿主服务，原生连接器直接走官方 CLI；失败原因追加到 `~/.local/share/dsh-cron-notify.log`，且永不改变任务退出码。
- `ensureRunnerScripts` 写入前自动创建 `~/.local/share`（修复全新 HOME 下 ENOENT），并在插件 apply 时即时刷新脚本，让已经存在的任务也用上新通道。
- **侧边栏重复提示 / 空分组**：没有任务时只显示一行「暂无自定义定时任务」，有任务时才显示对应分区，不再堆叠「在对话中创建…」「当前会话提醒…」「暂无系统定时任务」多段文案。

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
