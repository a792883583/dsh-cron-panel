import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { check, checkDeep, rejects, throws, assertTestHome, finish, makeFakeRunner } from './helpers.mjs'

const home = assertTestHome()
if (!process.argv[2]) throw new Error('internal bundle path argument missing')
const m = await import(pathToFileURL(process.argv[2]).href)

const pad = (n) => String(n).padStart(2, '0')
const fmt = (date) => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
const run = (expr, from, count) => {
  const result = m.nextRuns(expr, from, count)
  return result.ok ? result.next.map(fmt) : null
}
const values = (field) => [...(field?.values ?? [])].sort((a, b) => a - b)

// ---------------- cron-next ----------------
console.log('\n[unit] cron-next')
const parsed = m.parseCronExpr('*/15 1-3 5,10 6 7')
check('parseCronExpr 接受 5 字段表达式', parsed !== null)
checkDeep('minute 步进 */15', values(parsed?.minute), [0, 15, 30, 45])
checkDeep('hour 范围 1-3', values(parsed?.hour), [1, 2, 3])
checkDeep('day 列表 5,10', values(parsed?.day), [5, 10])
checkDeep('month 单值 6', values(parsed?.month), [6])
checkDeep('week 7 归一化为周日 0', values(parsed?.week), [0])
check('以 * 开头的字段 star=true', parsed?.minute.star === true)
check('非通配字段 star=false', parsed?.hour.star === false)
check('周字段 7 归一化后 star=false', parsed?.week.star === false)
const rangeStep = m.parseCronExpr('10-20/3 * * * *')
checkDeep('范围步进 10-20/3', values(rangeStep?.minute), [10, 13, 16, 19])
check('解析忽略首尾空白', m.parseCronExpr('  0\t9 * * *  ') !== null)
check('parseCronExpr 空值返回 null', m.parseCronExpr('') === null)

const invalidExprs = ['   ', '* * * *', '* * * * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 0 *', '* * * 13 *', '* * * * 8', '*/0 * * * *', '5-1 * * * *', '1,,2 * * * *', 'abc * * * *', '*/5/2 * * * *', '1-2-3 * * * *']
for (const expr of invalidExprs) {
  check('parseCronExpr 拒绝 ' + JSON.stringify(expr), m.parseCronExpr(expr) === null)
}

checkDeep('nextRuns 从下一分钟开始（忽略当前秒）', run('* * * * *', new Date(2025, 0, 1, 0, 0, 30), 3), ['2025-01-01 00:01', '2025-01-01 00:02', '2025-01-01 00:03'])
checkDeep('nextRuns 整分钟起算仍跳过当前分钟', run('* * * * *', new Date(2025, 0, 1, 0, 0, 0), 2), ['2025-01-01 00:01', '2025-01-01 00:02'])
checkDeep('nextRuns 秒/毫秒归零', run('* * * * *', new Date(2025, 0, 1, 0, 0, 59, 999), 1), ['2025-01-01 00:01'])
checkDeep('nextRuns 跨日', run('* * * * *', new Date(2025, 0, 1, 23, 59, 59), 1), ['2025-01-02 00:00'])
checkDeep('nextRuns 跨年', run('0 0 1 1 *', new Date(2024, 11, 31, 23, 59), 1), ['2025-01-01 00:00'])
checkDeep('nextRuns 每日固定时刻严格晚于 from', run('0 12 * * *', new Date(2025, 0, 1, 12, 0, 0), 1), ['2025-01-02 12:00'])
checkDeep('nextRuns 每日固定时刻同日命中', run('0 12 * * *', new Date(2025, 0, 1, 11, 59, 59), 1), ['2025-01-01 12:00'])
checkDeep('nextRuns 每周三', run('30 13 * * 3', new Date(2025, 0, 1, 12, 0), 2), ['2025-01-01 13:30', '2025-01-08 13:30'])
checkDeep('nextRuns 每周一', run('0 0 * * 1', new Date(2025, 0, 1, 0, 0), 2), ['2025-01-06 00:00', '2025-01-13 00:00'])
checkDeep('nextRuns 周字段 7 等同周日', run('0 8 * * 7', new Date(2025, 0, 1, 0, 0), 2), ['2025-01-05 08:00', '2025-01-12 08:00'])
checkDeep('nextRuns 每月 1 号', run('0 0 1 * *', new Date(2025, 0, 15, 0, 0), 2), ['2025-02-01 00:00', '2025-03-01 00:00'])
checkDeep('nextRuns 月份限制', run('0 0 1 6 *', new Date(2025, 0, 1, 0, 0), 2), ['2025-06-01 00:00', '2026-06-01 00:00'])
checkDeep('nextRuns 日与周都受限取 OR', run('0 0 1 * 1', new Date(2025, 0, 2, 0, 0), 5), ['2025-01-06 00:00', '2025-01-13 00:00', '2025-01-20 00:00', '2025-01-27 00:00', '2025-02-01 00:00'])
checkDeep('nextRuns 日通配时仅按周', run('0 0 * * 1', new Date(2025, 0, 1, 0, 0), 2), ['2025-01-06 00:00', '2025-01-13 00:00'])
checkDeep('nextRuns 范围+步长', run('*/15 10-11 * * *', new Date(2025, 0, 1, 10, 7), 5), ['2025-01-01 10:15', '2025-01-01 10:30', '2025-01-01 10:45', '2025-01-01 11:00', '2025-01-01 11:15'])
checkDeep('nextRuns 列表', run('0,30 * * * *', new Date(2025, 0, 1, 10, 29), 3), ['2025-01-01 10:30', '2025-01-01 11:00', '2025-01-01 11:30'])
checkDeep('nextRuns 闰日', run('0 0 29 2 *', new Date(2023, 0, 1), 2), ['2024-02-29 00:00', '2028-02-29 00:00'])
const impossible = m.nextRuns('0 0 31 2 *', new Date(2025, 0, 1), 1)
check('nextRuns 永不命中返回 ok 且空数组', impossible.ok === true && impossible.next.length === 0)

