import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { check, checkDeep, rejects, assertTestHome, finish, makeFakeRunner, makeFakeCtx, makeFakeSubprocess, callRoute } from './helpers.mjs'

const home = assertTestHome()
if (!process.argv[2]) throw new Error('internal bundle path argument missing')
const m = await import(pathToFileURL(process.argv[2]).href)

function silently(fn) {
  const log = console.log
  const warn = console.warn
  console.log = () => {}
  console.warn = () => {}
  try {
    return fn()
  } finally {
    console.log = log
    console.warn = warn
  }
}

// ---------------- routes: 全链路 ----------------
console.log('\n[integration] routes')
const initialText = '# initial comment\nSHELL=/bin/bash\n15 2 * * * /usr/bin/backup-system\n'
const runner = makeFakeRunner(initialText)
const subprocess = makeFakeSubprocess({ exitCode: 0, stdout: 'ran\n', stderr: 'oops' })
const fake = makeFakeCtx({ subprocess })
const dispose = m.registerCronPanelRoutes(fake.ctx, runner)
const route = fake.routes[0]
const call = (path, body, method) => callRoute(route.handler, path, body, method)
check('registerCronPanelRoutes 注册 prefix 路由', fake.routes.length === 1 && route?.kind === 'prefix' && route?.path === '/cron-panel' && typeof route?.handler === 'function')
check('registerCronPanelRoutes 返回 disposer', typeof dispose === 'function')

const methodNotAllowed = await call('/cron-panel/list', undefined, 'GET')
check('非 POST 返回 405', methodNotAllowed.status === 405 && methodNotAllowed.json?.ok === false && methodNotAllowed.json.error.message === 'method not allowed')
check('405 响应为 JSON content-type', methodNotAllowed.headers?.['content-type'] === 'application/json; charset=utf-8')

const list0 = await call('/cron-panel/list')
check('list 返回已有系统条目', list0.json?.ok === true && list0.json.value.entries.length === 1 && list0.json.value.entries[0].id === 'sys-2' && list0.json.value.entries[0].lastStatus === 'none')
check('list 保留系统条目原始字段', list0.json?.value?.entries?.[0]?.expr === '15 2 * * *' && list0.json.value.entries[0].command === '/usr/bin/backup-system' && list0.json.value.entries[0].managed === false)

const createRes = await call('/cron-panel/create', {
  description: 'daily backup',
  expr: '0 9 * * *',
  command: 'echo hello',
  enabled: true,
  notify: { platform: 'wecom', target: 'group:1' },
  retries: 2,
  retryDelaySec: 30,
})
check('create 返回成功', createRes.json?.ok === true && createRes.json.value.output === '已创建：0 9 * * * echo hello')
check('create 恰好写入一次', runner.writes().length === 1)
check('create 写入内容含插件标记与 base64 命令', (runner.writes()[0]?.stdin ?? '').includes('# dsh-cron:') && (runner.writes()[0]?.stdin ?? '').includes(Buffer.from('echo hello').toString('base64')))
check('create 生成 runner 脚本', existsSync(join(home, '.local', 'share', 'dsh-cron-run.sh')) && existsSync(join(home, '.local', 'share', 'dsh-cron-notify.sh')))
check('create 用 runner 包装并写重试参数', runner.text.includes("sh $HOME/.local/share/dsh-cron-run.sh '") && runner.text.includes(' 2 30 '))
check('create 日志重定向写入隔离 HOME', runner.text.includes(' >> ' + join(home, 'Library', 'Logs') + '/dsh-cron-') && runner.text.endsWith(' 2>&1\n'))

