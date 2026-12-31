import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { parseMarkdownBlocks } from '../lib/markdown.js'
import { parseBookBuffer } from '../lib/importer.js'
import { loadGuide, parseGuideNote, clearGuideCache } from '../lib/guide.js'
import * as store from '../lib/store.js'
import { toolDefinitions } from '../lib/tools.js'
import { apply } from '../index.js'
import { REMOTE_METHOD_SPECS } from '../lib/remote-contract.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const pkgRoot = path.resolve(here, '..')

const noteOne = `---
tags:
  - 测试
集数: 1
updated: 2026-01-01
状态: 已精讲
---
# 第01集 · 试读一集

> **一句话**：先看骨架，再看算盘。
> **解说原文**：p1–p10

## 0. 本集要回答的问题

1. 第一个人为什么这样做？
2. 这笔钱最后从谁来？

## 1. 时间线校对

- **时间**：某年春天。
- **容易看错**：不要把两件事混成同一天。

## 2. 人物算盘

| 人物 | 此刻要什么 | 做了什么 | 结果/代价 |
|---|---|---|---|
| 甲 | 想保住位置 | 去查账 | 得罪了人 |
| 乙/丙 | 想把事压下去 | 提出新方案 | 百姓承担代价 |

## 3. 逐场精讲

### 3.1 开场（p1）

**剧情**

这是开场的事实。

**笔记作者的判断**

这是解读，不是事实。

**术语/背景**

- **票拟**：内阁对奏章拟处理意见。

### 3.2 对账（p2）

**剧情**

这是第二场。

## 4. 论证链

- **观察**：从细节推到结论。

## 7. 名词卡

- **批红**：皇帝用朱笔批示。
- **漕运改道**：把运粮的河道改到另一条水路。
`

const noteTwo = `---
集数: 2
updated: 2026-01-02
状态: 已精讲
---
# 第02集 · 试读续集

> **一句话**：第二集把上面的政策落到下面的人身上。

## 0. 本集要回答的问题

1. 政策怎样落到人身上？

## 2. 人物算盘

| 人物 | 此刻要什么 | 做了什么 | 结果/代价 |
|---|---|---|---|
| 甲 | 把差事办完 | 强推政策 | 失去人心 |
| 丁 | 保住百姓 | 挡回一刀 | 被记恨 |

## 3. 逐场精讲

### 3.1 踏青苗（p20）

**剧情**

第二集的事实。
`

const overview = `---
tags:
  - 测试
---
# 总览：读前地图

## 一、三条主线：钱、权、命

1. **钱**：国库亏空，所有事从这里开始。
2. **权**：谁签字，谁就负责。
3. **命**：代价最后由谁承担。

## 二、权力结构

### 一句话记住各方

- 皇帝：要钱、要名，不要担责。
- 清流：想用账本扳倒对方。

## 三、他的读法

1. **先看谁怕什么**。
2. **看程序**：票拟、批红、签字。

## 四、主要人物

| 人物 | 剧中身份 | 一句话看点 |
|---|---|---|
| 甲 | 首辅 | 想保住位置 |
| 乙 | 官员 | 敢说话 |
| 丙 | 官员 | 会算账 |
| 丁 | 地方官 | 想护住百姓 |

## 五、制度小卡

- **票拟**：内阁对奏章拟出处理意见。
- **批红**：皇帝用朱笔批。
`

const readme = `# 测试笔记

## 进度

- [x] [[第01集_试读一集|第01集]] 试读一集
- [x] [[第02集_试读续集|第02集]] 试读续集
- [ ] 第03集
- [ ] 第04集（上/下）
`

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-test-'))
  const guide = path.join(root, 'guide')
  fs.mkdirSync(guide, { recursive: true })
  fs.writeFileSync(path.join(guide, '00_总览：读前地图.md'), overview, 'utf8')
  fs.writeFileSync(path.join(guide, '第01集_试读一集.md'), noteOne, 'utf8')
  fs.writeFileSync(path.join(guide, '第02集_试读续集.md'), noteTwo, 'utf8')
  fs.writeFileSync(path.join(guide, 'README.md'), readme, 'utf8')
  const bookPath = path.join(root, '测试小说.txt')
  fs.writeFileSync(bookPath, '第一章 开始\n这是第一章的正文。\n第二章 继续\n这是第二章的正文。\n', 'utf8')
  clearGuideCache()
  store.setupProject(root, {
    title: '测试读脉',
    subtitle: '只用于自动化测试',
    guideDir: guide,
  })
  const imported = store.importBook(root, bookPath)
  store.setupProject(root, { bookId: imported.book.id })
  return { root, guide, bookPath, imported }
}

