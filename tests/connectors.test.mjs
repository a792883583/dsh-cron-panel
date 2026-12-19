// 原生连接器通知：状态探测、参数组装、CLI 结果解析、宿主分发与本机通知桥。
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { check, checkDeep, assertTestHome, finish } from './helpers.mjs'

const home = assertTestHome()
if (!process.argv[2]) throw new Error('internal bundle path argument missing')
const m = await import(pathToFileURL(process.argv[2]).href)

// ---------- 状态探测 ----------
const noService = m.listNativeConnectors({ get: () => undefined })
check('无 connectorAccounts 服务时 3 个连接器均为 missing', noService.length === 3 && noService.every((item) => item.state === 'missing'))

let refreshCount = 0
const accounts = {
  '@deepseek-ai/dsh-feishu': { refresh() { refreshCount += 1 }, entry: () => ({ display: { phase: 'connected', status: '已连接' } }) },
  '@deepseek-ai/dsh-wecom': { entry: () => ({ display: { phase: 'checking', status: '检查中' } }) },
}
const fakeCtx = { get: (name) => name === 'connectorAccounts' ? { account: (key) => accounts[key] } : undefined }
const listed = m.listNativeConnectors(fakeCtx, { refresh: true })
check('刷新时触发官方账号检查', refreshCount === 1)
checkDeep('已连接/检查中/未注册映射', listed.map((item) => item.state), ['connected', 'checking', 'missing'])
check('保留官方状态文本', listed[0].status === '已连接' && listed[1].status === '检查中')
check('返回界面 i18n key', listed[0].labelKey === 'connector.feishu' && listed[2].labelKey === 'connector.dingtalk')
const throwingCtx = { get: () => ({ account: () => { throw new Error('not registered') } }) }
check('account 抛错按 missing 处理', m.listNativeConnectors(throwingCtx).every((item) => item.state === 'missing'))

// ---------- CLI 输出判定 ----------
check('退出码 0 且 ok=true 成功', m.interpretCliOutcome(0, '{"ok":true}', '', null).ok === true)
check('退出码 0 但 errcode 非 0 判失败', m.interpretCliOutcome(0, '{"errcode":93000,"errmsg":"no session"}', '', null).detail.includes('no session'))
check('退出码 0 但 success=false 判失败', m.interpretCliOutcome(0, '{"success":false,"message":"bad chat"}', '', null).ok === false)
check('退出码非 0 判失败并带 stderr', m.interpretCliOutcome(1, '', 'auth expired', null).detail.includes('auth expired'))
check('超时判失败', m.interpretCliOutcome(null, '', '', 'CLI 执行超时').detail === 'CLI 执行超时')
check('纯文本正常输出不误判', m.interpretCliOutcome(0, 'sent!', '', null).ok === true)

// ---------- 通知正文 / 网关分发 ----------
check('通知正文含描述与退出码', (() => { const text = m.buildConnectorMessage({ platform: 'dsh-feishu', target: 'oc_1', description: '每日备份', exitCode: 0 }); return text.includes('每日备份') && text.includes('退出码：0') })())
check('空描述使用占位文案', m.buildConnectorMessage({ platform: 'dsh-wecom', target: 'u1', description: '', exitCode: 2 }).includes('（未填写描述）'))
check('通知正文附最近输出', m.buildConnectorMessage({ platform: 'dsh-feishu', target: 'oc_1', description: '每日备份', exitCode: 1 }, 'FAILED token expired').includes('最近输出：\nFAILED token expired'))