const list1 = await call('/cron-panel/list')
const entries1 = list1.json?.value?.entries ?? []
const sys1 = entries1.find((entry) => entry.managed === false)
const managed1 = entries1.find((entry) => entry.managed === true)
check('list 同时返回系统与管理条目', entries1.length === 2 && sys1?.id === 'sys-2' && managed1 !== undefined)
check('list 还原管理条目字段', managed1?.description === 'daily backup' && managed1.expr === '0 9 * * *' && managed1.command === 'echo hello' && managed1.enabled === true && managed1.notify?.platform === 'wecom' && managed1.notify?.target === 'group:1' && managed1.retries === 2 && managed1.retryDelaySec === 30 && managed1.lastStatus === 'none')
check('list 管理条目 id 合法', typeof managed1?.id === 'string' && /^[a-z0-9]+$/.test(managed1.id) && managed1.id.length > 0)
checkDeep('list 管理条目行号指向标记与调度行', managed1?.lines, [4, 5])

const nextRes = await call('/cron-panel/next', { expr: '0 9 * * *' })
const nextDates = nextRes.json?.value?.next ?? []
check('next 返回 5 个 ISO 时间', nextRes.json?.ok === true && nextDates.length === 5 && nextDates.every((value) => !Number.isNaN(Date.parse(value))))
check('next 时间严格递增', nextDates.every((value, index) => index === 0 || Date.parse(value) > Date.parse(nextDates[index - 1])))
check('next 首个时间 09:00', new Date(nextDates[0]).getHours() === 9 && new Date(nextDates[0]).getMinutes() === 0)
const nextEmpty = await call('/cron-panel/next', { expr: '' })
check('next 缺 expr 报错', nextEmpty.json?.ok === false && nextEmpty.json.error.message === 'missing expr')
const nextBad = await call('/cron-panel/next', { expr: 'not a cron' })
check('next 非法表达式报错', nextBad.json?.ok === false && nextBad.json.error.message === 'invalid cron expression')

const nlFallback = await call('/cron-panel/parse-nl', { text: '每天9点' })
check('parse-nl 无模型时返回 fallback', nlFallback.json?.ok === false && nlFallback.json.error.code === 'fallback' && nlFallback.json.error.message === 'llm parse unavailable')
const nlMissing = await call('/cron-panel/parse-nl', { text: '   ' })
check('parse-nl 空文本报错', nlMissing.json?.ok === false && nlMissing.json.error.message === 'missing text')

const logFile = join(home, 'Library', 'Logs', 'dsh-cron-' + managed1.id + '.log')
mkdirSync(dirname(logFile), { recursive: true })
writeFileSync(logFile, 'step 1\nerror: boom\n')
const listErr = await call('/cron-panel/list')
check('list 按日志判定 lastStatus=err', listErr.json?.value?.entries?.find((entry) => entry.managed)?.lastStatus === 'err')
writeFileSync(logFile, 'step 1\nexit: 0\n')
const listOk = await call('/cron-panel/list')
check('list 按日志判定 lastStatus=ok', listOk.json?.value?.entries?.find((entry) => entry.managed)?.lastStatus === 'ok')
const logsRes = await call('/cron-panel/logs', managed1)
check('logs 返回受管日志路径与内容', logsRes.json?.ok === true && logsRes.json.value.path === logFile && logsRes.json.value.lines.includes('exit: 0'))
const logsBad = await call('/cron-panel/logs', { id: 1 })
check('logs malformed entry 报错', logsBad.json?.ok === false && logsBad.json.error.message === 'malformed entry')
const clearRes = await call('/cron-panel/clear-log', managed1)
check('clear-log 截断日志文件', clearRes.json?.ok === true && clearRes.json.value.output === '已清空日志' && readFileSync(logFile, 'utf8') === '')

const updatePayload = {
  ...managed1,
  description: 'updated backup',
  expr: '30 21 * * 1-5',
  command: 'echo updated',
  enabled: false,
  notify: { platform: 'wecom', target: 'group:2' },
  retries: 4,
  retryDelaySec: 120,
}
const updateRes = await call('/cron-panel/update', updatePayload)
check('update 返回已保存', updateRes.json?.ok === true && updateRes.json.value.output === '已保存')
check('update 写入一次', runner.writes().length === 2)
const list2 = await call('/cron-panel/list')
const managed2 = list2.json?.value?.entries?.find((entry) => entry.managed === true)
check('update 后 list 字段更新', managed2?.description === 'updated backup' && managed2.expr === '30 21 * * 1-5' && managed2.command === 'echo updated' && managed2.enabled === false && managed2.notify?.target === 'group:2' && managed2.retries === 4 && managed2.retryDelaySec === 120)
check('update 后 id 不变', managed2?.id === managed1.id)
check('update 后禁用行带 # 前缀', runner.text.includes('# 30 21 * * 1-5 sh $HOME/.local/share/dsh-cron-run.sh '))
check('update 后旧描述与旧命令已替换', !runner.text.includes('daily backup') && !runner.text.includes(Buffer.from('echo hello').toString('base64')) && runner.text.includes('updated backup'))