test('Markdown parser reads lists, tables and quotes without executing HTML', () => {
  const blocks = parseMarkdownBlocks('# 标题\n\n> **一句话**：引用\n\n1. 第一条\n2. 第二条\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<script>alert(1)</script>')
  assert.equal(blocks[0].type, 'heading')
  assert.equal(blocks[1].type, 'quote')
  assert.deepEqual(blocks[2], { type: 'list', ordered: true, items: ['第一条', '第二条'] })
  assert.equal(blocks[3].type, 'table')
  assert.deepEqual(blocks[3].rows, [['1', '2']])
  assert.equal(blocks.some((block) => block.type === 'html'), false)
})

test('guide note parsing extracts questions, calculus, concepts and the page map', () => {
  const note = parseGuideNote(noteOne, '第01集_试读一集.md')
  assert.equal(note.number, 1)
  assert.equal(note.theme, '试读一集')
  assert.equal(note.oneLine, '先看骨架，再看算盘。')
  assert.deepEqual(note.questions, ['第一个人为什么这样做？', '这笔钱最后从谁来？'])
  assert.equal(note.calculus.length, 2)
  assert.deepEqual({ ...note.calculus[0] }, { name: '甲', want: '想保住位置', did: '去查账', cost: '得罪了人' })
  const terms = note.concepts.map((concept) => concept.term)
  assert.ok(terms.includes('票拟'))
  assert.ok(terms.includes('批红'))
  assert.ok(terms.includes('漕运改道'))
  assert.equal(note.blocks.some((block) => block.type === 'heading' && block.level === 1), true)
})

test('txt parser splits Chinese chapter headings and handles Markdown headings', () => {
  const plain = parseBookBuffer({
    buffer: Buffer.from('第一章 开始\n正文一。\n第二章 继续\n正文二。\n', 'utf8'),
    filename: '书.txt',
  })
  assert.equal(plain.chapters.length, 2)
  assert.equal(plain.chapters[0].title, '第一章 开始')
  const markdown = parseBookBuffer({
    buffer: Buffer.from('# 书名\n\n## 第一章\n\n正文一。\n\n## 第二章\n\n正文二。', 'utf8'),
    filename: '书.md',
  })
  assert.equal(markdown.chapters.length, 2)
  assert.equal(markdown.title, '书名')
})

test('HTML and DOCX originals are parsed without third-party packages', () => {
  const html = '<html><head><title>网页书</title></head><body><h1>第一章 开始</h1><p>网页正文一。</p><h1>第二章 继续</h1><p>网页正文二。</p></body></html>'
  const web = parseBookBuffer({ buffer: Buffer.from(html, 'utf8'), filename: 'book.html' })
  assert.equal(web.format, 'html')
  assert.equal(web.title, '网页书')
  assert.equal(web.chapters.length, 2)
  assert.match(web.chapters[0].body, /网页正文一/)
  const docxPath = path.join(here, 'fixtures/sample.docx')
  const docx = parseBookBuffer({ buffer: fs.readFileSync(docxPath), filename: 'sample.docx' })
  assert.equal(docx.format, 'docx')
  assert.equal(docx.title, '示例 Word 书')
  assert.equal(docx.author, '读脉测试')
  assert.equal(docx.chapters.length, 2)
  assert.match(docx.chapters[1].body, /Word 第二章的正文/)
})

