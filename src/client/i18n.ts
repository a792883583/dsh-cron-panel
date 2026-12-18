/**
 * 三语文案（中 / 英 / 西）。语言自动检测：优先跟随 DSH 平台语言（zh → 简体中文），
 * 其次浏览器语言（es → 西班牙语），其余默认简体中文。
 * @module dsh-cron-panel/client/i18n
 */

import { useSyncExternalStore } from 'react'

export type Lang = 'zh' | 'en' | 'es'

type Dict = Record<string, string>

const DICTS: Record<Lang, Dict> = {
  zh: {
    'rail.title': '查看定时任务',
    'panel.close': '关闭',
    'list.loading': '加载中…',
    'list.empty': '暂无定时任务',
    'list.hint': '点击任务可编辑 · 顶部右上角可新建 · 按 Esc 关闭',
    'empty.managed': '暂无 DSH 任务',
    'panel.title': '定时任务',
    'panel.collapse': '收起',
    'panel.expand': '展开',
    'panel.add': '新增定时任务',
    'panel.empty': '暂无自定义定时任务',
    'section.dsh': 'DSH 定时任务',
    'section.system': '系统定时任务',
    'empty.system': '暂无系统定时任务',
    'dsh.hint.title': '在对话中创建',
    'dsh.hint.body': '让助手创建定时提醒，例如：“每天上午 9 点提醒我站一会”。创建的提醒会自动出现在这里。',
    'dsh.hint.pending': '（当前会话的提醒列表将在后续版本展示）',
    'detail.title.new': '新增定时任务',
    'detail.title.edit': '定时任务详情',
    'detail.close': '关闭',
    'detail.description': '描述',
    'detail.description.placeholder': '例如：每天备份数据库',
    'detail.expr': 'Cron 表达式',
    'detail.preset': '常用预设',
    'detail.command': '命令',
    'detail.command.placeholder': '例如：/usr/local/bin/backup.sh',
    'detail.mode': '任务模式',
    'detail.mode.shell': '💻 系统命令 (Bash / Shell)',
    'detail.mode.agent': '🤖 Agent Prompt 自动化',
    'detail.agentPrompt.placeholder': '例如：分析当前 git 仓库今日提交并生成工作简报',
    'detail.agentPrompt.hint': '到点由 DSH 在后台无头拉起会话执行该 Prompt，并将结果自动记录与推送',
    'detail.enabled': '启用',
    'detail.notify': '完成后通知（主动推送）',
    'detail.next': '接下来运行',
    'detail.runNow': '立即运行',
    'detail.retry': '失败自动重试',
    'detail.retry.times': '次',
    'detail.retry.seconds': '秒后重试',
    'detail.retry.hint': '任务失败后自动重试（0 次 = 不重试；间隔为两次尝试之间的等待秒数）',
    'detail.runNow.exit': '退出码',
    'detail.runNow.empty': '（无输出）',
    'detail.notify.placeholder': '目标（telegram=chatId；discord=channelId；企微=userid/群ID；email=收件地址）',
    'detail.notify.hint': '任务执行结束后通过 dsh-message-gateway 推送（需先在侧栏「消息平台」连接该平台；QQ 不支持主动推送）',
    'detail.notify.group.dsh': 'DSH 连接器（使用 DSH 内已授权的连接）',
    'detail.notify.group.gateway': '消息平台（dsh-message-gateway）',
    'detail.notify.placeholder.dsh-feishu': '飞书会话 ID（oc_…）',
    'detail.notify.placeholder.dsh-wecom': '企微会话 ID（单聊 userid 或群 ID）',
    'detail.notify.placeholder.dsh-dingtalk': '群名称 / 群 ID；单聊写 user:姓名',
    'detail.notify.hint.dsh-feishu': '通过 DSH 飞书连接器（lark-cli）主动发送；任务执行时需保持连接器已连接。',
    'detail.notify.hint.dsh-wecom': '通过 DSH 企业微信连接器（wecom-cli 智能机器人）发送 Markdown；任务执行时需保持已授权。',
    'detail.notify.hint.dsh-dingtalk': '通过 DSH 钉钉连接器（dws）发送；默认发给群，user:姓名 发给个人。需保持连接器已连接。',
    'detail.notify.agentHint': 'Agent Prompt 任务不触发此处自动推送（agent 会话本身就会输出消息，避免重复推送）。如需提醒，请在 Agent Prompt 内调用企微推送工具。',
    'detail.save': '保存',
    'detail.delete': '删除',
    'detail.delete.confirm': '确认删除该定时任务？',
    'detail.cancel': '取消',
    'preset.custom': '自定义',
    'preset.everyMinute': '每分钟 (* * * * *)',
    'preset.every5Min': '每 5 分钟 (*/5 * * * *)',
    'preset.every15Min': '每 15 分钟 (*/15 * * * *)',
    'preset.every30Min': '每 30 分钟 (*/30 * * * *)',
    'preset.hourly': '每小时整点 (0 * * * *)',
    'preset.workdayMorning': '工作日早 9:00 (0 9 * * 1-5)',
    'preset.daily': '每天午夜 00:00 (0 0 * * *)',
    'preset.weekly': '每周一 00:00 (0 0 * * 1)',
    'preset.monthly': '每月 1 日 00:00 (0 0 1 * *)',
    'msg.saved': '已保存',
    'msg.deleted': '已删除',
    'msg.created': '已创建',
    'err.invalid': '请填写 cron 表达式和命令',
    'err.invalid.expr': '请填写 cron 表达式',
    'err.invalid.command': '请填写命令',
    'err.invalid.agentPrompt': '请填写 Agent Prompt',
    'err.load': '加载定时任务失败',
    'err.save': '保存失败',
    'expr.hint': '分 时 日 月 周，如 */5 * * * *',
    'nl.label': '自然语言（可选）',
    'nl.placeholder': '例如：每天上午 9 点运行备份',
    'nl.preview': '识别为',
    'nl.unrecognized': '未能识别，请手动填写表达式',
    'nl.taskFilled': '已自动填入 Agent Prompt',
    'nl.pending': 'AI 解析中…（使用默认模型，准确度更高）',
    'detail.logs': '执行记录',
    'detail.logs.refresh': '刷新',
    'detail.logs.clear': '清空日志',
    'detail.logs.clearConfirm': '确认清空该任务的执行日志？',
    'detail.logs.empty.managed': '暂无执行记录，任务执行后自动记录',
    'detail.logs.empty.system': '该命令未重定向日志，无法查看执行记录',
    'connector.feishu': '飞书',
    'connector.wecom': '企业微信',
    'connector.dingtalk': '钉钉',
    'connector.state.connected': '已连接',
    'connector.state.checking': '检查中…',
    'connector.state.disconnected': '未连接',
    'connector.state.unavailable': '不可用',
    'connector.state.missing': '未开启',
  },
  en: {
    'rail.title': 'Scheduled tasks',
    'panel.close': 'Close',
    'list.loading': 'Loading…',
    'list.empty': 'No scheduled tasks',
    'list.hint': 'Click a task to edit · click + to create · Esc to close',
    'empty.managed': 'No DSH tasks',
    'panel.title': 'Scheduled tasks',
    'panel.collapse': 'Collapse',
    'panel.expand': 'Expand',
    'panel.add': 'New scheduled task',
    'panel.empty': 'No custom cron tasks',
    'section.dsh': 'DSH tasks',
    'section.system': 'System tasks',
    'empty.system': 'No system tasks',
    'dsh.hint.title': 'Create in chat',
    'dsh.hint.body': 'Ask the assistant to schedule a reminder, e.g. “remind me to stand up at 9am every day”. Reminders created this way appear here.',
    'dsh.hint.pending': '(Reminder list for the current session ships in a later version)',
    'detail.title.new': 'New scheduled task',
    'detail.title.edit': 'Task details',
    'detail.close': 'Close',
    'detail.description': 'Description',
    'detail.description.placeholder': 'e.g. daily database backup',
    'detail.expr': 'Cron expression',
    'detail.preset': 'Presets',
    'detail.command': 'Command',
    'detail.command.placeholder': 'e.g. /usr/local/bin/backup.sh',
    'detail.mode': 'Task mode',
    'detail.mode.shell': '💻 System Command (Bash / Shell)',
    'detail.mode.agent': '🤖 Agent Prompt Automation',
    'detail.agentPrompt.placeholder': 'e.g. summarize today git commits and generate daily brief',
    'detail.agentPrompt.hint': 'Automatically boots an agent session in background to execute this prompt and pushes result',
    'detail.enabled': 'Enabled',
    'detail.notify': 'Notify on completion (push)',
    'detail.next': 'Next runs',
    'detail.runNow': 'Run now',
    'detail.retry': 'Retry on failure',
    'detail.retry.times': 'times',
    'detail.retry.seconds': 's delay',
    'detail.retry.hint': 'Retry automatically on failure (0 = no retry; delay is seconds between attempts)',
    'detail.runNow.exit': 'Exit code',
    'detail.runNow.empty': '(no output)',
    'detail.notify.placeholder': 'Target (telegram=chatId; discord=channelId; wecom=userid/group id; email=address)',
    'detail.notify.hint': 'Push through dsh-message-gateway after the task finishes (connect the platform in Message platforms first; QQ has no active push)',
    'detail.notify.group.dsh': 'DSH connectors (use the account authorized in DSH)',
    'detail.notify.group.gateway': 'Message platforms (dsh-message-gateway)',
    'detail.notify.placeholder.dsh-feishu': 'Feishu chat ID (oc_…)',
    'detail.notify.placeholder.dsh-wecom': 'WeCom chat ID (userid for DM or group ID)',
    'detail.notify.placeholder.dsh-dingtalk': 'Group name / ID; use user:<name> for a direct message',
    'detail.notify.hint.dsh-feishu': 'Sent via the DSH Feishu connector (lark-cli); keep the connector connected when the task runs.',
    'detail.notify.hint.dsh-wecom': 'Sent as Markdown via the DSH WeCom connector (wecom-cli smart bot); keep it authorized when the task runs.',
    'detail.notify.hint.dsh-dingtalk': 'Sent via the DSH DingTalk connector (dws); groups by default, use user:<name> for a DM. Keep the connector connected.',
    'detail.notify.agentHint': 'Agent Prompt tasks skip this auto-push (the agent session itself emits messages; pushing them again would be redundant). To notify, ask the agent to call the WeCom push tool in the prompt.',
    'detail.save': 'Save',
    'detail.delete': 'Delete',
    'detail.delete.confirm': 'Delete this scheduled task?',
    'detail.cancel': 'Cancel',
    'preset.custom': 'Custom',
    'preset.everyMinute': 'Every minute (* * * * *)',
    'preset.every5Min': 'Every 5 mins (*/5 * * * *)',
    'preset.every15Min': 'Every 15 mins (*/15 * * * *)',
    'preset.every30Min': 'Every 30 mins (*/30 * * * *)',
    'preset.hourly': 'Hourly (0 * * * *)',
    'preset.workdayMorning': 'Workdays 09:00 AM (0 9 * * 1-5)',
    'preset.daily': 'Daily at 00:00 (0 0 * * *)',
    'preset.weekly': 'Weekly (Mon 00:00) (0 0 * * 1)',
    'preset.monthly': 'Monthly (1st, 00:00) (0 0 1 * *)',
    'msg.saved': 'Saved',
    'msg.deleted': 'Deleted',
    'msg.created': 'Created',
    'err.invalid': 'Fill in a cron expression and a command',
    'err.invalid.expr': 'Fill in a cron expression',
    'err.invalid.command': 'Fill in a command',
    'err.invalid.agentPrompt': 'Fill in an Agent Prompt',
    'err.load': 'Failed to load tasks',
    'err.save': 'Failed to save',
    'expr.hint': 'min hour day month weekday, e.g. */5 * * * *',
    'nl.label': 'Natural language (optional)',
    'nl.placeholder': 'e.g. run backup every day at 9am',
    'nl.preview': 'Parsed as',
    'nl.unrecognized': 'Could not parse — fill in the expression manually',
    'nl.taskFilled': 'Auto-filled into Agent Prompt',
    'nl.pending': 'AI parsing… (uses the default model for better accuracy)',
    'detail.logs': 'Execution log',
    'detail.logs.refresh': 'Refresh',
    'detail.logs.clear': 'Clear logs',
    'detail.logs.clearConfirm': 'Are you sure you want to clear execution logs for this task?',
    'detail.logs.empty.managed': 'No logs yet — recorded automatically after each run',
    'detail.logs.empty.system': 'This command does not redirect output to a log file',
    'connector.feishu': 'Feishu',
    'connector.wecom': 'WeCom',
    'connector.dingtalk': 'DingTalk',
    'connector.state.connected': 'Connected',
    'connector.state.checking': 'Checking…',
    'connector.state.disconnected': 'Not connected',
    'connector.state.unavailable': 'Unavailable',
    'connector.state.missing': 'Not enabled',
  },
  es: {
    'rail.title': 'Tareas programadas',
    'panel.close': 'Cerrar',
    'list.loading': 'Cargando…',
    'list.empty': 'Sin tareas programadas',
    'list.hint': 'Haz clic en una tarea para editarla · clic en + para crear · Esc para cerrar',
    'empty.managed': 'Sin tareas DSH',
    'panel.title': 'Tareas programadas',
    'panel.collapse': 'Contraer',
    'panel.expand': 'Expandir',
    'panel.add': 'Nueva tarea programada',
    'panel.empty': 'No hay tareas cron personalizadas',
    'section.dsh': 'Tareas de DSH',
    'section.system': 'Tareas del sistema',
    'empty.system': 'No hay tareas del sistema',
    'dsh.hint.title': 'Crear en el chat',
    'dsh.hint.body': 'Pide al asistente que programe un recordatorio, p. ej. “recuérdame levantarme a las 9 de la mañana cada día”. Los recordatorios creados aparecerán aquí.',
    'dsh.hint.pending': '(La lista de recordatorios de la sesión actual llegará en una versión posterior)',
    'detail.title.new': 'Nueva tarea programada',
    'detail.title.edit': 'Detalles de la tarea',
    'detail.close': 'Cerrar',
    'detail.description': 'Descripción',
    'detail.description.placeholder': 'p. ej. copia de seguridad diaria',
    'detail.expr': 'Expresión cron',
    'detail.preset': 'Preajustes',
    'detail.command': 'Comando',
    'detail.command.placeholder': 'p. ej. /usr/local/bin/backup.sh',
    'detail.mode': 'Modo de tarea',
    'detail.mode.shell': '💻 Comando del sistema (Bash / Shell)',
    'detail.mode.agent': '🤖 Automatización con Prompt del Agente',
    'detail.agentPrompt.placeholder': 'p. ej. resumir los commits de git de hoy y generar un informe',
    'detail.agentPrompt.hint': 'Inicia automáticamente una sesión del agente en segundo plano para ejecutar el prompt y enviar el resultado',
    'detail.enabled': 'Habilitada',
    'detail.notify': 'Notificar al finalizar (push)',
    'detail.next': 'Próximas ejecuciones',
    'detail.runNow': 'Ejecutar ahora',
    'detail.retry': 'Reintentar al fallar',
    'detail.retry.times': 'veces',
    'detail.retry.seconds': 's de espera',
    'detail.retry.hint': 'Reintenta automáticamente al fallar (0 = sin reintento; espera en segundos entre intentos)',
    'detail.runNow.exit': 'Código de salida',
    'detail.runNow.empty': '(sin salida)',
    'detail.notify.placeholder': 'Destino (telegram=chatId; discord=channelId; wecom=userid/ID de grupo; email=correo)',
    'detail.notify.hint': 'Envía el resultado mediante dsh-message-gateway al finalizar (conecta la plataforma en Plataformas de mensajería; QQ no admite push activo)',
    'detail.notify.group.dsh': 'Conectores DSH (cuenta autorizada en DSH)',
    'detail.notify.group.gateway': 'Plataformas de mensajería (dsh-message-gateway)',
    'detail.notify.placeholder.dsh-feishu': 'ID de chat de Feishu (oc_…)',
    'detail.notify.placeholder.dsh-wecom': 'ID de chat de WeCom (userid para MD o ID de grupo)',
    'detail.notify.placeholder.dsh-dingtalk': 'Nombre/ID del grupo; use user:<nombre> para mensaje directo',
    'detail.notify.hint.dsh-feishu': 'Se envía con el conector Feishu de DSH (lark-cli); mantén el conector conectado al ejecutarse la tarea.',
    'detail.notify.hint.dsh-wecom': 'Se envía como Markdown con el conector WeCom de DSH (bot inteligente wecom-cli); mantenlo autorizado al ejecutarse.',
    'detail.notify.hint.dsh-dingtalk': 'Se envía con el conector DingTalk de DSH (dws); por defecto al grupo, use user:<nombre> para MD. Mantén el conector conectado.',
    'detail.notify.agentHint': 'Las tareas Agent Prompt omiten este push automático (la sesión del agente ya emite mensajes; reenviarlos duplicaría). Para notificar, pide al agente que llame a la herramienta de push de WeCom dentro del prompt.',
    'detail.save': 'Guardar',
    'detail.delete': 'Eliminar',
    'detail.delete.confirm': '¿Eliminar esta tarea programada?',
    'detail.cancel': 'Cancelar',
    'preset.custom': 'Personalizado',
    'preset.everyMinute': 'Cada minuto (* * * * *)',
    'preset.every5Min': 'Cada 5 minutos (*/5 * * * *)',
    'preset.every15Min': 'Cada 15 minutos (*/15 * * * *)',
    'preset.every30Min': 'Cada 30 minutos (*/30 * * * *)',
    'preset.hourly': 'Cada hora (0 * * * *)',
    'preset.workdayMorning': 'Días laborables 09:00 AM (0 9 * * 1-5)',
    'preset.daily': 'Diario a las 00:00 (0 0 * * *)',
    'preset.weekly': 'Semanal (lun 00:00) (0 0 * * 1)',
    'preset.monthly': 'Mensual (día 1, 00:00) (0 0 1 * *)',
    'msg.saved': 'Guardado',
    'msg.deleted': 'Eliminado',
    'msg.created': 'Creado',
    'err.invalid': 'Rellena la expresión cron y el comando',
    'err.invalid.expr': 'Rellena la expresión cron',
    'err.invalid.command': 'Rellena el comando',
    'err.invalid.agentPrompt': 'Rellena el Agent Prompt',
    'err.load': 'Error al cargar las tareas',
    'err.save': 'Error al guardar',
    'expr.hint': 'min hora día mes semana, p. ej. */5 * * * *',
    'nl.label': 'Lenguaje natural (opcional)',
    'nl.placeholder': 'p. ej. ejecutar copia cada día a las 9am',
    'nl.preview': 'Interpretado como',
    'nl.unrecognized': 'No se pudo interpretar — rellena la expresión manualmente',
    'nl.taskFilled': 'Rellenado automáticamente en Agent Prompt',
    'nl.pending': 'Analizando con IA… (usa el modelo por defecto, mayor precisión)',
    'detail.logs': 'Registro de ejecución',
    'detail.logs.refresh': 'Actualizar',
    'detail.logs.clear': 'Limpiar registros',
    'detail.logs.clearConfirm': '¿Seguro que desea limpiar los registros de esta tarea?',
    'detail.logs.empty.managed': 'Aún sin registros — se graban automáticamente tras cada ejecución',
    'detail.logs.empty.system': 'Este comando no redirige la salida a un archivo de registro',
    'connector.feishu': 'Feishu',
    'connector.wecom': 'WeCom',
    'connector.dingtalk': 'DingTalk',
    'connector.state.connected': 'Conectado',
    'connector.state.checking': 'Comprobando…',
    'connector.state.disconnected': 'Sin conexión',
    'connector.state.unavailable': 'No disponible',
    'connector.state.missing': 'No habilitado',
  },
}