const clamp = (count) => {
  const result = m.nextRuns('* * * * *', new Date(2025, 0, 1), count)
  return result.ok ? result.next.length : -1
}
check('nextRuns count 0 下限为 1', clamp(0) === 1)
check('nextRuns count 负数下限为 1', clamp(-3) === 1)
check('nextRuns count 100 上限 50', clamp(100) === 50)
const defaultCount = m.nextRuns('* * * * *', new Date(2025, 0, 1))
check('nextRuns 默认返回 5 个', defaultCount.ok === true && defaultCount.next.length === 5)
const invalidNext = m.nextRuns('not a cron', new Date(2025, 0, 1))
check('nextRuns 非法表达式返回 ok:false', invalidNext.ok === false && invalidNext.error === 'invalid cron expression')
const source = new Date(2025, 0, 1, 0, 0, 30)
const sourceTime = source.getTime()
const precise = m.nextRuns('* * * * *', source, 2)
check('nextRuns 不修改入参 Date', source.getTime() === sourceTime)
check('nextRuns 结果秒/毫秒为 0', precise.ok === true && precise.next.every((d) => d.getSeconds() === 0 && d.getMilliseconds() === 0))

// ---------------- nl-cron ----------------
console.log('\n[unit] nl-cron')
const nlCases = [
  ['每分钟', '*/1 * * * *'],
  ['每5分钟', '*/5 * * * *'],
  ['每 10 分钟清理日志', '*/10 * * * *'],
  ['每2小时', '0 */2 * * *'],
  ['每小时', '0 * * * *'],
  ['每天', '0 0 * * *'],
  ['每天上午9点', '0 9 * * *'],
  ['每天下午3点半', '30 15 * * *'],
  ['每天晚上8点', '0 20 * * *'],
  ['每天 21:30', '30 21 * * *'],
  ['每天早上7点15分', '15 7 * * *'],
  ['每周一', '0 0 * * 1'],
  ['每周三下午1点半提醒我写周报', '30 13 * * 3'],
  ['每周日', '0 0 * * 0'],
  ['每周天', '0 0 * * 0'],
  ['每周末上午10点', '0 10 * * 0,6'],
  ['每月1号上午8点', '0 8 1 * *'],
  ['every 5 minutes', '*/5 * * * *'],
  ['every minute', '*/1 * * * *'],
  ['every 2 hours', '0 */2 * * *'],
  ['every hour', '0 * * * *'],
  ['every day at 9am', '0 9 * * *'],
  ['every monday at 9:30am', '30 9 * * 1'],
  ['every friday at 5pm', '0 17 * * 5'],
  ['every sunday', '0 0 * * 0'],
  ['every weekend at 8am', '0 8 * * 0,6'],
  ['every day', '0 0 * * *'],
]
for (const [input, expected] of nlCases) {
  checkDeep('parseNaturalLanguage ' + JSON.stringify(input), m.parseNaturalLanguage(input), expected)
}
check('自然语言解析产物均满足 parseCronExpr', nlCases.every(([, expr]) => m.parseCronExpr(expr) !== null))

