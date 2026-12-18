// 一键测试入口：打包内部模块、构建插件产物，在临时 HOME 下跑 unit / integration / smoke。
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const tempRoot = mkdtempSync(join(tmpdir(), 'dsh-cron-panel-test-'))
const home = join(tempRoot, 'home')
mkdirSync(home, { recursive: true })
const totals = { passed: 0, failed: 0 }
let allOk = true

function runNode(label, args, env) {
  console.log('\n▶ ' + label)
  const result = spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  if (result.error) {
    console.error(result.error)
    return false
  }
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  const summary = result.stdout.match(/^\[(unit|integration|smoke|connectors)\] (\d+) passed, (\d+) failed$/m)
  if (summary !== null) {
    totals.passed += Number(summary[2])
    totals.failed += Number(summary[3])
  }
  const ok = result.status === 0
  if (!ok) console.error('✗ ' + label + ' failed (exit ' + result.status + ')')
  return ok
}

try {
  const packed = join(tempRoot, 'internal.mjs')
  console.log('▶ bundle tests')
  await build({
    entryPoints: [join(root, 'tests', 'internal-entry.ts')],
    outfile: packed,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    logLevel: 'warning',
  })
  if (!runNode('build', [join(root, 'scripts', 'build.mjs')], process.env)) allOk = false
  const env = { ...process.env, HOME: home, USERPROFILE: home, CRON_TEST_HOME: home, DSH_HOME: join(home, '.dsh'), TZ: 'UTC' }
  for (const name of ['unit', 'integration', 'smoke', 'connectors']) {
    if (!runNode(name, [join(root, 'tests', name + '.test.mjs'), packed], env)) allOk = false
  }
} catch (error) {
  allOk = false
  console.error(error)
} finally {
  rmSync(tempRoot, { recursive: true, force: true })
}

if (allOk && totals.failed === 0) {
  console.log('\n✅ npm test: ' + totals.passed + ' passed, 0 failed')
} else {
  console.error('\n❌ npm test: ' + totals.passed + ' passed, ' + totals.failed + ' failed')
  process.exitCode = 1
}