// ---------- 任务日志摘要 ----------
const logDir = join(home, 'Library', 'Logs')
mkdirSync(logDir, { recursive: true })
writeFileSync(join(logDir, 'dsh-cron-tailtest.log'), 'old-one\nold-two\n\u001b[31mFAILED token expired\u001b[0m\nlast line\n' + 'x'.repeat(500) + '\n')
const excerpt = m.readLogExcerpt('tailtest')
check('日志摘要取最后 3 行并剥离 ANSI 颜色码', excerpt.includes('FAILED token expired') && excerpt.includes('last line') && !excerpt.includes('old-one') && !excerpt.includes('\u001b'))
check('日志摘要截断超长行', excerpt.split('\n').pop().endsWith('…'))
check('日志摘要非法 id / 缺失 / 不存在均返回空串', m.readLogExcerpt('../x') === '' && m.readLogExcerpt(undefined) === '' && m.readLogExcerpt('missing-file') === '')
writeFileSync(join(logDir, 'dsh-cron-biglog.log'), 'prefix-gone\n' + 'a\n'.repeat(3000) + 'tail marker\n')
check('大日志仅读末尾 4KB 且能取到尾部行', (() => { const text = m.readLogExcerpt('biglog'); return text.includes('tail marker') && !text.includes('prefix-gone') && text.split('\n').length <= 3 })())
let pushed = null
const gwCtx = { get: (name) => name === 'messageGateway' ? { push: async (platform, target, message, opts) => { pushed = { platform, target, message, opts }; return { ok: true, detail: 'ok' } } } : undefined }
const gwResult = await m.dispatchNotification(gwCtx, { platform: 'telegram', target: '123', description: '日报', exitCode: 0 })
check('非 dsh-* 走 messageGateway 宿主服务', gwResult.ok === true && pushed?.platform === 'telegram' && pushed?.opts?.title === 'cron 任务完成' && pushed?.message.includes('日报') && pushed.message.includes('退出码: 0'))
const gwWithLog = await m.dispatchNotification(gwCtx, { platform: 'telegram', target: '123', description: '日报', exitCode: 1, taskId: 'tailtest' })
check('网关通知附带任务日志摘要', gwWithLog.ok === true && pushed.message.includes('最近输出：') && pushed.message.includes('FAILED token expired'))
const noGw = await m.dispatchNotification({ get: () => undefined }, { platform: 'discord', target: 'c', description: 'x', exitCode: 1 })
check('message-gateway 不可用时给出明确失败', noGw.ok === false && noGw.detail.includes('message-gateway'))
const unknownConnector = await m.dispatchNotification(gwCtx, { platform: 'dsh-unknown', target: 'x', description: 'x', exitCode: 0 })
check('未知 dsh-* 平台判失败', unknownConnector.ok === false && unknownConnector.detail.includes('未知'))

