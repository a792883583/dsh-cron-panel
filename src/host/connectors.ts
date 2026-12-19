// DSH 0.3 官方连接器（飞书 / 企业微信 / 钉钉）通知发送与状态探测。
// 连接器插件把账号注册到宿主 connectorAccounts 服务；本模块只读该服务的公开账号快照，
// 实际发送沿用官方 CLI（lark-cli / wecom-cli / dws），不接触任何凭据文件。
import { execFile } from 'node:child_process'
import { accessSync, closeSync, constants, existsSync, openSync, readSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { CronNotifyRequest, CronNotifyResult } from './notify-bridge.ts'

export type NativeConnectorState = 'connected' | 'checking' | 'disconnected' | 'unavailable' | 'missing'

/** 供设置下拉使用的连接器选项。 */
export interface NativeConnectorInfo {
  id: string
  packageName: string
  labelKey: string
  state: NativeConnectorState
  status: string
}

interface ConnectorDef { id: string; packageName: string; labelKey: string; cliName: string }

/** 支持主动发消息的官方连接器。 */
export const NATIVE_CONNECTORS: readonly ConnectorDef[] = [
  { id: 'dsh-feishu', packageName: '@deepseek-ai/dsh-feishu', labelKey: 'connector.feishu', cliName: 'lark-cli' },
  { id: 'dsh-wecom', packageName: '@deepseek-ai/dsh-wecom', labelKey: 'connector.wecom', cliName: 'wecom-cli' },
  { id: 'dsh-dingtalk', packageName: '@deepseek-ai/dsh-dingtalk', labelKey: 'connector.dingtalk', cliName: 'dws' },
]

interface AccountSnapshot { display?: { phase?: unknown; status?: unknown; notes?: unknown } }
interface ConnectorAccountHandle { entry?: () => AccountSnapshot; refresh?: () => void }
interface ConnectorAccountsService { account?: (key: string) => ConnectorAccountHandle }

function accountService(ctx: Context): ConnectorAccountsService | undefined {
  const service = ctx.get('connectorAccounts') as ConnectorAccountsService | undefined
  return service !== undefined && service !== null && typeof service.account === 'function' ? service : undefined
}

function readDisplay(account: ConnectorAccountHandle): { phase: string; status: string } {
  try {
    const display = account.entry?.().display
    const phase = typeof display?.phase === 'string' ? display.phase : 'checking'
    const status = typeof display?.status === 'string' ? display.status : ''
    return { phase, status }
  } catch {
    return { phase: 'unavailable', status: '' }
  }
}

function mapPhase(phase: string): NativeConnectorState {
  if (phase === 'connected') return 'connected'
  if (phase === 'checking' || phase === 'connecting') return 'checking'
  if (phase === 'disconnected' || phase === 'idle') return 'disconnected'
  return 'unavailable'
}

/** 读取当前已注册（已开启）的连接器状态；refresh=true 时触发一次官方账号检查。 */
export function listNativeConnectors(ctx: Context, options: { refresh?: boolean } = {}): NativeConnectorInfo[] {
  const service = accountService(ctx)
  return NATIVE_CONNECTORS.map((def) => {
    if (service === undefined) return { id: def.id, packageName: def.packageName, labelKey: def.labelKey, state: 'missing' as const, status: '' }
    try {
      const account = service.account?.(def.packageName)
      if (account === undefined) return { id: def.id, packageName: def.packageName, labelKey: def.labelKey, state: 'missing' as const, status: '' }
      if (options.refresh === true) account.refresh?.()
      const display = readDisplay(account)
      return { id: def.id, packageName: def.packageName, labelKey: def.labelKey, state: mapPhase(display.phase), status: display.status }
    } catch {
      return { id: def.id, packageName: def.packageName, labelKey: def.labelKey, state: 'missing' as const, status: '' }
    }
  })
}

function sleep(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)) }

