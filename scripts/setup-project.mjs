#!/usr/bin/env node
// Initialize a reading project in any DSH workspace:
//   node scripts/setup-project.mjs --root <workspace> --guide <notes-dir> [--book <book-file>] [--title <name>]
// The guide directory is read in place and never modified. Imported books live
// in <workspace>/.dsh-reading-pulse/books/<content-hash>/.

import fs from 'node:fs'
import path from 'node:path'
import { importBook, readProject, setupProject, snapshot } from '../lib/store.js'

const HELP = `读脉 · 项目初始化

用法：
  node scripts/setup-project.mjs --root <工作区> --guide <解说笔记目录> [选项]

必填：
  --guide <目录>        Markdown 解说笔记目录（相对工作区或绝对路径；只读）

选项：
  --root <目录>          DSH 工作区，默认当前目录
  --book <文件>          要导入的原著；支持 EPUB / TXT / MD / HTML / DOCX，
                         以及本机有可选转换器时的 PDF / AZW3 / MOBI 等
  --title <书名>         项目显示名；默认沿用已有值或笔记目录名
  --subtitle <说明>      副标题；默认沿用已有值
  --help                 显示本帮助

示例：
  node scripts/setup-project.mjs \\
    --root /path/to/workspace \\
    --title "示例：雾港来信" \\
    --guide examples/sample-guide \\
    --book examples/雾港来信.txt

说明：
  1. 初始化只写 <工作区>/.dsh-reading-pulse/，不会改写笔记与原始书文件。
  2. 笔记格式见 docs/GUIDE-FORMAT.md；文件名支持 第01集_、第1章_、Chapter 01、ch01、01.md 等。
  3. 没有任何起始线索或默认答案；阅读状态由读者自己建立。
`

function parseArgs(argv) {
  const result = { root: process.cwd() }
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index]
    if (token === '--help' || token === '-h') return { help: true }
    if (!['--root', '--guide', '--book', '--title', '--subtitle'].includes(token)) {
      throw new Error(`未知参数：${token}\n\n${HELP}`)
    }
    const value = argv[++index]
    if (!value || value.startsWith('--')) throw new Error(`参数 ${token} 缺少值。`)
    result[token.slice(2)] = value
  }
  return result
}

function run() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
  if (args.help) {
    console.log(HELP)
    return
  }
  if (!args.guide) {
    console.error(`缺少 --guide。\n\n${HELP}`)
    process.exit(2)
  }

  const root = path.resolve(args.root)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`工作区不存在：${root}`)
  }
  const guidePath = path.resolve(root, args.guide)
  if (!fs.existsSync(guidePath) || !fs.statSync(guidePath).isDirectory()) {
    throw new Error(`解说笔记目录不存在：${guidePath}`)
  }
  const relativeGuide = path.relative(root, guidePath)
  const guideDir = relativeGuide && !relativeGuide.startsWith('..') && !path.isAbsolute(relativeGuide)
    ? relativeGuide
    : guidePath
  const existing = readProject(root)
  const title = args.title || existing?.title || path.basename(guidePath) || '读脉'
  const subtitle = args.subtitle ?? existing?.subtitle ?? '解说笔记 × 原著对照'

  let imported = null
  if (args.book) {
    const bookPath = path.resolve(root, args.book)
    if (!fs.existsSync(bookPath)) throw new Error(`找不到原著文件：${bookPath}`)
    imported = importBook(root, bookPath)
    console.log(imported.message)
  }
  const project = setupProject(root, {
    title,
    subtitle,
    guideDir,
    bookId: imported?.book?.id ?? existing?.bookId ?? null,
  })
  const data = snapshot(root, {})
  console.log(`读脉项目：${project.title}${project.subtitle ? `（${project.subtitle}）` : ''}`)
  console.log(`解说笔记：${guideDir}（只读）；已发现 ${data.guide.progress.noteCount} 篇指南，进度勾选 ${data.guide.progress.done}/${data.guide.progress.total}。`)
  console.log(data.book
    ? `原著：《${data.book.title}》${data.book.author ? ` / ${data.book.author}` : ''}，${data.book.chapterCount} 节，当前从第 ${data.book.currentChapter} 节开始。`
    : '原著：尚未导入；可以在读脉的“原著”页选择本地文件。')
  console.log('现在打开目标 DSH 会话，在顶部视图标签里点“读脉”。')
}

try {
  run()
} catch (error) {
  console.error(`初始化失败：${error?.message ?? error}`)
  process.exit(1)
}
