/**
 * 全屏详情覆盖层：覆盖对话区域，右上角关闭；支持新增（entry 为空）与编辑
 * （保存 / 删除）。表单含常用 cron 预设 + 自定义表达式 + 启用开关。
 * @module dsh-cron-panel/client/DetailOverlay
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CronEntry } from '../core/types.ts'
import type { CronPanelApi, NativeConnectorOption } from './api.ts'
import { useT } from './i18n.ts'
import { parseNaturalLanguage, parseNaturalLanguageTask } from './nl-cron.ts'

const GATEWAY_PLATFORM_IDS = ['telegram', 'discord', 'wecom-aibot', 'email']
const GATEWAY_PLATFORM_LABELS: Record<string, string> = { telegram: 'Telegram', discord: 'Discord', 'wecom-aibot': '企微智能机器人', email: 'Email' }

const OVERLAY_STYLE = `
.dsh-cron-overlay { position:fixed; inset:0; z-index:1200; background:rgba(0,0,0,0.55);
  display:flex; align-items:center; justify-content:center; backdrop-filter:blur(6px);
  -webkit-backdrop-filter:blur(6px); }
.dsh-cron-card { width:min(580px, calc(100vw - 48px)); max-height:calc(100vh - 64px); overflow:auto; box-sizing:border-box;
  background:#ffffff; border:1px solid rgba(128,128,128,0.2);
  border-radius:14px; box-shadow:0 20px 48px rgba(0,0,0,0.25); padding:20px 24px 0;
  --cp-bg:#ffffff; --cp-fg:#0f172a; --cp-muted:#64748b; --cp-border:#e2e8f0;
  --cp-accent:#2563eb; --cp-danger:#ef4444; --cp-field:#ffffff; }
[data-theme="dark"] .dsh-cron-card,
[data-ds-dark-theme] .dsh-cron-card,
html.dark .dsh-cron-card {
  background:#1e293b !important;
  --cp-bg:#1e293b; --cp-fg:#f8fafc; --cp-muted:#94a3b8;
  --cp-border:#334155; --cp-accent:#3b82f6; --cp-danger:#f87171;
  --cp-field:#0f172a;
  box-shadow:0 25px 50px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.08);
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .dsh-cron-card {
    background:#1e293b !important;
    --cp-bg:#1e293b; --cp-fg:#f8fafc; --cp-muted:#94a3b8;
    --cp-border:#334155; --cp-accent:#3b82f6; --cp-danger:#f87171;
    --cp-field:#0f172a;
    box-shadow:0 25px 50px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.08);
  }
}
.dsh-cron-card * { box-sizing:border-box; }
.dsh-cron-card-head { display:flex; align-items:center; gap:8px; margin-bottom:16px; }
.dsh-cron-card-head .title { flex:1; font-weight:600; font-size:15px; color:var(--cp-fg); }
.dsh-cron-close { border:none; background:transparent; color:var(--cp-muted); cursor:pointer;
  width:28px; height:28px; border-radius:8px; display:flex; align-items:center;
  justify-content:center; padding:0; font-size:15px; }
.dsh-cron-close:hover { background:rgba(128,128,128,0.12); color:var(--cp-fg); }
.dsh-cron-field { margin-bottom:14px; }
.dsh-cron-field label { display:block; font-size:12px; font-weight:600; color:var(--cp-muted); margin-bottom:5px; }
.dsh-cron-input { width:100%; padding:8px 12px; font-size:13px; color:var(--cp-fg);
  background:var(--cp-field); border:1px solid var(--cp-border); border-radius:8px; outline:none; }
.dsh-cron-input:focus { border-color:var(--cp-accent); }
.dsh-cron-input.mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; }
.dsh-cron-input.invalid { border-color:var(--cp-danger); }
.dsh-cron-input.invalid:focus { border-color:var(--cp-danger); box-shadow:0 0 0 2px rgba(239,68,68,0.15); }
.dsh-cron-hint { font-size:11px; color:var(--cp-muted); margin-top:4px; line-height:1.4; }
.dsh-cron-switch { display:flex; align-items:center; gap:8px; font-size:13px; color:var(--cp-fg);
  cursor:pointer; user-select:none; }
.dsh-cron-actions { display:flex; gap:10px; align-items:center; position:sticky; bottom:0; z-index:1;
  margin:20px -24px 0; padding:12px 24px 20px; background:var(--cp-bg);
  border-top:1px solid var(--cp-border); border-radius:0 0 14px 14px; }
.dsh-cron-btn { border:1px solid var(--cp-border); background:transparent; color:var(--cp-fg);
  border-radius:8px; padding:8px 16px; font-size:13px; font-weight:500; cursor:pointer; }
.dsh-cron-btn:hover { background:rgba(128,128,128,0.08); }
.dsh-cron-btn.primary { background:var(--cp-accent); border-color:var(--cp-accent); color:#fff; font-weight:600; }
.dsh-cron-btn.danger { color:var(--cp-danger); border-color:transparent; }
.dsh-cron-btn.danger:hover { background:rgba(239,68,68,0.1); }
.dsh-cron-btn:disabled { opacity:0.5; cursor:default; }
.dsh-cron-msg { flex:1; font-size:12px; color:var(--cp-muted); text-align:right;
  white-space:pre-wrap; word-break:break-all; }
.dsh-cron-logbox { max-height:180px; overflow:auto; border:1px solid var(--cp-border);
  border-radius:8px; background:var(--cp-field); margin-top:4px; }
.dsh-cron-log-pre { margin:0; padding:8px 10px; font-size:11px; line-height:1.5;
  color:var(--cp-fg); font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
  white-space:pre-wrap; word-break:break-all; }
.dsh-cron-log-empty { padding:10px; font-size:12px; color:var(--cp-muted); }
.dsh-cron-msg.err { color:var(--cp-danger); }
.dsh-cron-msg.ok { color:#10b981; }
`

const PRESETS: Record<string, string> = {
  everyMinute: '* * * * *',
  every5Min: '*/5 * * * *',
  every15Min: '*/15 * * * *',
  every30Min: '*/30 * * * *',
  hourly: '0 * * * *',
  workdayMorning: '0 9 * * 1-5',
  daily: '0 0 * * *',
  weekly: '0 0 * * 1',
  monthly: '0 0 1 * *',
}