const textBeforeInvalid = runner.text
const badExpr = await call('/cron-panel/update', { ...managed2, expr: 'bad expr' })
check('update 非法表达式报错', badExpr.json?.ok === false && badExpr.json.error.message === 'invalid cron expression or empty command')
const emptyCmd = await call('/cron-panel/update', { ...managed2, command: '' })
check('update 空 command 报错', emptyCmd.json?.ok === false && emptyCmd.json.error.message === 'invalid cron expression or empty command')
const malformedUpdate = await call('/cron-panel/update', { id: managed2.id, expr: '0 9 * * *', command: 'echo x' })
check('update malformed entry 报错', malformedUpdate.json?.ok === false && malformedUpdate.json.error.message === 'malformed entry')
const staleUpdate = await call('/cron-panel/update', { ...managed2, lines: [999, 1000], expr: '0 9 * * *' })
check('update 行号不存在报错', staleUpdate.json?.ok === false && staleUpdate.json.error.message === '目标行不存在')
check('update 失败路径不写入', runner.writes().length === 2 && runner.text === textBeforeInvalid)

const deleteRes = await call('/cron-panel/delete', managed2)
check('delete 返回已删除', deleteRes.json?.ok === true && deleteRes.json.value.output === '已删除')
check('delete 写入一次', runner.writes().length === 3)
const list3 = await call('/cron-panel/list')
check('delete 后仅剩系统条目', list3.json?.ok === true && list3.json.value.entries.length === 1 && list3.json.value.entries[0].id === 'sys-2' && list3.json.value.entries[0].managed === false)
check('delete 后 crontab 无管理标记', !runner.text.includes('dsh-cron:'))
const deleteStale = await call('/cron-panel/delete', { ...managed2, id: 'no-such-id', lines: [999, 1000] })
check('delete 不存在 id/行号报错', deleteStale.json?.ok === false && deleteStale.json.error.message === '目标行不存在')
const deleteMalformed = await call('/cron-panel/delete', { id: 'no-such-id' })
check('delete malformed entry 报错', deleteMalformed.json?.ok === false && deleteMalformed.json.error.message === 'malformed entry')
check('delete 失败路径不写入', runner.writes().length === 3)

const textBeforeInvalidCreate = runner.text
const invalidCreates = [
  [{ expr: '', command: 'echo x' }, '空 expr'],
  [{ expr: '0 9 * *', command: 'echo x' }, '4 字段'],
  [{ expr: '0 9 * * *', command: '' }, '空 command'],
  ['{not-json', '非法 JSON body'],
]
for (const [payload, label] of invalidCreates) {
  const response = await call('/cron-panel/create', payload)
  check('create 拒绝 ' + label, response.json?.ok === false && response.json.error.message === 'invalid cron expression or empty command')
}
check('create 校验失败不写入', runner.writes().length === 3 && runner.text === textBeforeInvalidCreate)
const unknownRoute = await call('/cron-panel/nope', {})
check('未知路由返回 404', unknownRoute.status === 404 && unknownRoute.json?.ok === false && unknownRoute.json.error.message === 'unknown route')