// ---------- 假连接器 CLI：验证可执行文件解析与 argv ----------
const profileModules = join(home, '.dsh', 'profiles', 'web', 'node_modules')
const feishuDir = join(profileModules, '@deepseek-ai', 'dsh-feishu')
mkdirSync(feishuDir, { recursive: true })
writeFileSync(join(feishuDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-feishu', version: '0.0.0-test' }))
const larkDir = join(profileModules, '@larksuite', 'cli')
mkdirSync(join(larkDir, 'bin'), { recursive: true })
writeFileSync(join(larkDir, 'package.json'), JSON.stringify({ name: '@larksuite/cli', version: '0.0.0-test' }))
writeFileSync(join(larkDir, 'bin', 'lark-cli'), '#!/bin/bash\nprintf "%s\\n" "$@" > "$HOME/lark-args.txt"\necho \'{"ok":true}\'\n')
chmodSync(join(larkDir, 'bin', 'lark-cli'), 0o755)
const resolvedLark = m.resolveConnectorBinary('dsh-feishu')
check('从连接器包解析 lark-cli 可执行文件', typeof resolvedLark === 'string' && resolvedLark.endsWith(join('@larksuite', 'cli', 'bin', 'lark-cli')))
const connectedCtx = { get: (name) => name === 'connectorAccounts' ? { account: (key) => key === '@deepseek-ai/dsh-feishu' ? { entry: () => ({ display: { phase: 'connected', status: '已连接' } }) } : undefined } : undefined }
const sent = await m.sendNativeNotification(connectedCtx, 'dsh-feishu', 'oc_chat_1', 'hello world')
check('已连接连接器发送成功', sent.ok === true, sent.detail)
checkDeep('lark-cli 参数正确且含空格的文本保持单参数', existsSync(join(home, 'lark-args.txt')) ? readFileSync(join(home, 'lark-args.txt'), 'utf8').trimEnd().split('\n') : [], ['im', '+messages-send', '--chat-id', 'oc_chat_1', '--text', 'hello world'])

const disconnectedCtx = { get: (name) => name === 'connectorAccounts' ? { account: () => ({ entry: () => ({ display: { phase: 'disconnected', status: '未授权' } }) }) } : undefined }
const refused = await m.sendNativeNotification(disconnectedCtx, 'dsh-feishu', 'oc_chat_1', 'hi')
check('未连接连接器拒绝发送并返回官方状态文案', refused.ok === false && refused.detail.includes('未授权'))

// 企业微信：errCode 非 0 即使退出码 0 也判失败
const wecomDir = join(profileModules, '@deepseek-ai', 'dsh-wecom')
mkdirSync(wecomDir, { recursive: true })
writeFileSync(join(wecomDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-wecom', version: '0.0.0-test' }))
const wecomCliDir = join(profileModules, '@wecom', 'cli')
mkdirSync(wecomCliDir, { recursive: true })
writeFileSync(join(wecomCliDir, 'package.json'), JSON.stringify({ name: '@wecom/cli', version: '0.0.0-test' }))
const wecomPlatDir = join(profileModules, '@wecom', `cli-${process.platform}-${process.arch}`)
mkdirSync(join(wecomPlatDir, 'bin'), { recursive: true })
writeFileSync(join(wecomPlatDir, 'package.json'), JSON.stringify({ name: `@wecom/cli-${process.platform}-${process.arch}`, version: '0.0.0-test' }))
writeFileSync(join(wecomPlatDir, 'bin', 'wecom-cli'), '#!/bin/bash\nprintf "%s\\n" "$@" > "$HOME/wecom-args.txt"\necho \'{"errcode":93000,"errmsg":"no session"}\'\n')
chmodSync(join(wecomPlatDir, 'bin', 'wecom-cli'), 0o755)
const wecomCtx = { get: (name) => name === 'connectorAccounts' ? { account: (key) => key === '@deepseek-ai/dsh-wecom' ? { entry: () => ({ display: { phase: 'connected', status: '已连接' } }) } : undefined } : undefined }
const wecomRes = await m.sendNativeNotification(wecomCtx, 'dsh-wecom', 'u_1', '通知内容')
check('wecom-cli errcode 非 0 判失败', wecomRes.ok === false && wecomRes.detail.includes('no session'))
const wecomArgs = existsSync(join(home, 'wecom-args.txt')) ? readFileSync(join(home, 'wecom-args.txt'), 'utf8').trimEnd().split('\n') : []
check('wecom-cli 使用 aibot markdown 参数', wecomArgs[0] === 'message' && wecomArgs[1] === 'aibot' && wecomArgs[2] === 'send' && wecomArgs.includes('markdown') && wecomArgs.includes('{"content":"通知内容"}'))

// ---------- 本机通知桥 ----------
const decoded = m.decodeNotifyDsn(Buffer.from('dsh-feishu|oc_1|每日|备份').toString('base64'), '7')
checkDeep('DSN 解析：描述可含竖线、退出码来自 header', decoded, { platform: 'dsh-feishu', target: 'oc_1', description: '每日|备份', exitCode: 7 })
check('DSN 空/缺字段返回 null', m.decodeNotifyDsn('', '0') === null && m.decodeNotifyDsn(Buffer.from('only-one').toString('base64'), '0') === null)
const v2dsn = m.encodeRunnerDsn({ platform: 'dsh-feishu', target: 'oc_1', description: '每日|备份', taskId: 'job-1' })
checkDeep('v2 DSN 往返保留 taskId 与含竖线描述', m.decodeRunnerDsn(v2dsn), { platform: 'dsh-feishu', target: 'oc_1', description: '每日|备份', taskId: 'job-1' })
checkDeep('v2 DSN 接入通知桥解析出 taskId', m.decodeNotifyDsn(v2dsn, '5'), { platform: 'dsh-feishu', target: 'oc_1', description: '每日|备份', exitCode: 5, taskId: 'job-1' })
check('非法 taskId 编码时忽略，解码异常 JSON 返回 null', m.decodeRunnerDsn(m.encodeRunnerDsn({ platform: 'dsh-feishu', target: 'oc_1', description: 'x', taskId: '../bad' }))?.taskId === undefined && m.decodeRunnerDsn(Buffer.from('v2:{bad').toString('base64')) === null)
check('v2 缺 platform/target 返回 null；篡改 taskId 被丢弃', m.decodeRunnerDsn(Buffer.from('v2:{"p":"","t":"x","d":""}').toString('base64')) === null && m.decodeRunnerDsn(Buffer.from('v2:{"p":"dsh-feishu","t":"oc_1","d":"x","i":"../../evil"}').toString('base64'))?.taskId === undefined)

const calls = []
const stop = m.startNotifyBridge(async (request) => { calls.push(request); return { ok: true, detail: 'sent' } })
const envFile = join(home, '.local', 'share', 'dsh-cron-panel-bridge.env')
let envText = ''
for (let i = 0; i < 50 && envText === ''; i++) { if (existsSync(envFile)) envText = readFileSync(envFile, 'utf8'); else await new Promise((r) => setTimeout(r, 20)) }
const port = envText.match(/DSH_CRON_BRIDGE_PORT=(\d+)/)?.[1]
const token = envText.match(/DSH_CRON_BRIDGE_TOKEN='([0-9a-f]+)'/)?.[1]
check('通知桥写入端口与随机令牌', port !== undefined && token !== undefined && token.length >= 32)
const endpoint = `http://127.0.0.1:${port}/notify`
const valid = await fetch(endpoint, { method: 'POST', headers: { 'x-cron-token': token, 'x-cron-exit': '3', 'content-type': 'text/plain' }, body: Buffer.from('dsh-feishu|oc_1|每日备份').toString('base64') })
check('合法请求返回 200 并交给分发器', valid.status === 200 && (await valid.json()).ok === true)
checkDeep('分发器收到解码后的请求', calls[0], { platform: 'dsh-feishu', target: 'oc_1', description: '每日备份', exitCode: 3 })
const badToken = await fetch(endpoint, { method: 'POST', headers: { 'x-cron-token': 'wrong', 'x-cron-exit': '0' }, body: Buffer.from('dsh-feishu|oc_1|x').toString('base64') })
check('错误令牌返回 401 且不触发分发', badToken.status === 401 && calls.length === 1)
const badBody = await fetch(endpoint, { method: 'POST', headers: { 'x-cron-token': token, 'x-cron-exit': '0' }, body: '%%%' })
check('非法负载返回 400 且不触发分发', badBody.status === 400 && calls.length === 1)
const notFound = await fetch(`http://127.0.0.1:${port}/other`, { method: 'POST' })
check('未知路径返回 404', notFound.status === 404)
stop()
check('关闭通知桥后移除环境文件', !existsSync(envFile))


// ---------- message-gateway 可用渠道探测 ----------
const gwNone = m.listGatewayChannels({ get: () => undefined })
checkDeep('无 messageGateway 服务 → available=false platforms=[]', gwNone, { available: false, platforms: [] })
const gwOld = m.listGatewayChannels({ get: () => ({ push: async () => ({ ok: true, detail: '' }) }) })
checkDeep('旧版网关无 pushablePlatforms → 未知(null)保留全部选项', gwOld, { available: true, platforms: null })
const gwConnected = m.listGatewayChannels({ get: () => ({ push: async () => ({ ok: true, detail: '' }), pushablePlatforms: () => ['wecom-aibot', 'telegram', 42] }) })
checkDeep('只保留已连接的平台 id', gwConnected, { available: true, platforms: ['wecom-aibot', 'telegram'] })
const gwEmpty = m.listGatewayChannels({ get: () => ({ push: async () => ({ ok: true, detail: '' }), pushablePlatforms: () => [] }) })
checkDeep('网关已启用但无连接平台 → available=false', gwEmpty, { available: false, platforms: [] })
const gwThrow = m.listGatewayChannels({ get: () => ({ push: async () => ({ ok: true, detail: '' }), pushablePlatforms: () => { throw new Error('boom') } }) })
checkDeep('pushablePlatforms 抛错时安全降级', gwThrow, { available: false, platforms: [] })

finish('connectors')
