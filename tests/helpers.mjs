// 测试公共工具：check 汇总、隔离 HOME 守卫、假 runner / ctx / req-res。
import { homedir } from 'node:os'
import { isDeepStrictEqual } from 'node:util'

let passed = 0
let failed = 0

const show = (value) => {
  if (value instanceof Error) return value.message
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

export function check(name, cond, extra = '') {
  if (cond) {
    passed += 1
    console.log(`  ✅ ${name}`)
  } else {
    failed += 1
    console.log(`  ❌ ${name}${extra === '' ? '' : ` — ${extra}`}`)
  }
}

export function checkDeep(name, actual, expected) {
  check(name, isDeepStrictEqual(actual, expected), `got ${show(actual)}, want ${show(expected)}`)
}

export async function rejects(name, fn, fragment) {
  try {
    await fn()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    check(name, fragment === undefined || message.includes(fragment), `threw: ${message}`)
    return
  }
  check(name, false, 'expected rejection but resolved')
}

export function throws(name, fn, fragment) {
  try {
    fn()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    check(name, fragment === undefined || message.includes(fragment), `threw: ${message}`)
    return
  }
  check(name, false, 'expected throw but returned')
}

export function assertTestHome() {
  const expected = process.env.CRON_TEST_HOME
  if (!expected) throw new Error('CRON_TEST_HOME missing: run via npm test')
  if (homedir() !== expected) throw new Error(`HOME is not isolated: ${homedir()} != ${expected}`)
  return expected
}

export function finish(label) {
  console.log(`\n[${label}] ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
  return failed
}

/** 内存 crontab 假 runner；initial=null 模拟「no crontab」。 */
export function makeFakeRunner(initial = null, options = {}) {
  let text = initial
  let exists = initial !== null
  const calls = []
  return {
    calls,
    get text() {
      return text
    },
    get exists() {
      return exists
    },
    async run(argv, stdin) {
      calls.push({ argv: [...argv], stdin })
      if (argv.length === 1 && argv[0] === '-l') {
        if (options.failRead) return { exitCode: 1, stdout: '', stderr: options.failRead }
        if (!exists) return { exitCode: 1, stdout: '', stderr: 'crontab: no crontab for tester' }
        return { exitCode: 0, stdout: text, stderr: '' }
      }
      if (argv.length === 1 && argv[0] === '-') {
        if (options.failWrite) return { exitCode: 1, stdout: '', stderr: options.failWrite }
        text = stdin ?? ''
        exists = true
        return { exitCode: 0, stdout: '', stderr: '' }
      }
      return { exitCode: 2, stdout: '', stderr: `unexpected argv: ${argv.join(' ')}` }
    },
    reads() {
      return calls.filter((call) => call.argv.length === 1 && call.argv[0] === '-l')
    },
    writes() {
      return calls.filter((call) => call.argv.length === 1 && call.argv[0] === '-')
    },
  }
}

/** 最小 fake ctx：捕获 effect / webServer.register 与注入的服务。 */
export function makeFakeCtx({ services = {}, subprocess } = {}) {
  const routes = []
  const effects = []
  const disposers = []
  const ctx = {
    get(name) {
      return Object.prototype.hasOwnProperty.call(services, name) ? services[name] : undefined
    },
    effect(execute, label) {
      effects.push(label)
      const result = execute()
      if (typeof result === 'function') disposers.push(result)
      return result
    },
    webServer: {
      register(route) {
        routes.push(route)
        return () => {
          route.disposed = true
        }
      },
    },
  }
  if (subprocess !== undefined) ctx.subprocess = subprocess
  return { ctx, routes, effects, disposers }
}

export function makeFakeSubprocess({ exitCode = 0, stdout = '', stderr = '' } = {}) {
  const calls = []
  return {
    calls,
    spawn(spec) {
      calls.push(spec)
      return {
        done: Promise.resolve({ exitCode }),
        collected: {
          stdout: { readFrom: () => ({ text: stdout }) },
          stderr: { readFrom: () => ({ text: stderr }) },
        },
      }
    },
  }
}

export function makeReq(method, url, body) {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)
  const chunks = text === '' ? [] : [Buffer.from(text)]
  return {
    method,
    url,
    destroyed: false,
    destroy() {
      this.destroyed = true
    },
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk
    },
  }
}

export function makeRes() {
  return {
    statusCode: 200,
    headers: undefined,
    body: '',
    ended: false,
    writeHead(status, headers) {
      this.statusCode = status
      this.headers = headers
    },
    end(chunk) {
      if (chunk !== undefined) this.body += String(chunk)
      this.ended = true
    },
  }
}

export async function callRoute(handler, path, body, method = 'POST') {
  const req = makeReq(method, path, body)
  const res = makeRes()
  await handler(req, res)
  let json = null
  try {
    json = JSON.parse(res.body)
  } catch {
    json = null
  }
  return { status: res.statusCode, headers: res.headers, body: res.body, json, req, res }
}