async function waitForConnected(ctx: Context, def: ConnectorDef, timeoutMs: number): Promise<{ ok: boolean; detail: string }> {
  const service = accountService(ctx)
  if (service === undefined) return { ok: false, detail: '当前 DSH 未启用连接器服务' }
  let account: ConnectorAccountHandle | undefined
  try { account = service.account?.(def.packageName) } catch { account = undefined }
  if (account === undefined) return { ok: false, detail: '连接器未开启，请先在 插件 → 连接器 中安装并启用' }
  let display = readDisplay(account)
  if (display.phase === 'checking') {
    account.refresh?.()
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      await sleep(200)
      display = readDisplay(account)
      if (display.phase !== 'checking') break
    }
  }
  if (display.phase === 'connected') return { ok: true, detail: '' }
  return { ok: false, detail: display.status !== '' ? display.status : '连接器尚未连接或授权已失效，请到 插件 → 连接器 重新连接' }
}

function nodeModuleRoots(): string[] {
  const home = homedir()
  const dshHome = process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : join(home, '.dsh')
  const roots: string[] = [join(dshHome, 'node_modules')]
  try {
    for (const entry of readdirSync(join(dshHome, 'profiles'), { withFileTypes: true })) {
      if (entry.isDirectory()) roots.push(join(dshHome, 'profiles', entry.name, 'node_modules'))
    }
  } catch {}
  const execDir = dirname(process.execPath)
  roots.push(join(execDir, '..', 'dsh', 'node_modules'), join(execDir, '..', 'Resources', 'dsh', 'node_modules'), join(execDir, 'node_modules'))
  return roots
}

function findConnectorPackageDir(packageName: string): string | null {
  for (const root of nodeModuleRoots()) {
    const dir = join(root, ...packageName.split('/'))
    if (existsSync(join(dir, 'package.json'))) return dir
  }
  return null
}

function resolveDependency(fromDir: string, request: string): string | null {
  try { return createRequire(join(fromDir, 'package.json')).resolve(request) } catch { return null }
}

function executableUsable(path: string): boolean {
  try { accessSync(path, constants.X_OK); return true } catch { return false }
}

function findOnPath(name: string): string | null {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (dir === '') continue
    const candidate = join(dir, name)
    if (executableUsable(candidate)) return candidate
  }
  return null
}

function findDingtalkBinary(packageDir: string): string | null {
  const home = homedir()
  const dshHome = process.env.DSH_HOME !== undefined && process.env.DSH_HOME !== '' ? process.env.DSH_HOME : join(home, '.dsh')
  const roots = [join(dshHome, 'cache', 'dingtalk')]
  try {
    for (const entry of readdirSync(join(dshHome, 'cache', 'dingtalk'), { withFileTypes: true })) {
      if (entry.isDirectory()) roots.push(join(dshHome, 'cache', 'dingtalk', entry.name))
    }
  } catch {}
  const fileName = process.platform === 'win32' ? 'dws.exe' : 'dws'
  for (const root of roots) {
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.startsWith('dws-')) continue
        const candidate = join(root, entry.name, fileName)
        if (executableUsable(candidate)) return candidate
      }
    } catch {}
  }
  return packageDir === '' ? null : findOnPath('dws')
}

/** 找到已开启连接器对应的官方 CLI 可执行文件；找不到返回 null。 */
export function resolveConnectorBinary(id: string): string | null {
  const def = NATIVE_CONNECTORS.find((item) => item.id === id)
  if (def === undefined) return null
  const packageDir = findConnectorPackageDir(def.packageName)
  if (def.id === 'dsh-feishu') {
    if (packageDir !== null) {
      const cliPkg = resolveDependency(packageDir, '@larksuite/cli/package.json')
      if (cliPkg !== null) {
        const candidate = join(dirname(cliPkg), 'bin', process.platform === 'win32' ? 'lark-cli.exe' : 'lark-cli')
        if (executableUsable(candidate)) return candidate
      }
    }
    return findOnPath('lark-cli')
  }
  if (def.id === 'dsh-wecom') {
    if (packageDir !== null) {
      const cliPkg = resolveDependency(packageDir, '@wecom/cli/package.json')
      if (cliPkg !== null) {
        const platformPkg = resolveDependency(dirname(cliPkg), `@wecom/cli-${process.platform}-${process.arch}/package.json`)
        if (platformPkg !== null) {
          const candidate = join(dirname(platformPkg), 'bin', process.platform === 'win32' ? 'wecom-cli.exe' : 'wecom-cli')
          if (executableUsable(candidate)) return candidate
        }
      }
    }
    return findOnPath('wecom-cli')
  }
  return findDingtalkBinary(packageDir ?? '')
}