const nlInvalid = ['', '   ', '随便说点什么', '每60分钟', '每0分钟', '每24小时', '每99分钟', 'every 0 minutes', 'every 24 hours', 'every 60 minutes', 'no schedule here']
for (const input of nlInvalid) {
  check('parseNaturalLanguage 返回 null ' + JSON.stringify(input), m.parseNaturalLanguage(input) === null)
}

const taskCases = [
  ['每周三下午1点半提醒我写周报', '提醒我写周报'],
  ['每天上午9点运行备份', '运行备份'],
  ['每天早上7点15分同步数据', '同步数据'],
  ['每月1号上午8点检查账单', '检查账单'],
  ['每5分钟检查服务状态', '检查服务状态'],
  ['every day at 9am run backup', 'run backup'],
  ['每天9:00 读书', '读书'],
  ['every monday at 9am standup', 'standup'],
  ['每天上午9点运行备份。', '运行备份'],
  ['每周三下午1点半', null],
  ['每天', null],
  ['', null],
  ['每天！', null],
]
for (const [input, expected] of taskCases) {
  checkDeep('parseNaturalLanguageTask ' + JSON.stringify(input), m.parseNaturalLanguageTask(input), expected)
}

// ---------------- nl-llm ----------------
console.log('\n[unit] nl-llm')
const chunksOf = async function* (chunks) {
  for (const chunk of chunks) yield chunk
}
const makeLlm = (chunks, calls) => ({
  stream(options) {
    if (calls !== undefined) calls.push(options)
    return chunksOf(chunks)
  },
})

const llmCalls = []
const llmResult = await m.parseWithLlm(
  makeLlm([{ type: 'text-delta', text: '{"expr":"0 9 * * *","task":"喝水"}' }], llmCalls),
  ' 每天9点喝水 ',
  { provider: 'p1', model: 'm1' },
)
checkDeep('parseWithLlm 解析 text-delta JSON', llmResult, { expr: '0 9 * * *', task: '喝水' })
const llmOptions = llmCalls[0]
check('parseWithLlm 传递 provider/model', llmOptions?.provider === 'p1' && llmOptions?.model === 'm1')
check('parseWithLlm 未指定 reasoningEffort 时不传', llmOptions !== undefined && !('reasoningEffort' in llmOptions))
const llmMessage = llmOptions?.messages?.[0]
check('parseWithLlm messages 使用结构化 ContentBlock', Array.isArray(llmMessage?.content) && llmMessage.content[0]?.type === 'text' && llmMessage.content[0]?.text === '每天9点喝水')
check('parseWithLlm message source 标明插件', llmMessage?.source?.kind === 'plugin' && llmMessage.source.plugin === 'dsh-cron-panel')
check('parseWithLlm temperature=0 且带 AbortSignal', llmOptions?.temperature === 0 && llmOptions?.signal instanceof AbortSignal)
check('parseWithLlm system 提示包含 cron 约束', typeof llmOptions?.system === 'string' && llmOptions.system.includes('5-field cron'))

const llmCalls2 = []
const effortResult = await m.parseWithLlm(
  makeLlm([{ type: 'text-delta', text: '{"expr":"0 9 * * *","task":null}' }], llmCalls2),
  'x',
  { provider: 'p1', model: 'm1', reasoningEffort: 'high' },
)
checkDeep('parseWithLlm task 为 null', effortResult, { expr: '0 9 * * *', task: null })
check('parseWithLlm 透传 reasoningEffort', llmCalls2[0]?.reasoningEffort === 'high')