const agentCreate = await call('/cron-panel/create', {
  description: 'agent report',
  expr: '0 8 * * *',
  command: 'dsh --profile headless "say hi"',
  enabled: false,
  notify: { platform: 'wecom', target: 'group:1' },
  retries: 1,
  retryDelaySec: 10,
})
check('create agent 任务成功', agentCreate.json?.ok === true)
const listAgent = await call('/cron-panel/list')
const agentEntry = listAgent.json?.value?.entries?.find((entry) => entry.managed === true && entry.description === 'agent report')
check('agent 任务可禁用创建且不写 notify', agentEntry?.enabled === false && agentEntry?.notify === null)
check('agent 任务 dsn 为 - 且保留重试参数', runner.text.includes(" 1 10 '-' >> "))
if (agentEntry !== undefined) {
  const deleteAgent = await call('/cron-panel/delete', agentEntry)
  check('agent 任务可删除', deleteAgent.json?.ok === true)
}

const runNow = await call('/cron-panel/run-now', { command: 'echo hi' })
check('run-now 执行 shell 命令并返回输出', runNow.json?.ok === true && runNow.json.value.exitCode === 0 && runNow.json.value.stdout === 'ran\n' && runNow.json.value.stderr === 'oops')
check('run-now spawn 参数正确', subprocess.calls.length === 1 && subprocess.calls[0].argv.join(' | ') === '/bin/sh | -c | echo hi' && subprocess.calls[0].cwd === homedir() && subprocess.calls[0].graceMs === 60000 && subprocess.calls[0].stdio?.stdin === 'ignore')
const runAgent = await call('/cron-panel/run-now', { command: 'dsh --profile headless "do work"' })
check('run-now 对 agent 任务不 spawn', runAgent.json?.ok === true && runAgent.json.value.exitCode === 0 && runAgent.json.value.stdout === '' && runAgent.json.value.stderr.includes('Agent Prompt') && subprocess.calls.length === 1)
const runBad = await call('/cron-panel/run-now', {})
check('run-now malformed entry 报错', runBad.json?.ok === false && runBad.json.error.message === 'malformed entry')

// parse-nl 走 LLM 的分支
const llmOptions = []
const llm = {
  stream(options) {
    llmOptions.push(options)
    return (async function* () {
      yield { type: 'text-delta', text: '{"expr":"0 9 * * *","task":"喝水"}' }
    })()
  },
}
const llmRunner = makeFakeRunner(null)
const llmFake = makeFakeCtx({
  services: {
    agentDefaultModel: { currentSelection: () => ({ provider: 'p1', model: 'm1', reasoningEffort: 'high' }) },
    llm,
  },
})
m.registerCronPanelRoutes(llmFake.ctx, llmRunner, llm)
const llmNl = await callRoute(llmFake.routes[0].handler, '/cron-panel/parse-nl', { text: '每天9点喝水' })
checkDeep('parse-nl 使用 LLM 结果', llmNl.json, { ok: true, value: { expr: '0 9 * * *', task: '喝水' } })
check('parse-nl 透传模型选择与 reasoningEffort', llmOptions[0]?.provider === 'p1' && llmOptions[0]?.model === 'm1' && llmOptions[0]?.reasoningEffort === 'high')
check('parse-nl 不触碰 crontab', llmRunner.writes().length === 0)
const partialModelFake = makeFakeCtx({ services: { agentDefaultModel: { currentSelection: () => ({ provider: 'p1' }) } } })
m.registerCronPanelRoutes(partialModelFake.ctx, makeFakeRunner(null), null)
const partialNl = await callRoute(partialModelFake.routes[0].handler, '/cron-panel/parse-nl', { text: '每天9点' })
check('parse-nl 模型配置不完整时回退', partialNl.json?.ok === false && partialNl.json.error.code === 'fallback')

dispose()
check('route disposer 可调用', route?.disposed === true)

// ---------------- ai-tools ----------------
console.log('\n[integration] ai-tools')
function makeToolsHarness({ runner: toolRunnerState, order, systemPrompt = true, tools = true }) {
  const registered = []
  const sections = []
  const orderNames = []
  const counts = { toolDisposers: 0, sectionDisposers: 0 }
  const services = {}
  if (tools) {
    services.tools = {
      register(definition) {
        registered.push(definition)
        return () => {
          counts.toolDisposers += 1
        }
      },
    }
  }
  if (systemPrompt) {
    services.systemPrompt = {
      section(definition) {
        sections.push(definition)
        return () => {
          counts.sectionDisposers += 1
        }
      },
      getSectionOrder(name) {
        orderNames.push(name)
        return order
      },
    }
  }
  const toolFake = makeFakeCtx({ services })
  const toolDispose = silently(() => m.registerCronTools(toolFake.ctx, toolRunnerState))
  return { registered, sections, orderNames, counts, dispose: toolDispose, fake: toolFake }
}

