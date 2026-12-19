/**
 * 给模型用的定时任务工具：让 AI 在用户说「创建/查看定时任务」时，
 * 知道用 dsh-cron-panel 管理本机 crontab，而不是内置的会话提醒 `schedule_*`。
 * @module dsh-cron-panel/host/ai-tools
 */

import type { Context } from '@deepseek-ai/cordis'
import type { CronEntry, CronView } from '../core/types.ts'
import { applyOperation, readCrontab, writeCrontab, withRunner, type CronRunner } from './cron-service.ts'
import { EXPR_RE, detectLastStatus, ensureRunnerScripts, logPathFor, readLogTail, withLogRedirect } from './routes.ts'
import { nextRuns } from './cron-next.ts'

/** 提供给工具注册表的定义（只需要 register 一个方法）。 */
interface ToolRegistryLike {
  register(tool: unknown): unknown
}

interface SystemPromptLike {
  section(definition: { name: string; order: number; text: string }): unknown
  getSectionOrder?(name: string): number
}

interface ToolContent {
  type: 'text'
  text: string
}

interface ToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render: (args: Record<string, unknown>, value: unknown) => ToolContent[]
  }
  execute: (args: Record<string, unknown>, exec?: unknown) => Promise<unknown>
}

const GUIDANCE = [
  '## dsh-cron-panel（「定时任务」侧边栏面板）',
  '本机已安装 dsh-cron-panel 插件，DSH 侧边栏的「定时任务」面板就是它的界面；其中的任务保存在本机 crontab，由本插件管理。',
  '用户说「定时任务」「定时执行」「cron」「每天/每周…运行」或询问有哪些定时任务时，请使用 cron_panel_list / cron_panel_create / cron_panel_update / cron_panel_delete / cron_panel_logs 管理并复核任务。',
  '任务没跑成功、想看某次执行发生了什么，用 cron_panel_logs 读最近日志（含 lastStatus）；列表里的 nextRuns 是接下来的执行时间。',
  '内置的 schedule_* 只用于 DSH 会话内提醒，不是这里的系统定时任务；只有用户明确说「在对话里/会话中提醒我」时才用 schedule_*。',
  '完成后推送（notify）：platform 为 dsh-feishu / dsh-wecom / dsh-dingtalk 时走 DSH 原生连接器（需在「插件 → 连接器」已安装并授权，target 填对应会话 ID）；telegram / discord / wecom-aibot / email 走 message-gateway。不需要推送就省略 notify。',
].join('\n')

const OUTPUT_SCHEMA = { type: 'object', additionalProperties: true }

function render(_args: Record<string, unknown>, value: unknown): ToolContent[] {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

function str(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`${name} must be a string`)
  return value
}

function optionalBool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

/** 解析 AI 传入的通知配置：{ platform, target } 或 null。 */
function parseNotifyArg(value: unknown): { platform: string; target: string } | null {
  if (typeof value !== 'object' || value === null) return null
  const rec = value as Record<string, unknown>
  const platform = typeof rec.platform === 'string' ? rec.platform.trim() : ''
  const target = typeof rec.target === 'string' ? rec.target.trim() : ''
  if (platform === '' || target === '') return null
  return { platform, target }
}

function nextRunPreview(expr: string, count = 3): string[] | undefined {
  const result = nextRuns(expr, new Date(), count)
  return result.ok ? result.next.map((at) => at.toISOString()) : undefined
}

function publicTask(entry: CronEntry): Record<string, unknown> {
  const next = nextRunPreview(entry.expr)
  return {
    id: entry.id,
    description: entry.description,
    expr: entry.expr,
    command: entry.command,
    enabled: entry.enabled,
    managed: entry.managed,
    ...(next !== undefined ? { nextRuns: next } : {}),
    ...entry.notify ? { notify: entry.notify } : {},
    ...entry.retries ? { retries: entry.retries, retryDelaySec: entry.retryDelaySec } : {},
  }
}

function findByManaged(view: CronView, id: string): CronEntry {
  const entry = view.entries.find((item) => item.managed && item.id === id)
  if (entry === undefined) throw new Error(`managed cron task not found: ${id}`)
  return entry
}

async function listTasks(runner: CronRunner, args: Record<string, unknown>): Promise<unknown> {
  const includeSystem = args.includeSystem !== false
  const view = await readCrontab(runner)
  const entries = view.entries.filter((entry) => includeSystem || entry.managed)
  return { tasks: entries.map(publicTask), managed: view.entries.filter((entry) => entry.managed).length }
}