const fencedChunks = [{ type: 'text-delta', text: '说明\n' + '```json\n{"expr":"30 13 * * 3","task":"写周报"}\n```\n完' }]
const fencedResult = await m.parseWithLlm(makeLlm(fencedChunks), 'x', { provider: 'p', model: 'm' })
checkDeep('parseWithLlm 容忍代码块与前后说明', fencedResult, { expr: '30 13 * * 3', task: '写周报' })

const reasoningResult = await m.parseWithLlm(
  makeLlm([{ type: 'block-end', block: { type: 'reasoning', text: 'thinking {"expr":"*/5 * * * *","task":"检查"}' } }]),
  'x',
  { provider: 'p', model: 'm' },
)
checkDeep('parseWithLlm 正文为空时用 reasoning 兜底', reasoningResult, { expr: '*/5 * * * *', task: '检查' })

const bodyWins = await m.parseWithLlm(
  makeLlm([
    { type: 'text-delta', text: '{"expr":"0 1 * * *","task":"text"}' },
    { type: 'block-end', block: { type: 'reasoning', text: '{"expr":"0 2 * * *","task":"reasoning"}' } },
  ]),
  'x',
  { provider: 'p', model: 'm' },
)
checkDeep('parseWithLlm 正文优先于 reasoning', bodyWins, { expr: '0 1 * * *', task: 'text' })

check('parseWithLlm llm=null 返回 null', (await m.parseWithLlm(null, 'x', { provider: 'p', model: 'm' })) === null)
check('parseWithLlm 空文本返回 null', (await m.parseWithLlm(makeLlm([]), '   ', { provider: 'p', model: 'm' })) === null)
check('parseWithLlm 无 stream 方法返回 null', (await m.parseWithLlm({}, 'x', { provider: 'p', model: 'm' })) === null)
check('parseWithLlm 非法 JSON 返回 null', (await m.parseWithLlm(makeLlm([{ type: 'text-delta', text: 'not json' }]), 'x', { provider: 'p', model: 'm' })) === null)
check('parseWithLlm 非法 expr 形状返回 null', (await m.parseWithLlm(makeLlm([{ type: 'text-delta', text: '{"expr":"every day","task":"x"}' }]), 'x', { provider: 'p', model: 'm' })) === null)
check('parseWithLlm 非字符串 expr 返回 null', (await m.parseWithLlm(makeLlm([{ type: 'text-delta', text: '{"expr":5,"task":"x"}' }]), 'x', { provider: 'p', model: 'm' })) === null)
const blankTask = await m.parseWithLlm(makeLlm([{ type: 'text-delta', text: '{"expr":"0 9 * * *","task":"   "}' }]), 'x', { provider: 'p', model: 'm' })
checkDeep('parseWithLlm 空白 task 规范为 null', blankTask, { expr: '0 9 * * *', task: null })
check('parseWithLlm stream 同步抛错返回 null', (await m.parseWithLlm({ stream() { throw new Error('boom') } }, 'x', { provider: 'p', model: 'm' })) === null)
const brokenStream = {
  stream() {
    return (async function* () {
      yield { type: 'text-delta', text: '{"expr":' }
      throw new Error('boom')
    })()
  },
}
check('parseWithLlm 流中途抛错返回 null', (await m.parseWithLlm(brokenStream, 'x', { provider: 'p', model: 'm' })) === null)