interface CliOutcome { exitCode: number | null; stdout: string; stderr: string; failure: string | null }

function runCli(file: string, args: string[], timeoutMs = 20000): Promise<CliOutcome> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 512 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      const out = typeof stdout === 'string' ? stdout : ''
      const err = typeof stderr === 'string' ? stderr : ''
      if (error === null) { resolve({ exitCode: 0, stdout: out, stderr: err, failure: null }); return }
      const code = typeof error.code === 'number' ? error.code : null
      const killed = (error as NodeJS.ErrnoException & { killed?: boolean }).killed === true
      resolve({ exitCode: code, stdout: out, stderr: err, failure: killed ? 'CLI 执行超时' : (code === null ? error.message : null) })
    })
  })
}

function excerpt(text: string): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  return compact.length > 260 ? compact.slice(0, 260) + '…' : compact
}

/** 依据 CLI 退出码与 JSON 输出判断是否真正发送成功。 */
export function interpretCliOutcome(exitCode: number | null, stdout: string, stderr: string, failure: string | null): { ok: boolean; detail: string } {
  if (failure !== null) return { ok: false, detail: failure }
  const text = stdout.trim()
  if (exitCode !== 0) return { ok: false, detail: excerpt(stderr !== '' ? stderr : text) || `CLI 退出码 ${String(exitCode)}` }
  if (text !== '') {
    try {
      const parsed = JSON.parse(text) as unknown
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>
        const errCode = typeof record.errcode === 'number' ? record.errcode : typeof record.code === 'number' ? record.code : 0
        if (record.ok === false || record.success === false || errCode !== 0) {
          const message = record.errmsg ?? record.message ?? record.msg ?? record.error
          return { ok: false, detail: typeof message === 'string' ? excerpt(message) : '连接器返回失败' }
        }
      }
    } catch {}
  }
  return { ok: true, detail: '' }
}

function connectorArgs(id: string, target: string, message: string): string[] | null {
  if (id === 'dsh-feishu') return ['im', '+messages-send', '--chat-id', target, '--text', message]
  if (id === 'dsh-wecom') return ['message', 'aibot', 'send', '--chat-id', target, '--msg-type', 'markdown', '--markdown', JSON.stringify({ content: message })]
  if (id === 'dsh-dingtalk') {
    if (target.startsWith('user:')) return ['chat', '+dm', '--to', target.slice(5), '--content', message, '--format', 'json', '--yes']
    const group = target.startsWith('group:') ? target.slice(6) : target
    return ['chat', '+send-to-group', '--group', group, '--content', message, '--format', 'json', '--yes']
  }
  return null
}

/** 通过 DSH 官方连接器发送一条通知；连接器未开启/未连接/CLI 缺失都返回明确失败原因。 */
export async function sendNativeNotification(ctx: Context, platform: string, target: string, message: string): Promise<CronNotifyResult> {
  const def = NATIVE_CONNECTORS.find((item) => item.id === platform)
  if (def === undefined) return { ok: false, detail: `未知的 DSH 连接器：${platform}` }
  const connected = await waitForConnected(ctx, def, 2500)
  if (!connected.ok) return connected
  const binary = resolveConnectorBinary(def.id)
  if (binary === null) return { ok: false, detail: `${def.cliName} 可执行文件未找到，请重新安装或启用该连接器` }
  const args = connectorArgs(def.id, target, message)
  if (args === null) return { ok: false, detail: `暂不支持通过 ${def.labelKey} 发送通知` }
  try {
    const outcome = await runCli(binary, args)
    return interpretCliOutcome(outcome.exitCode, outcome.stdout, outcome.stderr, outcome.failure)
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) }
  }
}