async function createTask(runner: CronRunner, args: Record<string, unknown>): Promise<unknown> {
  const expr = str(args.expr, 'expr').trim()
  const command = str(args.command, 'command').trim()
  const description = typeof args.description === 'string' ? args.description : ''
  if (expr === '' || command === '' || !EXPR_RE.test(expr)) throw new Error('invalid 5-field cron expression or empty command')
  const enabled = optionalBool(args.enabled) ?? true
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const view = await readCrontab(runner)
  await ensureRunnerScripts()
  const notify = parseNotifyArg(args.notify)
  const wrapped = withRunner(command, { notify, description, retries: 0, retryDelaySec: 60, taskId: id })
  const finalCommand = withLogRedirect(wrapped, id)
  await writeCrontab(runner, applyOperation(view, { kind: 'create', id, description, expr, command: finalCommand, enabled }))
  return { ok: true, task: { id, description, expr, command, enabled, managed: true, ...(notify !== null ? { notify } : {}), nextRuns: nextRunPreview(expr) ?? [] } }
}

async function updateTask(runner: CronRunner, args: Record<string, unknown>): Promise<unknown> {
  const id = str(args.id, 'id')
  const view = await readCrontab(runner)
  const entry = findByManaged(view, id)
  const description = typeof args.description === 'string' ? args.description : entry.description
  const expr = typeof args.expr === 'string' ? args.expr.trim() : entry.expr
  const command = typeof args.command === 'string' ? args.command.trim() : entry.command
  const enabled = optionalBool(args.enabled) ?? entry.enabled
  if (expr === '' || command === '' || !EXPR_RE.test(expr)) throw new Error('invalid 5-field cron expression or empty command')
  await ensureRunnerScripts()
  const notify = args.notify === undefined ? (entry.notify ?? null) : parseNotifyArg(args.notify)
  const wrapped = withRunner(command, {
    notify,
    description,
    retries: entry.retries ?? 0,
    retryDelaySec: entry.retryDelaySec ?? 60,
    taskId: entry.id,
  })
  const finalCommand = withLogRedirect(wrapped, entry.id)
  await writeCrontab(runner, applyOperation(view, { kind: 'update', entry, description, expr, command: finalCommand, enabled }))
  return { ok: true, task: { id: entry.id, description, expr, command, enabled, managed: true, ...(notify !== null ? { notify } : {}), nextRuns: nextRunPreview(expr) ?? [] } }
}

async function deleteTask(runner: CronRunner, args: Record<string, unknown>): Promise<unknown> {
  const id = str(args.id, 'id')
  const view = await readCrontab(runner)
  const entry = findByManaged(view, id)
  await writeCrontab(runner, applyOperation(view, { kind: 'remove', entry }))
  return { ok: true, deleted: id }
}

async function logsTask(runner: CronRunner, args: Record<string, unknown>): Promise<unknown> {
  const id = str(args.id, 'id')
  const view = await readCrontab(runner)
  const entry = findByManaged(view, id)
  const file = logPathFor(entry.id)
  const all = await readLogTail(file)
  while (all.length > 0 && (all[all.length - 1] ?? '').trim() === '') all.pop()
  const asked = typeof args.lines === 'number' && Number.isFinite(args.lines) ? Math.floor(args.lines) : 40
  const max = Math.max(1, Math.min(120, asked))
  const lastStatus = await detectLastStatus(file)
  return { id, description: entry.description, expr: entry.expr, lastStatus, path: file, lineCount: all.length, lines: all.slice(-max) }
}

