// 通知桥：cron runner 是系统 crontab 拉起的独立 shell，无法带浏览器会话访问 DSH 路由；
// 因此由宿主插件起一个仅监听 127.0.0.1 的带令牌回调，把通知交给宿主内的连接器/网关发送。
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** 通知桥配置文件（bash 可直接 source）。 */
export const BRIDGE_ENV_NAME = 'dsh-cron-panel-bridge.env'

/** 一次任务完成通知。 */
export interface CronNotifyRequest {
  platform: string
  target: string
  description: string
  exitCode: number
}

/** 通知发送结果。 */
export interface CronNotifyResult { ok: boolean; detail: string }

const MAX_BODY_BYTES = 16 * 1024

/** 解码 runner 传来的 base64 DSN：platform|target|description。 */
export function decodeNotifyDsn(raw: string, exitHeader: string | undefined): CronNotifyRequest | null {
  const encoded = raw.trim()
  if (encoded === '' || encoded.length > MAX_BODY_BYTES) return null
  let decoded: string
  try {
    decoded = Buffer.from(encoded, 'base64').toString('utf8')
  } catch {
    return null
  }
  const first = decoded.indexOf('|')
  const second = decoded.indexOf('|', first + 1)
  if (first <= 0 || second <= first + 1) return null
  const platform = decoded.slice(0, first).trim()
  const target = decoded.slice(first + 1, second).trim()
  const description = decoded.slice(second + 1).trim()
  if (platform.length > 64 || target.length > 512 || description.length > 4000) return null
  const parsedExit = Number.parseInt(exitHeader ?? '0', 10)
  const exitCode = Number.isFinite(parsedExit) ? Math.max(-1, Math.min(255, parsedExit)) : 0
  return { platform, target, description, exitCode }
}

function tokenMatches(received: string | undefined, expected: string): boolean {
  if (received === undefined) return false
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const part = chunk as Buffer
    total += part.length
    if (total > MAX_BODY_BYTES) return null
    chunks.push(part)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * 启动本机通知桥；返回清理函数（关闭服务并移除本次写入的环境文件）。
 * 令牌每次启动随机生成，只写入 0600 权限的环境文件，仅够本机 cron 脚本使用。
 */
export function startNotifyBridge(dispatch: (request: CronNotifyRequest) => Promise<CronNotifyResult>): () => void {
  const token = randomBytes(24).toString('hex')
  let envPath: string | null = null
  const server: Server = createServer((req, res) => {
    const reply = (status: number, body: CronNotifyResult): void => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (req.method !== 'POST' || url.pathname !== '/notify') { reply(404, { ok: false, detail: 'not found' }); return }
    if (!tokenMatches(typeof req.headers['x-cron-token'] === 'string' ? req.headers['x-cron-token'] : undefined, token)) {
      req.resume()
      reply(401, { ok: false, detail: 'unauthorized' })
      return
    }
    void (async () => {
      try {
        const raw = await readBody(req)
        const header = req.headers['x-cron-exit']
        const request = raw === null ? null : decodeNotifyDsn(raw, typeof header === 'string' ? header : undefined)
        if (request === null) { reply(400, { ok: false, detail: 'invalid notify payload' }); return }
        const result = await dispatch(request)
        reply(200, { ok: result.ok, detail: result.detail.slice(0, 1000) })
      } catch (error) {
        reply(500, { ok: false, detail: error instanceof Error ? error.message : String(error) })
      }
    })()
  })
  server.on('error', (error) => { console.error('[dsh-cron-panel] notify bridge error', error) })
  server.listen(0, '127.0.0.1', () => {
    server.unref()
    const address = server.address()
    if (address === null || typeof address === 'string') return
    const dir = join(homedir(), '.local', 'share')
    const path = join(dir, BRIDGE_ENV_NAME)
    try {
      mkdirSync(dir, { recursive: true })
      writeFileSync(path, `DSH_CRON_BRIDGE_PORT=${address.port}\nDSH_CRON_BRIDGE_TOKEN='${token}'\n`, { mode: 0o600 })
      chmodSync(path, 0o600)
      envPath = path
    } catch (error) {
      console.error('[dsh-cron-panel] write notify bridge env failed', error)
    }
  })
  return () => {
    try { server.close() } catch {}
    if (envPath !== null) {
      try {
        // 仅移除本次启动写入的环境文件，避免热重载时误删新实例的端口/令牌。
        if (existsSync(envPath) && readFileSync(envPath, 'utf8').includes(token)) rmSync(envPath, { force: true })
      } catch {}
      envPath = null
    }
  }
}
