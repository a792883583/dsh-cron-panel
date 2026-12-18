import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { check, checkDeep, assertTestHome, finish, makeFakeCtx, callRoute } from './helpers.mjs'

assertTestHome()
const root = fileURLToPath(new URL('..', import.meta.url))

let mod
try {
  mod = await import('../lib/index.js')
  check('lib/index.js 可被 import', true)
} catch (error) {
  check('lib/index.js 可被 import', false, error instanceof Error ? error.message : String(error))
finish('smoke')
  process.exit(1)
}

check('导出 apply 函数', typeof mod.apply === 'function')
check('导出 inject 依赖数组', Array.isArray(mod.inject) && mod.inject.includes('webServer') && mod.inject.includes('subprocess'))
check('default 导出包含 apply 与 inject', mod.default?.apply === mod.apply && mod.default?.inject === mod.inject)
checkDeep('导出符号集合', Object.keys(mod).sort(), ['apply', 'default', 'inject'])

const clientPath = join(root, 'lib', 'client.js')
const clientText = existsSync(clientPath) ? readFileSync(clientPath, 'utf8') : ''
check('lib/client.js 由 ModuleLoader 包装', clientText.includes('window.__ModuleLoader__.load(') && clientText.includes('id: "dsh-cron-panel"'))
check('构建产物 sourcemap 存在', existsSync(join(root, 'lib', 'index.js.map')) && existsSync(join(root, 'lib', 'client.js.map')))

const registeredTools = []
let guidance = null
const fake = makeFakeCtx({
  services: {
    tools: {
      register(definition) {
        registeredTools.push(definition)
        return () => {}
      },
    },
    systemPrompt: {
      section(definition) {
        guidance = definition
        return () => {}
      },
      getSectionOrder: () => undefined,
    },
  },
})
mod.apply(fake.ctx)
check('apply 注册三个 effect（路由 / AI 工具 / 通知桥）', fake.effects.length === 3 && fake.effects.includes('dsh-cron-panel: /cron-panel routes') && fake.effects.includes('dsh-cron-panel: AI tools') && fake.effects.includes('dsh-cron-panel: notify bridge'))
check('apply 注册 /cron-panel 路由', fake.routes.length === 1 && fake.routes[0].kind === 'prefix' && fake.routes[0].path === '/cron-panel' && typeof fake.routes[0].handler === 'function')
checkDeep('apply 注册 5 个 AI 工具', registeredTools.map((definition) => definition.name), ['cron_panel_list', 'cron_panel_create', 'cron_panel_update', 'cron_panel_delete', 'cron_panel_logs'])
check('apply 注册 guidance', guidance?.name === 'tool:cron-panel' && typeof guidance?.text === 'string' && guidance.text.includes('cron_panel_list'))

const nextRes = await callRoute(fake.routes[0].handler, '/cron-panel/next', { expr: '*/15 * * * *' })
check('构建产物路由可计算 next', nextRes.json?.ok === true && nextRes.json.value.next.length === 5)

for (const dispose of fake.disposers) { try { dispose() } catch {} }
check('释放 effect 清理通知桥环境文件', !existsSync(join(process.env.HOME ?? '', '.local', 'share', 'dsh-cron-panel-bridge.env')))
finish('smoke')
