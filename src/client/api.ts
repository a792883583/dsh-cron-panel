/**
 * /cron-panel/* 路由的浏览器侧客户端。
 * @module dsh-cron-panel/client/api
 */

import type { CronEntry, CronView, OpResult } from '../core/types.ts'

export type Envelope<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }

/** message-gateway 可推送渠道：platforms=null 表示旧版网关未提供快照，按全部可选处理。 */
export interface GatewayChannelsInfo { available: boolean; platforms: string[] | null }

/** 宿主返回的 DSH 原生连接器状态。 */
export interface NativeConnectorOption {
  id: string
  packageName: string
  labelKey: string
  state: 'connected' | 'checking' | 'disconnected' | 'unavailable' | 'missing'
  status: string
}

/** 面向 host /cron-panel 路由的 JSON 客户端。 */
export class CronPanelApi {
  private async post<T>(path: string, payload: unknown): Promise<Envelope<T>> {
    let response: Response
    try {
      response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
      })
    } catch (error) {
      return { ok: false, error: { code: 'network', message: error instanceof Error ? error.message : 'network error' } }
    }
    try {
      return (await response.json()) as Envelope<T>
    } catch {
      return { ok: false, error: { code: 'internal', message: `bad response (${response.status})` } }
    }
  }

  list(): Promise<Envelope<CronView>> {
    return this.post('/cron-panel/list', {})
  }

  create(input: { description: string; expr: string; command: string; enabled: boolean; notify?: { platform: string; target: string } | null }): Promise<Envelope<OpResult>> {
    return this.post('/cron-panel/create', input)
  }

  update(entry: CronEntry, input: { description: string; expr: string; command: string; enabled: boolean; notify?: { platform: string; target: string } | null }): Promise<Envelope<OpResult>> {
    return this.post('/cron-panel/update', { ...entry, ...input })
  }

  delete(entry: CronEntry): Promise<Envelope<OpResult>> {
    return this.post('/cron-panel/delete', entry)
  }

  logs(entry: CronEntry): Promise<Envelope<{ path: string | null; lines: string[] }>> {
    return this.post('/cron-panel/logs', entry)
  }

  clearLogs(entry: CronEntry): Promise<Envelope<OpResult>> {
    return this.post('/cron-panel/clear-log', entry)
  }

  /** DSH 官方连接器（飞书 / 企微 / 钉钉）状态；refresh 触发一次官方账号检查。 */
  connectors(refresh = false): Promise<Envelope<{ connectors: NativeConnectorOption[]; gateway: GatewayChannelsInfo }>> {
    return this.post('/cron-panel/connectors', { refresh })
  }

  /** 下一次执行时间预览。 */
  next(expr: string): Promise<Envelope<{ next: string[] }>> {
    return this.post('/cron-panel/next', { expr })
  }

  /** 自然语言解析（LLM 优先）；返回 fallback 表示不可用，由调用方回退本地正则。 */
  parseNl(text: string): Promise<Envelope<{ expr: string; task: string | null }>> {
    return this.post('/cron-panel/parse-nl', { text })
  }

  /** 立即运行一次（执行任务的纯命令，返回退出码与输出）。 */
  runNow(entry: CronEntry): Promise<Envelope<{ exitCode: number | null; stdout: string; stderr: string }>> {
    return this.post('/cron-panel/run-now', entry)
  }
}