const toolRunner = makeFakeRunner('0 1 * * * echo system\n')
const harness = makeToolsHarness({ runner: toolRunner, order: 2600 })
const expectedTools = ['cron_panel_list', 'cron_panel_create', 'cron_panel_update', 'cron_panel_delete', 'cron_panel_logs']
checkDeep('registerCronTools 注册 5 个工具', harness.registered.map((definition) => definition.name), expectedTools)
check('工具定义结构完整', harness.registered.every((definition) => typeof definition.description === 'string' && definition.description.length > 0 && definition.parameters?.type === 'object' && typeof definition.execute === 'function' && typeof definition.output?.render === 'function'))
check('cron_panel_create 必填 expr/command', harness.registered[1]?.parameters?.required?.join(',') === 'expr,command')
check('cron_panel_update 必填 id', harness.registered[2]?.parameters?.required?.join(',') === 'id')
check('cron_panel_delete 必填 id', harness.registered[3]?.parameters?.required?.join(',') === 'id')
checkDeep('tool output.render 输出 JSON 文本块', harness.registered[0]?.output?.render({}, { ok: true, tasks: [] }), [{ type: 'text', text: '{"ok":true,"tasks":[]}' }])

check('guidance 通过 systemPrompt.section 注册', harness.sections.length === 1 && harness.sections[0].name === 'tool:cron-panel' && harness.sections[0].order === 2600)
check('guidance 文本提及工具与 schedule_*', typeof harness.sections[0]?.text === 'string' && expectedTools.every((name) => harness.sections[0].text.includes(name)) && harness.sections[0].text.includes('schedule_*') && harness.sections[0].text.includes('dsh-cron-panel'))
checkDeep('getSectionOrder 使用 TOOL_SCHEDULE', harness.orderNames, ['TOOL_SCHEDULE'])

const [listDef, createDef, updateDef, deleteDef, logsDef] = harness.registered
const toolList0 = await listDef.execute({})
check('cron_panel_list 默认返回系统条目', toolList0.tasks.length === 1 && toolList0.tasks[0].id === 'sys-0' && toolList0.tasks[0].managed === false && toolList0.managed === 0)
const toolListSysExcluded = await listDef.execute({ includeSystem: false })
check('cron_panel_list includeSystem=false 排除系统条目', toolListSysExcluded.tasks.length === 0 && toolListSysExcluded.managed === 0)

await rejects('cron_panel_create 拒绝非法表达式', () => createDef.execute({ expr: 'bad', command: 'echo x' }), 'invalid 5-field cron expression or empty command')
await rejects('cron_panel_create 拒绝非字符串 command', () => createDef.execute({ expr: '0 9 * * *', command: 5 }), 'command must be a string')
await rejects('cron_panel_create 拒绝空 command', () => createDef.execute({ expr: '0 9 * * *', command: '   ' }), 'invalid 5-field cron expression or empty command')
check('cron_panel_create 校验失败不写 crontab', toolRunner.writes().length === 0)

const createdTool = await createDef.execute({ expr: ' 0 9 * * * ', command: ' echo tool ', description: 'AI task', enabled: true })
check('cron_panel_create 返回任务', createdTool.ok === true && createdTool.task.id.length > 0 && createdTool.task.description === 'AI task' && createdTool.task.expr === '0 9 * * *' && createdTool.task.command === 'echo tool' && createdTool.task.enabled === true && createdTool.task.managed === true)
check('cron_panel_create 写入一次且包装 runner', toolRunner.writes().length === 1 && toolRunner.text.includes("sh $HOME/.local/share/dsh-cron-run.sh '") && toolRunner.text.includes(" 0 60 '-' >> "))
check('cron_panel_create 生成 runner 脚本', existsSync(join(home, '.local', 'share', 'dsh-cron-run.sh')) && existsSync(join(home, '.local', 'share', 'dsh-cron-notify.sh')))