// ---------------- cron-service: 解析 / 操作 / runner 包装 ----------------
console.log('\n[unit] cron-service')
const sample = [
  '# harmless comment',
  'SHELL=/bin/bash',
  '0 3 * * * /bin/backup.sh',
  '# 30 4 * * * /bin/disabled.sh',
  '# dsh-cron:abc123:备份: 每天',
  '15 2 * * * echo old',
  '# dsh-cron:def456:disabled task',
  '# 0 1 * * * echo no',
  '# dsh-cron:orphan:no schedule',
  '',
  '# dsh-cron:xyz:bad schedule',
  'only three fields',
].join('\n') + '\n'
const view = m.parseCrontab(sample)
checkDeep('parseCrontab 原始行完整保留', view.raw, sample.split('\n'))
checkDeep('parseCrontab 找到 4 条有效条目', view.entries.map((entry) => entry.id), ['sys-2', 'sys-3', 'abc123', 'def456'])
const sys2 = view.entries.find((entry) => entry.id === 'sys-2')
const sys3 = view.entries.find((entry) => entry.id === 'sys-3')
const abc = view.entries.find((entry) => entry.id === 'abc123')
const def = view.entries.find((entry) => entry.id === 'def456')
check('系统条目字段', sys2?.managed === false && sys2.expr === '0 3 * * *' && sys2.command === '/bin/backup.sh' && sys2.enabled === true && sys2.description === '')
checkDeep('系统条目行号', sys2?.lines, [2])
check('禁用系统条目 enabled=false', sys3?.managed === false && sys3?.enabled === false && sys3?.expr === '30 4 * * *' && sys3?.command === '/bin/disabled.sh')
checkDeep('禁用系统条目行号', sys3?.lines, [3])
check('管理条目字段', abc?.managed === true && abc?.description === '备份: 每天' && abc?.expr === '15 2 * * *' && abc?.command === 'echo old' && abc?.enabled === true)
checkDeep('管理条目行号（标记行+调度行）', abc?.lines, [4, 5])
check('管理条目默认无通知无重试', abc?.notify === null && abc?.retries === 0 && abc?.retryDelaySec === 0)
check('禁用管理条目 enabled=false', def?.managed === true && def?.enabled === false && def?.expr === '0 1 * * *' && def?.command === 'echo no')
checkDeep('禁用管理条目行号', def?.lines, [6, 7])
check('孤立标记与无效调度行不产生条目', !view.entries.some((entry) => entry.id === 'orphan' || entry.id === 'xyz'))
checkDeep('parseCrontab 空文本', m.parseCrontab(''), { entries: [], raw: [''] })

const wrappedForParse = m.withRunner('echo wrapped', { notify: { platform: 'wecom', target: 'room:1' }, description: 'wrap desc', retries: 2, retryDelaySec: 45 })
const wrappedText = '# dsh-cron:wrapped1:wrap desc\n0 1 * * * ' + m.withLogRedirect(wrappedForParse, 'wrapped1') + '\n'
const wrappedEntry = m.parseCrontab(wrappedText).entries[0]
check('parseCrontab 剥离 runner 与日志重定向', wrappedEntry?.command === 'echo wrapped' && wrappedEntry?.id === 'wrapped1' && wrappedEntry?.enabled === true)
checkDeep('parseCrontab 还原 notify/retries/delay', { notify: wrappedEntry?.notify, retries: wrappedEntry?.retries, retryDelaySec: wrappedEntry?.retryDelaySec }, { notify: { platform: 'wecom', target: 'room:1' }, retries: 2, retryDelaySec: 45 })

const legacyDsn = Buffer.from('wecom|group:9|legacy').toString('base64')
const legacyCmd = 'echo legacy; __dsn=\'' + legacyDsn + '\'; ec=$?; sh $HOME/.local/share/dsh-cron-notify.sh "$__dsn" "$ec"'
const legacyStripped = m.stripNotify(legacyCmd)
check('stripNotify 剥离旧格式通知段', legacyStripped.command === 'echo legacy')
checkDeep('stripNotify 解码旧格式通知配置', legacyStripped.notify, { platform: 'wecom', target: 'group:9' })
checkDeep('stripRunner 兼容旧格式', m.stripRunner(legacyCmd), { command: 'echo legacy', notify: { platform: 'wecom', target: 'group:9' }, retries: 0, retryDelaySec: 0 })
checkDeep('stripNotify 无通知段原样返回', m.stripNotify('echo plain'), { command: 'echo plain', notify: null })