/** 注册模型可见的 cron_panel_* 工具；缺失 tools 服务时安全跳过（旧 DSH 也能加载）。 */
export function registerCronTools(ctx: Context, runner: CronRunner): () => void {
  const tools = ctx.get('tools') as ToolRegistryLike | undefined
  if (tools === undefined || typeof tools.register !== 'function') {
    console.warn('[dsh-cron-panel] tools service unavailable; AI tools not registered')
    return () => {}
  }
  const disposers: Array<unknown> = []
  // 0.2 的 tools.register 还没有 guidance 字段；用两端都有的 systemPrompt.section 挂同一段提示。
  const systemPrompt = ctx.get('systemPrompt') as SystemPromptLike | undefined
  if (systemPrompt !== undefined && typeof systemPrompt.section === 'function') {
    const order = typeof systemPrompt.getSectionOrder === 'function'
      ? systemPrompt.getSectionOrder('TOOL_SCHEDULE')
      : 2500
    disposers.push(systemPrompt.section({ name: 'tool:cron-panel', order: typeof order === 'number' ? order : 2500, text: GUIDANCE }))
  } else {
    console.warn('[dsh-cron-panel] systemPrompt service unavailable; guidance not registered')
  }
  const defs: ToolDefinition[] = [
    {
      name: 'cron_panel_list',
      description: 'List the scheduled tasks shown in the DSH sidebar 定时任务 panel (the dsh-cron-panel plugin): tasks managed by this plugin plus raw system crontab entries. Use this whenever the user asks which 定时任务 / cron jobs / scheduled tasks exist. Do NOT use the built-in schedule_list for host crontab tasks. Pass includeSystem=false to omit raw, unmanaged crontab entries.',
      parameters: {
        type: 'object',
        properties: {
          includeSystem: { type: 'boolean', description: 'Include raw system crontab entries not managed by the panel (default: true).' },
        },
        additionalProperties: false,
      },
      output: { schema: OUTPUT_SCHEMA, render },
      execute: (args) => listTasks(runner, args),
    },
    {
      name: 'cron_panel_create',
      description: 'Create a real host cron task managed by the dsh-cron-panel plugin. It is written to the user\'s crontab with the plugin marker and appears in the DSH sidebar 定时任务 panel under「DSH 定时任务」. Use this for requests like「创建一个每天 9 点的定时任务」. Do NOT use the built-in schedule_create: that is only for DSH session reminders. Requires a 5-field cron expression (expr) and a shell command to run; description is the panel label.',
      parameters: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'Short meaning of the task, shown in the 定时任务 panel.' },
          expr: { type: 'string', description: '5-field cron expression, e.g. "0 9 * * *".' },
          command: { type: 'string', description: 'Shell command to run at each occurrence (executed via /bin/sh).' },
          enabled: { type: 'boolean', description: 'Whether the task is enabled (default: true).' },
          notify: { anyOf: [{ type: 'object', properties: { platform: { type: 'string', description: 'dsh-feishu | dsh-wecom | dsh-dingtalk for an authorized DSH native connector, or a dsh-message-gateway platform id (telegram | discord | wecom-aibot | email).' }, target: { type: 'string', description: 'Conversation/chat id understood by that connector or gateway platform.' } }, required: ['platform', 'target'], additionalProperties: false }, { type: 'null' }], description: 'Optional completion push target. Omit to keep none; pass null to disable.' },
        },
        required: ['expr', 'command'],
        additionalProperties: false,
      },
      output: { schema: OUTPUT_SCHEMA, render },
      execute: (args) => createTask(runner, args),
    },
    {
      name: 'cron_panel_update',
      description: 'Update a dsh-cron-panel managed cron task (cron_panel_list gives its id). Only tasks managed by the plugin can be updated; system crontab entries are read-only. Pass only the fields to change. Prefer cron_panel_create over schedule_create for host cron tasks.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Task id from cron_panel_list.' },
          description: { type: 'string' },
          expr: { type: 'string', description: 'New 5-field cron expression.' },
          command: { type: 'string', description: 'New shell command.' },
          enabled: { type: 'boolean' },
          notify: { anyOf: [{ type: 'object', properties: { platform: { type: 'string', description: 'dsh-feishu | dsh-wecom | dsh-dingtalk for an authorized DSH native connector, or a dsh-message-gateway platform id (telegram | discord | wecom-aibot | email).' }, target: { type: 'string', description: 'Conversation/chat id understood by that connector or gateway platform.' } }, required: ['platform', 'target'], additionalProperties: false }, { type: 'null' }], description: 'Optional completion push target. Omit to keep none; pass null to disable.' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      output: { schema: OUTPUT_SCHEMA, render },
      execute: (args) => updateTask(runner, args),
    },
    {
      name: 'cron_panel_delete',
      description: 'Delete a dsh-cron-panel managed cron task by id (see cron_panel_list). Only plugin-managed tasks can be deleted; system crontab entries are read-only.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: 'Task id from cron_panel_list.' } },
        required: ['id'],
        additionalProperties: false,
      },
      output: { schema: OUTPUT_SCHEMA, render },
      execute: (args) => deleteTask(runner, args),
    },
    {
      name: 'cron_panel_logs',
      description: 'Read the recent log output of a dsh-cron-panel managed cron task (lastStatus ok/err/none + tail lines) to diagnose why a scheduled task failed or what it printed. Use cron_panel_list to get the task id first. Only plugin-managed tasks are readable.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Task id from cron_panel_list.' },
          lines: { type: 'number', description: 'How many trailing lines to return (1-120, default 40).' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      output: { schema: OUTPUT_SCHEMA, render },
      execute: (args) => logsTask(runner, args),
    },
  ]
  for (const def of defs) {
    const disposer = tools.register(def)
    if (typeof disposer === 'function') disposers.push(disposer)
  }
  console.log('[dsh-cron-panel] registered AI tools: ' + defs.map((def) => def.name).join(', '))
  return () => {
    for (const disposer of disposers) {
      try { (disposer as () => void)() } catch { /* ignore */ }
    }
  }
}
