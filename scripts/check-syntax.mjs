// Lightweight repository check: syntax for runtime, scripts and tests, plus
// JSON parsing for manifests/locales. No dependencies.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const files = ['index.js', 'client.js']
for (const directory of ['lib', 'scripts', 'tests']) {
  const absolute = path.join(root, directory)
  if (!fs.existsSync(absolute)) continue
  for (const name of fs.readdirSync(absolute)) {
    if (/\.(?:m?js)$/i.test(name)) files.push(path.join(directory, name))
  }
}
for (const file of files) {
  const absolute = path.join(root, file)
  const result = spawnSync(process.execPath, ['--check', absolute], { encoding: 'utf8' })
  if (result.status !== 0) {
    console.error(`语法检查失败：${file}\n${result.stderr || result.stdout}`)
    process.exit(1)
  }
}
const jsonFiles = ['package.json', 'locale/zh-CN.json', 'locale/en.json']
for (const file of jsonFiles) {
  try { JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')) } catch (error) {
    console.error(`JSON 解析失败：${file}\n${error.message}`)
    process.exit(1)
  }
}
console.log(`syntax OK (${files.length} JS files, ${jsonFiles.length} JSON files)`)