/** 与后端一致的 5 字段 cron 表达式前端校验。 */
const EXPR_OK = /^[0-9*/,?#A-Za-z-]+\s+[0-9*/,?#A-Za-z-]+\s+[0-9*/,?#A-Za-z-]+\s+[0-9*/,?#A-Za-z-]+\s+[0-9*/,?#A-Za-z-]+$/

/** 本地化下次执行时间（yyyy-MM-dd HH:mm）。 */
function formatRunTime(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

let overlayStyleInjected = false
function ensureOverlayStyle(): void {
  if (overlayStyleInjected) return
  overlayStyleInjected = true
  const tag = document.createElement('style')
  tag.dataset.plugin = 'dsh-cron-panel-overlay'
  tag.textContent = OVERLAY_STYLE
  document.head.appendChild(tag)
}

/** 详情覆盖层。 */
export function DetailOverlay(props: {
  api: CronPanelApi
  /** 编辑对象；null 表示新增。 */
  entry: CronEntry | null
  onClose: () => void
  onSaved: () => void
}): React.ReactElement {
  const { api, entry, onClose, onSaved } = props
  const t = useT()
  const isNew = entry === null
  const [description, setDescription] = useState(entry?.description ?? '')
  const [expr, setExpr] = useState(entry?.expr ?? PRESETS.daily)
  const isAgentCmd = (entry?.command ?? '').startsWith('dsh --profile headless')
  const [taskMode, setTaskMode] = useState<'shell' | 'agent'>(isAgentCmd ? 'agent' : 'shell')
  const [agentPrompt, setAgentPrompt] = useState(() => {
    if (!isAgentCmd) return ''
    const m = (entry?.command ?? '').match(/dsh --profile headless\s+"([^"]+)"/)
    return m ? m[1] : ''
  })
  const [command, setCommand] = useState(entry?.command ?? '')
  const [enabled, setEnabled] = useState(entry?.enabled ?? true)
  // 完成后主动通知：平台 + 目标（走 message-gateway /gateway/push）。
  const [notifyPlatform, setNotifyPlatform] = useState(entry?.notify?.platform ?? 'telegram')
  const [notifyTarget, setNotifyTarget] = useState(entry?.notify?.target ?? '')
  const [connectors, setConnectors] = useState<NativeConnectorOption[]>([])
  const [gatewayPlatforms, setGatewayPlatforms] = useState<string[] | null>(null)
  const [channelsKnown, setChannelsKnown] = useState(false)
  const notifyPlatformTouched = useRef(false)
  // 失败自动重试：次数（0=不重试）与间隔秒。
  const [retries, setRetries] = useState(entry?.retries ?? 0)
  const [retryDelaySec, setRetryDelaySec] = useState(entry?.retryDelaySec ?? 60)
  const [preset, setPreset] = useState('custom')
  const [nl, setNl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null)
  // 执行记录：{ path, lines }；null = 尚未加载。
  const [logs, setLogs] = useState<{ path: string | null; lines: string[] } | null>(null)
  const [logsBusy, setLogsBusy] = useState(false)
  // 下一次执行时间预览（表达式变化时刷新）。
  const [nextTimes, setNextTimes] = useState<string[] | null>(null)
  // 立即运行：{ exitCode, stdout, stderr }；null = 尚未运行。
  const [runOutput, setRunOutput] = useState<{ exitCode: number | null; stdout: string; stderr: string } | null>(null)
  const [runBusy, setRunBusy] = useState(false)
  // 逐字段校验结果：只高亮/提示真正缺失的那一项。
  const [invalid, setInvalid] = useState<{ expr: boolean; body: boolean }>({ expr: false, body: false })
  const exprRef = useRef<HTMLInputElement | null>(null)
  const commandRef = useRef<HTMLInputElement | null>(null)
  const agentRef = useRef<HTMLTextAreaElement | null>(null)
  // 自然语言自动填充：只有用户没手动碰过对应字段时才覆盖，绝不抢用户已经输入的内容。
  const taskModeTouched = useRef(false)
  const agentPromptTouched = useRef(false)
  const [autoTask, setAutoTask] = useState<string | null>(null)
  // LLM 精修进行中：慢模型要几十秒，需要让用户看到「AI 正在解析」而不是以为没反应。
  const [nlPending, setNlPending] = useState(false)
  // 自然语言解析请求序号：丢弃过期响应，避免慢响应覆盖新输入。
  const nlSeq = useRef(0)

  // 自然语言实时解析：命中则自动填入表达式。
  const nlResult = nl.trim() === '' ? null : parseNaturalLanguage(nl)

  /** 用户开始补填某个字段时，撤掉该字段的红框与底部报错。 */
  const clearField = (kind: 'expr' | 'body'): void => {
    if (!invalid[kind]) return
    setInvalid((prev) => ({ ...prev, [kind]: false }))
    setMessage(null)
  }

  /**
   * 用 LLM 精修本地正则的结果，命中则用模型结果覆盖（多语言/生僻句式更准）。
   * 任何失败都静默保留本地结果，不打扰用户。用递增序号丢弃过期响应，避免慢响应
   * 覆盖新输入。
   */
  const refineWithLlm = useCallback(async (text: string, localExpr: string | null): Promise<void> => {
    const seq = nlSeq.current + 1
    nlSeq.current = seq
    setNlPending(true)
    await new Promise((resolve) => window.setTimeout(resolve, 600))
    if (nlSeq.current !== seq) return // 期间又有新输入，丢弃这次（新请求会自己管 pending）
    const result = await api.parseNl(text)
    if (nlSeq.current !== seq) return // 过期响应：保留本地结果
    setNlPending(false)
    if (result.ok === false) return // LLM 不可用：静默保留本地正则结果
    const { expr, task } = result.value
    if (typeof expr === 'string' && expr !== '') {
      setExpr(expr)
      setPreset('custom')
      clearField('expr')
    }
    if (task !== null && task !== '') {
      if (!agentPromptTouched.current) setAgentPrompt(task)
      if (!taskModeTouched.current) setTaskMode('agent')
      setAutoTask(task)
      clearField('body')
    } else {
      // LLM 认为只有调度没有动作：清掉本地正则可能误判的任务内容。
      setAutoTask(null)
    }
  }, [api, clearField])

  // 编辑模式打开时自动加载执行记录。
  const loadLogs = useCallback(async (): Promise<void> => {
    if (entry === null) return
    setLogsBusy(true)
    const result = await api.logs(entry)
    setLogsBusy(false)
    if (result.ok) setLogs(result.value)
  }, [api, entry])

  useEffect(() => {
    void loadLogs()
  }, [loadLogs])

  // 表达式变化 → 防抖请求下次执行时间预览。
  useEffect(() => {
    if (expr.trim() === '' || !EXPR_OK.test(expr)) {
      setNextTimes(null)
      return
    }
    const timer = window.setTimeout(() => {
      void api.next(expr.trim()).then((result) => {
        if (result.ok) setNextTimes(result.value.next)
        else setNextTimes(null)
      })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [expr, api])

  // 打开详情时探测 DSH 官方连接器；仍在检查时按 1.2s 轮询快照。
  useEffect(() => {
    let active = true
    let timer: number | undefined
    const load = async (refresh: boolean): Promise<void> => {
      const result = await api.connectors(refresh)
      if (!active) return
      if (!result.ok) {
        // 探测失败按渠道未知处理，保留全部网关选项，避免误隐藏已有能力。
        setChannelsKnown(true)
        setGatewayPlatforms(null)
        return
      }
      const list = result.value.connectors
      setChannelsKnown(true)
      setConnectors(list)
      setGatewayPlatforms(result.value.gateway === undefined ? null : result.value.gateway.platforms)
      if (list.some((item) => item.state === 'checking')) {
        timer = window.setTimeout(() => { void load(false) }, 1200)
      }
    }
    void load(true)
    return () => {
      active = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [api])

  // 新任务未手动选择通知渠道时：优先 DSH 原生连接器，其次已连接的网关平台。
  useEffect(() => {
    if (entry?.notify != null || notifyPlatformTouched.current || !channelsKnown) return
    const firstConnector = connectors.find((item) => item.state === 'connected')
    if (firstConnector !== undefined) {
      if (notifyPlatform !== firstConnector.id) setNotifyPlatform(firstConnector.id)
      return
    }
    const firstGateway = gatewayPlatforms !== null && gatewayPlatforms.length > 0 ? gatewayPlatforms[0] : undefined
    if (firstGateway !== undefined && notifyPlatform !== firstGateway) setNotifyPlatform(firstGateway)
  }, [connectors, gatewayPlatforms, channelsKnown, entry, notifyPlatform])

  // ESC 关闭。
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  ensureOverlayStyle()

  const selectedConnector = connectors.find((item) => item.id === notifyPlatform)
  const connectorStateLabel = (state: NativeConnectorOption['state']): string => t(`connector.state.${state}`)
  const notifyPlaceholder = selectedConnector !== undefined ? t(`detail.notify.placeholder.${notifyPlatform}`) : t('detail.notify.placeholder')
  const notifyHint = selectedConnector !== undefined ? t(`detail.notify.hint.${notifyPlatform}`) : t('detail.notify.hint')
  const gatewayHasChannels = channelsKnown && (gatewayPlatforms === null || gatewayPlatforms.length > 0)
  const hasUsableChannel = connectors.some((item) => item.state === 'connected') || gatewayHasChannels
  // 两个渠道来源都没有可用项且任务没有既有通知配置时，整段隐藏，避免无意义表单。
  const showNotify = entry?.notify != null || (channelsKnown && hasUsableChannel)
  const gatewayOptionIds = gatewayPlatforms === null || !channelsKnown
    ? GATEWAY_PLATFORM_IDS
    : GATEWAY_PLATFORM_IDS.filter((id) => gatewayPlatforms.includes(id) || id === notifyPlatform)

  const pickPreset = (key: string): void => {
    setPreset(key)
    if (key !== 'custom') setExpr(PRESETS[key])
  }

  const save = useCallback(async (): Promise<void> => {
    const finalCommand = taskMode === 'agent'
      ? `dsh --profile headless "${agentPrompt.trim().replace(/"/g, '\\"')}"`
      : command.trim()

    // 逐字段校验：只报真正缺的那一项，别再出现「表达式明明填了却提示请填写表达式」。
    const exprMissing = expr.trim() === ''
    // Agent 模式下 finalCommand 是拼出来的 `dsh --profile headless "..."`，
    // 即使 Prompt 为空也非空字符串——必须单独校验，否则会建出跑空 Prompt 的任务。
    const bodyMissing = taskMode === 'agent' ? agentPrompt.trim() === '' : finalCommand === ''
    if (exprMissing || bodyMissing) {
      setInvalid({ expr: exprMissing, body: bodyMissing })
      setMessage({
        text: exprMissing && bodyMissing
          ? t('err.invalid')
          : exprMissing
            ? t('err.invalid.expr')
            : t(taskMode === 'agent' ? 'err.invalid.agentPrompt' : 'err.invalid.command'),
        kind: 'err',
      })
      // 滚动并聚焦到第一个缺失的字段，用户不用自己找。
      const target = exprMissing ? exprRef.current : taskMode === 'agent' ? agentRef.current : commandRef.current
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      target?.focus()
      return
    }
    setInvalid({ expr: false, body: false })
    setBusy(true)
    setMessage(null)
    const input = {
      description: description.trim(),
      expr: expr.trim(),
      command: finalCommand,
      enabled,
      notify: notifyTarget.trim() !== '' ? { platform: notifyPlatform, target: notifyTarget.trim() } : null,
      retries,
      retryDelaySec,
    }
    const result = entry === null
      ? await api.create(input)
      : await api.update(entry, input)
    setBusy(false)
    if (result.ok) {
      setMessage({ text: isNew ? t('msg.created') : t('msg.saved'), kind: 'ok' })
      onSaved()
      window.setTimeout(onClose, 350)
    } else {
      setMessage({ text: result.error.message, kind: 'err' })
    }
  }, [api, entry, description, expr, command, enabled, notifyPlatform, notifyTarget, retries, retryDelaySec, taskMode, agentPrompt, isNew, t, onSaved, onClose])

  const remove = useCallback(async (): Promise<void> => {
    if (entry === null) return
    if (!window.confirm(t('detail.delete.confirm'))) return
    setBusy(true)
    setMessage(null)
    const result = await api.delete(entry)
    setBusy(false)
    if (result.ok) {
      setMessage({ text: t('msg.deleted'), kind: 'ok' })
      onSaved()
      window.setTimeout(onClose, 350)
    } else {
      setMessage({ text: result.error.message, kind: 'err' })
    }
  }, [api, entry, t, onSaved, onClose])

  /** 立即运行：以当前表单的命令执行一次（不经 cron 调度），显示输出。 */
  const runNow = useCallback(async (): Promise<void> => {
    const finalCommand = taskMode === 'agent'
      ? `dsh --profile headless "${agentPrompt.trim().replace(/"/g, '\\"')}"`
      : command.trim()

    if (runBusy || (taskMode === 'agent' ? agentPrompt.trim() === '' : finalCommand === '')) return
    setRunBusy(true)
    setRunOutput(null)
    const snap: CronEntry = {
      id: entry?.id ?? 'draft',
      description: description.trim(),
      expr: expr.trim(),
      command: finalCommand,
      enabled,
      managed: entry?.managed ?? false,
      lines: entry?.lines ?? [],
    }
    const result = await api.runNow(snap)
    setRunBusy(false)
    if (result.ok) {
      setRunOutput(result.value)
    } else {
      setRunOutput({ exitCode: null, stdout: '', stderr: result.error.message })
    }
  }, [api, entry, description, expr, command, enabled, runBusy, taskMode, agentPrompt])

  return (
    <div className="dsh-cron-overlay" onClick={onClose}>
      <div className="dsh-cron-card" onClick={(event) => event.stopPropagation()}>
        <div className="dsh-cron-card-head">
          <span className="title">{isNew ? t('detail.title.new') : t('detail.title.edit')}</span>
          <button type="button" className="dsh-cron-close" title={t('detail.close')}
            onClick={onClose}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor"
              strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        </div>

        <div className="dsh-cron-field">
          <label>{t('detail.description')}</label>
          <input className="dsh-cron-input" value={description}
            placeholder={t('detail.description.placeholder')}
            onChange={(event) => setDescription(event.target.value)} />
        </div>

        <div className="dsh-cron-field">
          <label>{t('nl.label')}</label>
          <input className="dsh-cron-input" value={nl} placeholder={t('nl.placeholder')}
            onChange={(event) => {
              const value = event.target.value
              setNl(value)
              const text = value.trim()
              if (text === '') {
                setAutoTask(null)
                setNlPending(false)
                return
              }
              // ① 本地正则先立刻出结果（零延迟），② 再异步用 LLM 结果覆盖。
              const local = parseNaturalLanguage(text)
              if (local !== null) {
                setExpr(local)
                setPreset('custom')
                clearField('expr')
              }
              const task = parseNaturalLanguageTask(text)
              setAutoTask(task)
              if (task !== null) {
                if (!agentPromptTouched.current) setAgentPrompt(task)
                if (!taskModeTouched.current) setTaskMode('agent')
                clearField('body')
              }
              // 触发 LLM 精修（新请求会自己打开 pending，结束或过期时关掉）
              void refineWithLlm(text, local)
            }} />
          {nl.trim() !== '' ? (
            <div className="dsh-cron-hint" style={nlResult === null ? { color: 'var(--cp-danger)' } : undefined}>
              {nlResult === null ? t('nl.unrecognized') : `${t('nl.preview')}：${nlResult}`}
            </div>
          ) : null}
          {autoTask !== null ? (
            <div className="dsh-cron-hint" style={{ color: 'var(--cp-accent)' }}>
              {t('nl.taskFilled')}：{autoTask}
            </div>
          ) : null}
          {nlPending ? (
            <div className="dsh-cron-hint" style={{ color: 'var(--cp-muted)' }}>{t('nl.pending')}</div>
          ) : null}
        </div>

        <div className="dsh-cron-field">
          <label>{t('detail.preset')}</label>
          <select className="dsh-cron-input" value={preset} onChange={(event) => pickPreset(event.target.value)}>
            <option value="custom">{t('preset.custom')}</option>
            <option value="everyMinute">{t('preset.everyMinute')}</option>
            <option value="every5Min">{t('preset.every5Min')}</option>
            <option value="every15Min">{t('preset.every15Min')}</option>
            <option value="every30Min">{t('preset.every30Min')}</option>
            <option value="hourly">{t('preset.hourly')}</option>
            <option value="workdayMorning">{t('preset.workdayMorning')}</option>
            <option value="daily">{t('preset.daily')}</option>
            <option value="weekly">{t('preset.weekly')}</option>
            <option value="monthly">{t('preset.monthly')}</option>
          </select>
        </div>

        <div className="dsh-cron-field">
          <label>{t('detail.expr')}</label>
          <input ref={exprRef} className={`dsh-cron-input mono${invalid.expr ? ' invalid' : ''}`}
            value={expr} spellCheck={false}
            onChange={(event) => {
              setExpr(event.target.value)
              setPreset('custom')
              clearField('expr')
            }} />
          {invalid.expr ? (
            <div className="dsh-cron-hint" style={{ color: 'var(--cp-danger)' }}>{t('err.invalid.expr')}</div>
          ) : (
            <div className="dsh-cron-hint">{t('expr.hint')}</div>
          )}
          {nextTimes !== null && nextTimes.length > 0 ? (
            <div className="dsh-cron-hint" style={{ color: 'var(--cp-accent)' }}>
              {t('detail.next')}：{nextTimes.slice(0, 5).map(formatRunTime).join('，')}
            </div>
          ) : null}
        </div>

        <div className="dsh-cron-field">
          <label>{t('detail.mode')}</label>
          <div style={{ display: 'flex', gap: 12, marginBottom: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 12 }}>
              <input type="radio" name="taskMode" checked={taskMode === 'shell'}
                onChange={() => {
                  taskModeTouched.current = true
                  setTaskMode('shell')
                }} />
              {t('detail.mode.shell')}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', fontSize: 12 }}>
              <input type="radio" name="taskMode" checked={taskMode === 'agent'}
                onChange={() => {
                  taskModeTouched.current = true
                  setTaskMode('agent')
                }} />
              {t('detail.mode.agent')}
            </label>
          </div>
        </div>

        {taskMode === 'agent' ? (
          <div className="dsh-cron-field">
            <label>Agent Prompt</label>
            <textarea ref={agentRef} className={`dsh-cron-input mono${invalid.body ? ' invalid' : ''}`} rows={3} value={agentPrompt}
              placeholder={t('detail.agentPrompt.placeholder')}
              style={{ resize: 'vertical' }}
              onChange={(event) => {
                agentPromptTouched.current = true
                setAgentPrompt(event.target.value)
                clearField('body')
              }} />
            {invalid.body ? (
              <div className="dsh-cron-hint" style={{ color: 'var(--cp-danger)' }}>{t('err.invalid.agentPrompt')}</div>
            ) : (
              <div className="dsh-cron-hint">{t('detail.agentPrompt.hint')}</div>
            )}
          </div>
        ) : (
          <div className="dsh-cron-field">
            <label>{t('detail.command')}</label>
            <input ref={commandRef} className={`dsh-cron-input mono${invalid.body ? ' invalid' : ''}`}
              value={command} spellCheck={false}
              placeholder={t('detail.command.placeholder')}
              onChange={(event) => {
                setCommand(event.target.value)
                clearField('body')
              }} />
            {invalid.body ? (
              <div className="dsh-cron-hint" style={{ color: 'var(--cp-danger)' }}>{t('err.invalid.command')}</div>
            ) : null}
          </div>
        )}

        <div className="dsh-cron-field">
          <label className="dsh-cron-switch">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
            {t('detail.enabled')}
          </label>
        </div>

        {showNotify ? (
        <div className="dsh-cron-field">
          <label>{t('detail.notify')}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="dsh-cron-input" value={notifyPlatform}
              onChange={(event) => { notifyPlatformTouched.current = true; setNotifyPlatform(event.target.value) }}
              style={{ maxWidth: 200 }}>
              <optgroup label={t('detail.notify.group.dsh')}>
                {connectors.map((item) => (
                  <option key={item.id} value={item.id} disabled={item.state !== 'connected'}>
                    {t(item.labelKey)}{item.state === 'connected' ? '' : ` · ${connectorStateLabel(item.state)}`}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t('detail.notify.group.gateway')}>
                {gatewayOptionIds.map((id) => (
                  <option key={id} value={id}>{GATEWAY_PLATFORM_LABELS[id] ?? id}</option>
                ))}
              </optgroup>
            </select>
            <input className="dsh-cron-input mono" value={notifyTarget}
              placeholder={notifyPlaceholder}
              onChange={(event) => setNotifyTarget(event.target.value)} />
          </div>
          <div className="dsh-cron-hint">{taskMode === 'agent' ? t('detail.notify.agentHint') : notifyHint}</div>
        </div>
        ) : null}

        <div className="dsh-cron-field">
          <label>{t('detail.retry')}</label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input className="dsh-cron-input" type="number" min={0} max={99} value={retries}
              onChange={(event) => setRetries(Math.max(0, Math.min(99, Math.floor(Number(event.target.value) || 0))))}
              style={{ maxWidth: 80 }} />
            <span style={{ fontSize: 12, color: 'var(--cp-muted)' }}>{t('detail.retry.times')}</span>
            <input className="dsh-cron-input" type="number" min={1} max={86400} value={retryDelaySec}
              onChange={(event) => setRetryDelaySec(Math.max(1, Math.min(86400, Math.floor(Number(event.target.value) || 60))))}
              style={{ maxWidth: 100 }} />
            <span style={{ fontSize: 12, color: 'var(--cp-muted)' }}>{t('detail.retry.seconds')}</span>
          </div>
          <div className="dsh-cron-hint">{t('detail.retry.hint')}</div>
        </div>

        {!isNew ? (
          <div className="dsh-cron-field">
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{t('detail.logs')}</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button type="button" className="dsh-cron-btn" disabled={runBusy || busy}
                onClick={() => void runNow()}
                style={{ padding: '2px 10px', fontSize: 11 }}>
                {runBusy ? '…' : t('detail.runNow')}
              </button>
              <button type="button" className="dsh-cron-btn" disabled={logsBusy}
                onClick={() => void loadLogs()}
                style={{ padding: '2px 10px', fontSize: 11 }}>
                {t('detail.logs.refresh')}
              </button>
              {entry && entry.managed ? (
                <button type="button" className="dsh-cron-btn danger" disabled={logsBusy}
                  onClick={async () => {
                    if (window.confirm(t('detail.logs.clearConfirm'))) {
                      await api.clearLogs(entry)
                      void loadLogs()
                    }
                  }}
                  style={{ padding: '2px 8px', fontSize: 11 }}>
                  {t('detail.logs.clear')}
                </button>
              ) : null}
            </label>
            {runOutput !== null ? (
              <div className="dsh-cron-logbox" style={{ marginTop: 6 }}>
                <div className="dsh-cron-hint" style={{ color: runOutput.exitCode === 0 ? 'var(--cp-accent)' : 'var(--cp-danger)' }}>
                  {t('detail.runNow.exit')}: {runOutput.exitCode === null ? '—' : String(runOutput.exitCode)}
                </div>
                {runOutput.stdout !== '' ? (
                  <pre className="dsh-cron-log-pre">{runOutput.stdout.slice(0, 4000)}</pre>
                ) : null}
                {runOutput.stderr !== '' ? (
                  <pre className="dsh-cron-log-pre" style={{ color: 'var(--cp-danger)' }}>{runOutput.stderr.slice(0, 4000)}</pre>
                ) : null}
                {runOutput.stdout === '' && runOutput.stderr === '' ? (
                  <div className="dsh-cron-log-empty">{t('detail.runNow.empty')}</div>
                ) : null}
              </div>
            ) : null}
            <div className="dsh-cron-logbox" style={runOutput !== null ? { marginTop: 6 } : undefined}>
              {logsBusy && logs === null ? (
                <div className="dsh-cron-log-empty">…</div>
              ) : logs === null ? null : logs.path === null ? (
                <div className="dsh-cron-log-empty">
                  {entry?.managed ? t('detail.logs.empty.managed') : t('detail.logs.empty.system')}
                </div>
              ) : logs.lines.length === 0 ? (
                <div className="dsh-cron-log-empty">
                  {entry?.managed ? t('detail.logs.empty.managed') : ''}
                </div>
              ) : (
                <pre className="dsh-cron-log-pre">{logs.lines.slice().reverse().join('\n')}</pre>
              )}
            </div>
            {logs?.path !== null && logs?.path !== undefined ? (
              <div className="dsh-cron-hint" style={{ wordBreak: 'break-all' }}>{logs.path}</div>
            ) : null}
          </div>
        ) : null}

        <div className="dsh-cron-actions">
          <button type="button" className="dsh-cron-btn primary" disabled={busy}
            onClick={() => void save()}>{t('detail.save')}</button>
          {!isNew ? (
            <button type="button" className="dsh-cron-btn danger" disabled={busy}
              onClick={() => void remove()}>{t('detail.delete')}</button>
          ) : null}
          <button type="button" className="dsh-cron-btn" disabled={busy}
            onClick={onClose}>{t('detail.cancel')}</button>
          {message ? <span className={`dsh-cron-msg ${message.kind}`}>{message.text}</span> : null}
        </div>
      </div>
    </div>
  )
}
