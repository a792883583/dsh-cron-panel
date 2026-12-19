/** cron runner 通知 DSN 编解码：v2 携带 taskId，兼容旧版 platform|target|description。 */
export interface RunnerNotifyMeta {
  platform: string
  target: string
  description: string
  taskId?: string
}

const TASK_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

/** 编码为 base64（runner 脚本把它原样传给通知脚本）。 */
export function encodeRunnerDsn(meta: RunnerNotifyMeta): string {
  const payload: Record<string, string> = { p: meta.platform, t: meta.target, d: meta.description }
  if (meta.taskId !== undefined && TASK_ID_RE.test(meta.taskId)) payload.i = meta.taskId
  return Buffer.from(`v2:${JSON.stringify(payload)}`).toString('base64')
}

/** 解码 base64 DSN；非法、缺字段或越界 taskId 返回 null（taskId 不合法则忽略该字段）。 */
export function decodeRunnerDsn(dsn64: string): RunnerNotifyMeta | null {
  const raw = dsn64.trim()
  if (raw === '') return null
  const decoded = Buffer.from(raw, 'base64').toString('utf8')
  if (decoded.startsWith('v2:')) {
    let parsed: unknown
    try { parsed = JSON.parse(decoded.slice(3)) } catch { return null }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    const obj = parsed as Record<string, unknown>
    const platform = typeof obj.p === 'string' ? obj.p.trim() : ''
    const target = typeof obj.t === 'string' ? obj.t.trim() : ''
    if (platform === '' || target === '') return null
    const description = typeof obj.d === 'string' ? obj.d : ''
    const taskId = typeof obj.i === 'string' && TASK_ID_RE.test(obj.i) ? obj.i : undefined
    return taskId === undefined ? { platform, target, description } : { platform, target, description, taskId }
  }
  const first = decoded.indexOf('|')
  const second = decoded.indexOf('|', first + 1)
  if (first <= 0 || second <= first + 1) return null
  const platform = decoded.slice(0, first).trim()
  const target = decoded.slice(first + 1, second).trim()
  if (platform === '' || target === '') return null
  return { platform, target, description: decoded.slice(second + 1).trim() }
}