/** 生成连接器通知正文。 */
export function buildConnectorMessage(request: CronNotifyRequest, logExcerpt = ''): string {
  const task = request.description !== '' ? request.description : '（未填写描述）'
  const base = `⏰ 定时任务完成\n${task}\n退出码：${request.exitCode}`
  return logExcerpt === '' ? base : `${base}\n\n最近输出：\n${logExcerpt}`
}

/** 读取任务日志末尾最多 4KB，取最后 3 行非空内容（最多 600 字符）；失败静默返回空串。 */
export function readLogExcerpt(taskId: string | undefined): string {
  if (taskId === undefined || !/^[A-Za-z0-9_-]{1,64}$/.test(taskId)) return ''
  const file = join(homedir(), 'Library', 'Logs', `dsh-cron-${taskId}.log`)
  let fd: number | undefined
  try {
    const info = statSync(file)
    if (!info.isFile() || info.size === 0) return ''
    const length = Math.min(info.size, 4096)
    const start = info.size - length
    const buffer = Buffer.alloc(length)
    fd = openSync(file, 'r')
    const read = readSync(fd, buffer, 0, length, start)
    if (read <= 0) return ''
    let raw = buffer.subarray(0, read).toString('utf8').replace(/\r\n?/g, '\n').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\uFFFD/g, '')
    if (start > 0) {
      const newline = raw.indexOf('\n')
      if (newline < 0) return ''
      raw = raw.slice(newline + 1)
    }
    const lines = raw.split('\n').map((line) => line.trimEnd()).filter((line) => line.trim() !== '').slice(-3)
    if (lines.length === 0) return ''
    return lines.map((line) => (line.length > 200 ? `${line.slice(0, 200)}…` : line)).join('\n').slice(-600)
  } catch {
    return ''
  } finally {
    if (fd !== undefined) try { closeSync(fd) } catch { /* 忽略关闭失败 */ }
  }
}

interface MessageGatewayLike { push?: (platform: string, target: string, message: string, opts?: { title?: string }) => Promise<{ ok: boolean; detail: string }> }

/** message-gateway 可主动推送的渠道快照；旧版本无 pushablePlatforms 时 platforms=null 表示未知（按全部可选处理）。 */
export interface GatewayChannelsInfo { available: boolean; platforms: string[] | null }

/** 读取 message-gateway 宿主服务的已连接渠道，不读取凭据。 */
export function listGatewayChannels(ctx: Context): GatewayChannelsInfo {
  const gateway = ctx.get('messageGateway') as (MessageGatewayLike & { pushablePlatforms?: () => unknown }) | undefined
  if (gateway === undefined || gateway === null || typeof gateway.push !== 'function') return { available: false, platforms: [] }
  if (typeof gateway.pushablePlatforms !== 'function') return { available: true, platforms: null }
  try {
    const raw = gateway.pushablePlatforms()
    const platforms = Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : []
    return { available: platforms.length > 0, platforms }
  } catch {
    return { available: false, platforms: [] }
  }
}

/** 分发通知：dsh-* 走官方连接器，其余平台走 message-gateway 宿主服务（不再走 401 的 HTTP 路由）。 */
export async function dispatchNotification(ctx: Context, request: CronNotifyRequest): Promise<CronNotifyResult> {
  const excerpt = readLogExcerpt(request.taskId)
  if (request.platform.startsWith('dsh-')) {
    return sendNativeNotification(ctx, request.platform, request.target, buildConnectorMessage(request, excerpt))
  }
  const gateway = ctx.get('messageGateway') as MessageGatewayLike | undefined
  if (gateway === undefined || gateway === null || typeof gateway.push !== 'function') {
    return { ok: false, detail: 'message-gateway 服务不可用：请启用 dsh-message-gateway 并连接该平台' }
  }
  try {
    const body = `${request.description}\n退出码: ${request.exitCode}${excerpt === '' ? '' : `\n\n最近输出：\n${excerpt}`}`
    const result = await gateway.push(request.platform, request.target, body, { title: 'cron 任务完成' })
    return { ok: result.ok === true, detail: typeof result.detail === 'string' ? result.detail : '' }
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) }
  }
}
