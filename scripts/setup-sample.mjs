#!/usr/bin/env node
// Install the bundled fictional example into a real DSH workspace.
// The example files live in this repository, but the project data must be
// created under the workspace that the DSH session uses.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const pkgRoot = path.resolve(here, '..')
const args = process.argv.slice(2)
let root = ''
for (let index = 0; index < args.length; index++) {
  if (args[index] === '--help' || args[index] === '-h') {
    console.log('用法：node scripts/setup-sample.mjs --root <你的 DSH 会话工作区>')
    process.exit(0)
  }
  if (args[index] !== '--root') {
    console.error(`未知参数：${args[index]}\n用法：node scripts/setup-sample.mjs --root <你的 DSH 会话工作区>`)
    process.exit(2)
  }
  root = args[++index] || ''
}
if (!root) {
  console.error('请用 --root 指定你的 DSH 会话工作区（不是插件仓库目录）。\n例如：node scripts/setup-sample.mjs --root /path/to/your/dsh-workspace')
  process.exit(2)
}
const workspace = path.resolve(root)
if (!fs.existsSync(workspace) || !fs.statSync(workspace).isDirectory()) {
  console.error(`工作区不存在：${workspace}`)
  process.exit(1)
}
const setup = path.join(here, 'setup-project.mjs')
const guide = path.join(pkgRoot, 'examples/sample-guide')
const book = path.join(pkgRoot, 'examples/雾港来信.txt')
const result = spawnSync(process.execPath, [
  setup,
  '--root', workspace,
  '--title', '示例：雾港来信',
  '--subtitle', '读脉示例项目',
  '--guide', guide,
  '--book', book,
], { stdio: 'inherit' })
process.exit(result.status ?? 1)