checkDeep('stripRunner 普通命令原样返回', m.stripRunner('  echo plain  '), { command: 'echo plain', notify: null, retries: 0, retryDelaySec: 0 })
const wrapped = m.withRunner('echo hi', { notify: { platform: 'wecom', target: 'group:1' }, description: 'test desc', retries: 2, retryDelaySec: 30 })
check('withRunner 产出统一 runner 格式', wrapped.startsWith("sh $HOME/.local/share/dsh-cron-run.sh '") && wrapped.endsWith("'"))
check('withRunner 对命令做 base64', wrapped.includes(Buffer.from('echo hi').toString('base64')))
checkDeep('stripRunner 还原 runner 配置', m.stripRunner(wrapped), { command: 'echo hi', notify: { platform: 'wecom', target: 'group:1' }, retries: 2, retryDelaySec: 30 })
check('withRunner 幂等', m.withRunner(wrapped, { notify: null, description: '', retries: 0, retryDelaySec: 60 }) === wrapped)
checkDeep('runner 无通知时 dsn=-', m.stripRunner(m.withRunner('echo x', { notify: null, description: '', retries: 0, retryDelaySec: 60 })), { command: 'echo x', notify: null, retries: 0, retryDelaySec: 60 })
checkDeep('withRunner 钳制 retries 下限与 delay 默认值', m.stripRunner(m.withRunner('x', { notify: null, description: '', retries: -5, retryDelaySec: 0 })), { command: 'x', notify: null, retries: 0, retryDelaySec: 60 })
checkDeep('withRunner 钳制上限', m.stripRunner(m.withRunner('x', { notify: null, description: '', retries: 1000, retryDelaySec: 100000 })), { command: 'x', notify: null, retries: 99, retryDelaySec: 86400 })
const redirected = m.withLogRedirect(wrapped, 'id9')
check('withLogRedirect 追加隔离 HOME 下的日志路径', redirected.startsWith(wrapped + ' >> ') && redirected.endsWith('dsh-cron-id9.log 2>&1') && redirected.includes(join(home, 'Library', 'Logs')))
check('withLogRedirect 幂等', m.withLogRedirect(redirected, 'id9') === redirected)
checkDeep('stripRunner 同时剥离日志重定向与 runner', m.stripRunner(redirected), { command: 'echo hi', notify: { platform: 'wecom', target: 'group:1' }, retries: 2, retryDelaySec: 30 })
check('stripRunner 剥离旧式日志后缀', m.stripRunner('echo hi >> /tmp/dsh-cron-abc.log 2>&1').command === 'echo hi')
check('stripRunner 不误伤畸形 runner 命令', m.stripRunner("sh $HOME/.local/share/dsh-cron-run.sh 'abc'").command === "sh $HOME/.local/share/dsh-cron-run.sh 'abc'")

const emptyView = { entries: [], raw: [] }
const created = m.applyOperation(emptyView, { kind: 'create', id: 'fixed1', description: 'hello', expr: '0 5 * * *', command: 'echo hi', enabled: true })
checkDeep('applyOperation create 写入标记行与调度行', created, '# dsh-cron:fixed1:hello\n0 5 * * * echo hi\n')
const createdEntry = m.parseCrontab(created).entries[0]
check('create 结果可被 parseCrontab 读回', createdEntry?.id === 'fixed1' && createdEntry?.description === 'hello' && createdEntry?.command === 'echo hi')
const disabledCreate = m.applyOperation(emptyView, { kind: 'create', id: 'fixed2', description: 'off', expr: '1 2 * * *', command: 'echo off', enabled: false })
check('create 禁用条目带 # 前缀', disabledCreate.includes('# dsh-cron:fixed2:off\n# 1 2 * * * echo off\n'))
check('禁用条目回读 enabled=false', m.parseCrontab(disabledCreate).entries[0]?.enabled === false)
const autoCreate = m.applyOperation(emptyView, { kind: 'create', description: 'auto', expr: '0 0 * * *', command: 'echo auto', enabled: true })
const autoEntry = m.parseCrontab(autoCreate).entries[0]
check('create 省略 id 自动生成合法 id', typeof autoEntry?.id === 'string' && /^[a-z0-9]+$/.test(autoEntry.id))

const existingView = m.parseCrontab('SHELL=/bin/bash\n0 0 * * * echo old\n')
const appended = m.applyOperation(existingView, { kind: 'create', id: 'new1', description: 'new', expr: '5 4 * * *', command: 'echo new', enabled: true })
check('create 保留已有行', appended.startsWith('SHELL=/bin/bash\n0 0 * * * echo old\n'))
check('create 与旧内容以空行分隔', appended.includes('echo old\n\n# dsh-cron:new1:new\n5 4 * * * echo new\n'))
const appendedView = m.parseCrontab(appended)
check('create 后原系统条目仍在', appendedView.entries.length === 2 && appendedView.entries.some((entry) => entry.id === 'sys-1'))