const toolList1 = await listDef.execute({})
check('cron_panel_list 合并系统与管理任务', toolList1.tasks.length === 2 && toolList1.managed === 1)
const listedTask = toolList1.tasks.find((task) => task.id === createdTool.task.id)
check('cron_panel_list 条目字段正确', listedTask?.description === 'AI task' && listedTask.expr === '0 9 * * *' && listedTask.command === 'echo tool' && listedTask.enabled === true && listedTask.managed === true)
check('cron_panel_list 省略零值与空通知字段', listedTask !== undefined && !('retries' in listedTask) && !('notify' in listedTask))
const toolListManagedOnly = await listDef.execute({ includeSystem: false })
check('cron_panel_list includeSystem=false 仅返回管理条目', toolListManagedOnly.tasks.length === 1 && toolListManagedOnly.tasks[0].id === createdTool.task.id && toolListManagedOnly.managed === 1)

check('cron_panel_list 返回 nextRuns 预览', Array.isArray(listedTask?.nextRuns) && listedTask.nextRuns.length === 3 && listedTask.nextRuns.every((iso) => typeof iso === 'string' && !Number.isNaN(Date.parse(iso))))

// ── cron_panel_logs：读插件日志（临时 HOME 下的真实文件）──
const logsBefore = await logsDef.execute({ id: createdTool.task.id })
check('cron_panel_logs 无日志文件时返回 lines=[] 且 none', logsBefore.lastStatus === 'none' && Array.isArray(logsBefore.lines) && logsBefore.lines.length === 0 && logsBefore.lineCount === 0)
const aiLogDir = join(home, 'Library', 'Logs')
mkdirSync(aiLogDir, { recursive: true })
const aiLogFile = join(aiLogDir, `dsh-cron-${createdTool.task.id}.log`)
writeFileSync(aiLogFile, 'run start\nhello output\nexit: 0\n')
const logsAfter = await logsDef.execute({ id: createdTool.task.id })
check('cron_panel_logs 返回日志尾与 lastStatus', logsAfter.id === createdTool.task.id && logsAfter.lastStatus === 'ok' && logsAfter.lineCount === 3 && logsAfter.lines.includes('hello output') && logsAfter.path === aiLogFile)
const logsTail = await logsDef.execute({ id: createdTool.task.id, lines: 1 })
check('cron_panel_logs lines 参数只取尾部', logsTail.lines.length === 1 && logsTail.lines[0] === 'exit: 0')
await rejects('cron_panel_logs 不存在 id 报错', () => logsDef.execute({ id: 'missing-id' }), 'managed cron task not found: missing-id')
await rejects('cron_panel_logs 拒绝系统条目', () => logsDef.execute({ id: 'sys-0' }), 'managed cron task not found: sys-0')
await rejects('cron_panel_logs 非字符串 id 报错', () => logsDef.execute({ id: 123 }), 'id must be a string')
writeFileSync(aiLogFile, 'ERROR: something failed\n')
const logsErr = await logsDef.execute({ id: createdTool.task.id })
check('cron_panel_logs 失败日志 lastStatus=err', logsErr.lastStatus === 'err')