test('guide discovery accepts chapter, chN and numeric filenames', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-names-'))
  try {
    const guide = path.join(root, 'guide')
    fs.mkdirSync(guide, { recursive: true })
    fs.writeFileSync(path.join(guide, 'README.md'), '# 进度\n\n- [x] 第1章 开始\n- [ ] 第2章 继续\n- [ ] 第3章 收束\n', 'utf8')
    fs.writeFileSync(path.join(guide, '第1章_开始.md'), noteOne.replace('集数: 1', '章节: 1'), 'utf8')
    fs.writeFileSync(path.join(guide, 'ch02.md'), noteTwo.replace('集数: 2', 'chapter: 2'), 'utf8')
    fs.writeFileSync(path.join(guide, '00_总览.md'), overview, 'utf8')
    clearGuideCache()
    const loaded = loadGuide(root, { guideDir: guide })
    assert.equal(loaded.found, true)
    assert.deepEqual(loaded.episodes.map((episode) => episode.number), [1, 2, 3])
    assert.equal(loaded.episodes[0].hasNote, true)
    assert.equal(loaded.episodes[1].hasNote, true)
    assert.equal(loaded.episodes[2].hasNote, false)
    assert.equal(loaded.progress.noteCount, 2)
    assert.equal(loaded.progress.done, 1)
    assert.equal(loaded.map.lines.length, 3)
    const direct = parseGuideNote(noteOne.replace('集数: 1\n', ''), 'Chapter 07.md')
    assert.equal(direct.number, 7)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('generic character tables are accepted without the exact 人物算盘 heading', () => {
  const note = parseGuideNote(noteOne.replace('## 2. 人物算盘', '## 2. 人物动机').replace('集数: 1', '集数: 1'), '第01集_试读一集.md')
  assert.equal(note.calculus.length, 2)
  assert.equal(note.calculus[0].name, '甲')
})

test('store workflow keeps reading state, evidence and notes separate from the vault', () => {
  const { root, imported } = makeWorkspace()
  try {
    let snap = store.snapshot(root, { episode: 1 })
    assert.equal(snap.book.title, '测试小说')
    assert.equal(snap.guide.progress.noteCount, 2)
    assert.equal(snap.guide.progress.total, 4)
    assert.equal(snap.guide.episodes.length, 4)
    assert.deepEqual(snap.guide.map.lines.map((line) => line.label), ['钱', '权', '命'])
    assert.equal(snap.guide.map.factions.length, 2)
    assert.equal(snap.guide.characters.some((character) => character.name === '甲'), true)
    const a = snap.guide.characters.find((character) => character.name === '甲')
    assert.equal(a.episodes.length, 2)
    assert.equal(a.episodes[1].want, '把差事办完')

    const ep = store.getEpisodeData(root, 1)
    assert.equal(ep.hasNote, true)
    assert.ok(ep.blocks.length > 10)
    assert.equal(ep.raw, undefined)

    assert.match(store.getChapter(root, { bookId: imported.book.id, chapter: 1 }).text, /第一章的正文/)
    const hits = store.searchBook(root, { bookId: imported.book.id, query: '第二章' })
    assert.equal(hits[0].chapter, 2)
    assert.equal(store.setProgress(root, { bookId: imported.book.id, chapter: 2 }).currentChapter, 2)

    const created = store.saveThread(root, { episode: 1, item: {
      title: '甲到底在算什么？', question: '保住位置还是保住事？', kind: 'motivation',
      status: 'open', priority: 'high', plantedEpisode: 1, summary: '第一集想保住位置。',
    } })
    assert.equal(created.thread.latestEpisode, 1)
    store.appendEvidence(root, { id: created.thread.id, quote: '这是第二场。', source: 'guide', ref: 2, note: '后文对照' })
    store.saveThread(root, { episode: 1, item: { id: created.thread.id, summary: '第二集变成想把差事办完。' } })
    snap = store.snapshot(root, { episode: 2 })
    const thread = snap.reading.threads.find((item) => item.id === created.thread.id)
    assert.equal(thread.latestEpisode, 2)
    assert.equal(thread.evidence.length, 1)
    assert.equal(snap.recap.openThreads.length, 1)
    assert.equal(snap.recap.openThreads[0].title, '甲到底在算什么？')

    store.setQuestionState(root, { episode: 1, question: 1, status: 'half', answer: '大概是为了自己。' })
    store.setEpisodeState(root, { episode: 1, understanding: 'half', recap: '第一章在立规矩。' })
    store.saveNote(root, { item: { kind: 'question', source: 'novel', ref: 1, quote: '这是第一章的正文。', text: '这件事为什么从这里开始？' } })
    snap = store.snapshot(root, { episode: 1 })
    assert.equal(snap.recap.questions[0].status, 'half')
    assert.equal(snap.recap.episodeState.recap, '第一章在立规矩。')
    assert.equal(snap.recap.stuck.length, 1)
    assert.equal(snap.reading.notes.length, 1)
    const brief = store.buildAiBrief(root, { episode: 1 })
    assert.match(brief.text, /Q1 \[半懂\]/)
    assert.match(brief.text, /甲到底在算什么/)
    assert.match(brief.text, /剧情事实/)

    assert.throws(() => store.saveThread(root, { episode: 1, item: { title: '' } }), /标题/)
    assert.throws(() => store.saveThread(root, {
      episode: 1, item: { title: '坏线索', plantedEpisode: 2, resolvedEpisode: 1, status: 'resolved' },
    }), /不能早于/)
    assert.throws(() => store.saveNote(root, { item: { text: '', quote: '' } }), /至少要写/)
    store.deleteThread(root, created.thread.id)
    assert.equal(store.readReading(root).threads.length, 0)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('tool definitions use object schemas and execute against the same store', async () => {
  const { root } = makeWorkspace()
  try {
    const tools = toolDefinitions({ rootOf: async () => root })
    assert.deepEqual(tools.map((tool) => tool.name), [
      'reading_state', 'reading_guide', 'reading_source', 'reading_thread', 'reading_mark', 'reading_note',
    ])
    for (const tool of tools) {
      assert.equal(tool.parameters.type, 'object')
      assert.equal(tool.output.schema.type, 'object')
      assert.equal(typeof tool.execute, 'function')
    }
    const guideList = await tools.find((tool) => tool.name === 'reading_guide').execute({ action: 'list' }, {})
    assert.equal(guideList.ok, true)
    assert.match(guideList.text, /第01集\t\[精讲\] 试读一集/)
    const sourceSearch = await tools.find((tool) => tool.name === 'reading_source').execute({ action: 'search', query: '第二章' }, {})
    assert.match(sourceSearch.text, /第 2 节/)
    const created = await tools.find((tool) => tool.name === 'reading_thread').execute({
      action: 'create', title: '工具记的线索', planted_episode: 1, quote: '这是开场的事实。', source: 'guide', ref: 1,
    }, {})
    assert.equal(created.ok, true)
    assert.match(created.text, /已登记线索/)
    assert.equal(store.readReading(root).threads[0].by, 'assistant')
    const marked = await tools.find((tool) => tool.name === 'reading_mark').execute({
      action: 'question', episode: 1, question: 1, status: 'lost', answer: '还没想通。',
    }, {})
    assert.match(marked.text, /还卡着/)
    const brief = await tools.find((tool) => tool.name === 'reading_state').execute({ episode: 1 }, {})
    assert.match(brief.text, /工具记的线索/)
    const note = await tools.find((tool) => tool.name === 'reading_note').execute({
      action: 'create', text: '记一句。', source: 'novel', ref: 1, quote: '第一章的正文',
    }, {})
    assert.match(note.text, /已保存摘记/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('host entry registers six tools and the /read command', async () => {
  const { root } = makeWorkspace()
  const registered = []
  const commands = []
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { ensure: async () => root }
      if (name === 'commands') return { register(definition) { commands.push(definition); return () => {} } }
      return undefined
    },
    effect(fn) { fn() },
    tools: { register(definition) { registered.push(definition); return () => {} } },
    commands: { register(definition) { commands.push(definition); return () => {} } },
  }
  apply(ctx, {})
  assert.equal(registered.length, 6)
  assert.equal(commands.length, 1)
  assert.equal(commands[0].name, 'read')
  const result = await commands[0].handler({ rawInput: '/read status 1', agent: { id: 'test' } })
  assert.equal(result.kind, 'success')
  assert.match(result.text, /读完一集|阅读状态/)
  fs.rmSync(root, { recursive: true, force: true })
})

test('setup-project CLI initializes an arbitrary workspace from the bundled example', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-setup-'))
  try {
    const result = spawnSync(process.execPath, [
      path.join(pkgRoot, 'scripts/setup-project.mjs'),
      '--root', root,
      '--title', '示例：雾港来信',
      '--guide', path.join(pkgRoot, 'examples/sample-guide'),
      '--book', path.join(pkgRoot, 'examples/雾港来信.txt'),
    ], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr || result.stdout)
    assert.match(result.stdout, /读脉项目：示例：雾港来信/)
    const snap = store.snapshot(root, {})
    assert.equal(snap.project.title, '示例：雾港来信')
    assert.equal(snap.guide.found, true)
    assert.equal(snap.guide.progress.noteCount, 2)
    assert.deepEqual(snap.guide.map.lines.map((line) => line.label), ['信', '雾', '灯'])
    assert.equal(snap.guide.episodes[0].questions.length, 2)
    assert.equal(snap.guide.episodes[1].calculus.length, 4)
    assert.equal(snap.guide.concepts.length > 5, true)
    assert.equal(snap.book.title, '雾港来信')
    assert.equal(snap.book.chapterCount, 4)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('setup-sample writes the example into the requested DSH workspace, not the plugin folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-sample-'))
  try {
    const result = spawnSync(process.execPath, [
      path.join(pkgRoot, 'scripts/setup-sample.mjs'),
      '--root', root,
    ], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr || result.stdout)
    assert.equal(fs.existsSync(path.join(root, '.dsh-reading-pulse', 'project.json')), true)
    const snap = store.snapshot(root, {})
    assert.equal(snap.project.title, '示例：雾港来信')
    assert.equal(snap.guide.found, true)
    assert.equal(snap.guide.progress.noteCount, 2)
    assert.equal(snap.book.title, '雾港来信')
    assert.equal(snap.book.chapterCount, 4)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('published runtime and docs contain no personal identifiers or workstation paths', () => {
  const runtimeFiles = [
    'index.js', 'client.js',
    ...fs.readdirSync(path.join(pkgRoot, 'lib')).map((name) => path.join('lib', name)),
    ...fs.readdirSync(path.join(pkgRoot, 'src/client')).map((name) => path.join('src/client', name)),
  ]
  const privateData = /session-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\/Users\/[^/\s]+\/Desktop/
  for (const file of runtimeFiles) {
    const text = fs.readFileSync(path.join(pkgRoot, file), 'utf8')
    assert.equal(privateData.test(text), false, `${file} still contains a session id or workstation path`)
  }
  for (const file of ['README.md', 'docs/DETAIL.md', 'docs/GUIDE-FORMAT.md', 'package.json', 'CONTRIBUTING.md', 'SECURITY.md']) {
    const text = fs.readFileSync(path.join(pkgRoot, file), 'utf8')
    assert.equal(privateData.test(text), false, `${file} still contains a session id or workstation path`)
  }
})

test('client bundle and host contract expose the same remote methods', () => {
  const client = fs.readFileSync(path.join(pkgRoot, 'client.js'), 'utf8')
  const table = client.match(/const REMOTE_METHOD_SPECS = \[([\s\S]*?)\n    \]/)
  assert.ok(table, 'REMOTE_METHOD_SPECS block exists in client.js')
  const pairs = [...table[1].matchAll(/\['([^']+)',\s*(true|false)\]/g)].map((match) => [match[1], match[2] === 'true'])
  assert.deepEqual(pairs, REMOTE_METHOD_SPECS)
  assert.match(client, /id: 'reading-pulse\.view'/)
  assert.match(client, /conversation\.view/)
  assert.equal(client.includes('__RP_STYLE_TEXT__'), false)
  const manifest = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./remote'], './lib/remote.js')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.private, undefined)
  assert.equal(manifest.license, 'MIT')
  assert.match(manifest.repository.url, /github\.com\/feng-gugu\/dsh-reading-pulse/)
  assert.ok(manifest.files.includes('LICENSE'))
  assert.ok(manifest.files.includes('examples'))
})