const managedView = m.parseCrontab('# dsh-cron:u1:old\n0 1 * * * echo old\n')
const managedEntry = managedView.entries[0]
const updatedText = m.applyOperation(managedView, { kind: 'update', entry: managedEntry, description: 'new desc', expr: '30 6 * * *', command: 'echo new', enabled: false })
const updatedEntry = m.parseCrontab(updatedText).entries[0]
check('update managed 更新全部字段', updatedEntry?.description === 'new desc' && updatedEntry.expr === '30 6 * * *' && updatedEntry.command === 'echo new' && updatedEntry.enabled === false)
check('update managed 保留 id 与行号', updatedEntry?.id === 'u1' && updatedEntry?.lines.join(',') === '0,1')
check('update managed 不残留重复条目', m.parseCrontab(updatedText).entries.length === 1)
const sysView = m.parseCrontab('0 0 * * * echo old\n')
const sysUpdated = m.applyOperation(sysView, { kind: 'update', entry: sysView.entries[0], description: 'ignored', expr: '0 3 * * *', command: 'echo new', enabled: true })
check('update system 仅替换调度行', sysUpdated.trimEnd() === '0 3 * * * echo new' && m.parseCrontab(sysUpdated).entries.length === 1 && m.parseCrontab(sysUpdated).entries[0]?.managed === false)
throws('update 行号不存在时抛出', () => m.applyOperation(managedView, { kind: 'update', entry: { ...managedEntry, lines: [99, 100] }, description: 'x', expr: '0 0 * * *', command: 'echo x', enabled: true }), '目标行不存在')

const rmView = m.parseCrontab('# head\n# dsh-cron:r1:desc\n0 1 * * * echo x\n# tail\n')
const removedText = m.applyOperation(rmView, { kind: 'remove', entry: rmView.entries[0] })
check('remove managed 删除标记行与调度行', !removedText.includes('dsh-cron:r1') && !removedText.includes('echo x'))
check('remove managed 保留周围注释', removedText.includes('# head') && removedText.includes('# tail'))
check('remove 后无条目残留', m.parseCrontab(removedText).entries.length === 0)
const twoSys = m.parseCrontab('0 1 * * * echo a\n0 2 * * * echo b\n')
const afterRemove = m.parseCrontab(m.applyOperation(twoSys, { kind: 'remove', entry: twoSys.entries[0] }))
check('remove system 只删除目标任务', afterRemove.entries.length === 1 && afterRemove.entries[0]?.command === 'echo b')
throws('remove 行号不存在时抛出', () => m.applyOperation(twoSys, { kind: 'remove', entry: { ...twoSys.entries[0], lines: [99] } }), '目标行不存在')

// ---------------- readCrontab / writeCrontab ----------------
const noCron = makeFakeRunner(null)
checkDeep('readCrontab 无 crontab 返回空视图', await m.readCrontab(noCron), { entries: [], raw: [] })
await rejects('readCrontab 其他错误时抛出', () => m.readCrontab(makeFakeRunner(null, { failRead: 'crontab: permission denied' })), 'permission denied')
const readText = '0 0 * * * echo x\n'
const readView = await m.readCrontab(makeFakeRunner(readText))
check('readCrontab 正常解析输出', readView.entries.length === 1 && readView.entries[0]?.command === 'echo x')

const writer = makeFakeRunner(null)
await m.writeCrontab(writer, '0 0 * * * echo a\n')
check('writeCrontab 写回 runner', writer.text === '0 0 * * * echo a\n')
check('writeCrontab 通过 stdin 传整表', writer.writes().length === 1 && writer.writes()[0]?.stdin === '0 0 * * * echo a\n')
await m.writeCrontab(writer, '0 1 * * * echo b\n')
const backupDir = join(home, '.local', 'share', 'dsh-cron-backups')
const backups = existsSync(backupDir) ? readdirSync(backupDir).filter((name) => name.startsWith('crontab-')) : []
const latestBackup = backups.length > 0 ? join(backupDir, backups.sort().at(-1)) : ''
check('writeCrontab 第二次写入生效', writer.text === '0 1 * * * echo b\n')
check('writeCrontab 写前备份当前内容', latestBackup !== '' && readFileSync(latestBackup, 'utf8') === '0 0 * * * echo a\n')
await rejects('writeCrontab 写入失败时抛出', () => m.writeCrontab(makeFakeRunner(null, { failWrite: 'disk full' }), '0 0 * * * echo x\n'), 'disk full')

finish('unit')