const updatedTool = await updateDef.execute({ id: createdTool.task.id, description: 'AI updated', expr: '15 8 * * 1-5', command: 'echo changed', enabled: false })
check('cron_panel_update 返回更新结果', updatedTool.ok === true && updatedTool.task.id === createdTool.task.id && updatedTool.task.description === 'AI updated' && updatedTool.task.expr === '15 8 * * 1-5' && updatedTool.task.command === 'echo changed' && updatedTool.task.enabled === false)
check('cron_panel_update 写入一次', toolRunner.writes().length === 2)
check('cron_panel_create/update 也返回 nextRuns', Array.isArray(createdTool.task.nextRuns) && createdTool.task.nextRuns.length === 3 && Array.isArray(updatedTool.task.nextRuns) && updatedTool.task.nextRuns.length === 3)
const toolList2 = await listDef.execute({ includeSystem: false })
const listedUpdated = toolList2.tasks[0]
check('cron_panel_update list 回读一致', listedUpdated?.description === 'AI updated' && listedUpdated.expr === '15 8 * * 1-5' && listedUpdated.command === 'echo changed' && listedUpdated.enabled === false)
check('cron_panel_update 禁用任务写 # 行', toolRunner.text.includes('# 15 8 * * 1-5 sh $HOME/.local/share/dsh-cron-run.sh '))

const partialTool = await updateDef.execute({ id: createdTool.task.id, description: 'only desc' })
check('cron_panel_update 仅改 description 保留其余字段', partialTool.task.description === 'only desc' && partialTool.task.expr === '15 8 * * 1-5' && partialTool.task.command === 'echo changed' && partialTool.task.enabled === false)
check('cron_panel_update 部分更新写入一次', toolRunner.writes().length === 3)

const toolTextBeforeInvalid = toolRunner.text
await rejects('cron_panel_update 拒绝非法表达式', () => updateDef.execute({ id: createdTool.task.id, expr: 'not-a-cron' }), 'invalid 5-field cron expression or empty command')
await rejects('cron_panel_update 拒绝空 command', () => updateDef.execute({ id: createdTool.task.id, command: '   ' }), 'invalid 5-field cron expression or empty command')
await rejects('cron_panel_update 非字符串 id 报错', () => updateDef.execute({ id: 123 }), 'id must be a string')
check('cron_panel_update 校验失败不写入', toolRunner.writes().length === 3 && toolRunner.text === toolTextBeforeInvalid)

await rejects('cron_panel_update 不存在 id 报错', () => updateDef.execute({ id: 'missing-id' }), 'managed cron task not found: missing-id')
await rejects('cron_panel_update 不允许改系统条目', () => updateDef.execute({ id: 'sys-0' }), 'managed cron task not found: sys-0')
await rejects('cron_panel_delete 不存在 id 报错', () => deleteDef.execute({ id: 'missing-id' }), 'managed cron task not found: missing-id')
check('查找失败不写入', toolRunner.writes().length === 3)

const deletedTool = await deleteDef.execute({ id: createdTool.task.id })
checkDeep('cron_panel_delete 返回删除确认', deletedTool, { ok: true, deleted: createdTool.task.id })
check('cron_panel_delete 写入一次', toolRunner.writes().length === 4)
const toolListAfterDelete = await listDef.execute({})
check('cron_panel_delete 后仅剩系统任务', toolListAfterDelete.managed === 0 && toolListAfterDelete.tasks.length === 1 && toolListAfterDelete.tasks[0].id === 'sys-0')
check('cron_panel_delete 后 crontab 无管理标记', !toolRunner.text.includes('dsh-cron:'))
await rejects('cron_panel_delete 重复删除报错', () => deleteDef.execute({ id: createdTool.task.id }), 'managed cron task not found')

harness.dispose()
check('registerCronTools disposer 释放 5 工具与 guidance', harness.counts.toolDisposers === 5 && harness.counts.sectionDisposers === 1)

const fallbackHarness = makeToolsHarness({ runner: makeFakeRunner(null) })
check('systemPrompt 无排序信息时 order 回退 2500', fallbackHarness.sections.length === 1 && fallbackHarness.sections[0].order === 2500)
const noPromptHarness = makeToolsHarness({ runner: makeFakeRunner(null), systemPrompt: false })
check('无 systemPrompt 仍注册 5 个工具', noPromptHarness.registered.length === 5 && noPromptHarness.sections.length === 0)
const noToolsHarness = makeToolsHarness({ runner: makeFakeRunner(null), tools: false })
check('无 tools 服务时安全跳过', noToolsHarness.registered.length === 0 && typeof noToolsHarness.dispose === 'function')

finish('integration')