/** 平台 locale 服务的结构面孔（见 index.ts）。 */
interface LocaleService {
  getLocale(): { active: string }
  subscribe(fn: () => void): () => void
}

let locale: LocaleService | null = null
let lang: Lang = 'zh'
let revision = 0
const listeners = new Set<() => void>()

function notify(): void {
  revision += 1
  for (const fn of listeners) fn()
}

function detectLang(): Lang {
  const active = locale?.getLocale().active
  if (active === 'zh') return 'zh'
  const nav = (navigator.language || '').toLowerCase()
  if (nav.startsWith('es')) return 'es'
  if (active === 'en') return 'en'
  if (nav.startsWith('zh')) return 'zh'
  return 'zh'
}

/** 接入平台 locale 服务；从 client 入口调用一次。 */
export function initI18n(service: LocaleService): void {
  if (locale === service) return
  locale = service
  lang = detectLang()
  service.subscribe(() => {
    const next = detectLang()
    if (next !== lang) {
      lang = next
      notify()
    }
  })
}

const subscribe = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const getSnapshot = (): number => revision

/** 翻译；缺失的 key 回退到中文。 */
export function t(key: string): string {
  return DICTS[lang][key] ?? DICTS.zh[key] ?? key
}

/** React hook：语言切换时触发重渲染；返回的 t() 为模块级稳定引用。 */
export function useT(): (key: string) => string {
  useSyncExternalStore(subscribe, getSnapshot)
  return t
}
