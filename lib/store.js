// Workspace-backed storage for 读脉. Original texts and the reader's own
// comprehension state live in .dsh-reading-pulse/; the Obsidian guide folder
// is read in place and never modified.

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { parseBookFile } from './importer.js'
import { loadGuide, loadEpisode, readOverviewRaw, searchGuide } from './guide.js'

export const DATA_DIR_NAME = '.dsh-reading-pulse'
export const VERSION = '0.1.0'
const MAX_CHAPTER_RETURN = 60000
const THREAD_KINDS = ['mystery', 'foreshadow', 'motivation', 'relationship', 'policy', 'world', 'theme', 'other']
const THREAD_STATUSES = ['open', 'partial', 'resolved', 'dropped']
const THREAD_PRIORITIES = ['high', 'normal', 'low']
const NOTE_KINDS = ['thought', 'question', 'quote', 'summary']
const UNDERSTANDING = ['stuck', 'half', 'got']

export const LABELS = {
  kind: {
    mystery: '悬念', foreshadow: '伏笔', motivation: '人物动机', relationship: '人物关系',
    policy: '政策制度', world: '世界观', theme: '主题', other: '其他',
  },
  status: { open: '未解', partial: '部分明白', resolved: '已回收', dropped: '先搁置' },
  priority: { high: '高', normal: '中', low: '低' },
  understanding: { stuck: '还卡着', half: '半懂', got: '能讲清' },
  question: { got: '懂了', half: '半懂', lost: '还卡着' },
  noteKind: { thought: '推断', question: '疑问', quote: '摘抄', summary: '小结' },
}

function dataDir(root) {
  return path.join(path.resolve(root), DATA_DIR_NAME)
}
function projectFile(root) { return path.join(dataDir(root), 'project.json') }
function readingFile(root) { return path.join(dataDir(root), 'reading.json') }
function booksDir(root) { return path.join(dataDir(root), 'books') }
function bookDir(root, id) { return path.join(booksDir(root), id) }

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function writeTextAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`
  fs.writeFileSync(tmp, value, 'utf8')
  fs.renameSync(tmp, file)
}

function text(value, max = 4000) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max)
}

function charLength(value) {
  return Array.from(String(value ?? '')).length
}

function toInteger(value, fallback = null) {
  if (value === '' || value === null || value === undefined) return fallback
  const number = Number(value)
  return Number.isInteger(number) && number > 0 && number < 100000 ? number : fallback
}

function nowIso() { return new Date().toISOString() }
function newId(prefix) { return `${prefix}-${randomUUID().slice(0, 8)}` }

function resolveUserPath(root, filePath) {
  let input = String(filePath ?? '').trim().replace(/^['"]|['"]$/g, '')
  if (!input) throw new Error('请填写文件路径。')
  if (input === '~') input = os.homedir()
  else if (input.startsWith('~/')) input = path.join(os.homedir(), input.slice(2))
  return path.isAbsolute(input) ? input : path.resolve(root, input)
}

function cleanProject(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    version: 1,
    title: text(raw.title, 120) || '读脉',
    subtitle: text(raw.subtitle, 160),
    guideDir: text(raw.guideDir, 500),
    bookId: text(raw.bookId, 100) || null,
    createdAt: raw.createdAt || nowIso(),
    updatedAt: raw.updatedAt || nowIso(),
  }
}

export function readProject(root) {
  return cleanProject(readJson(projectFile(root), null))
}

export function writeProject(root, project) {
  const cleaned = cleanProject({ ...project, updatedAt: nowIso() })
  writeJsonAtomic(projectFile(root), cleaned)
  return cleaned
}

export function setupProject(root, { title, subtitle, guideDir, bookId }) {
  const existing = readProject(root) || {}
  return writeProject(root, {
    ...existing,
    title: title ?? existing.title ?? '读脉',
    subtitle: subtitle ?? existing.subtitle ?? '',
    guideDir: guideDir ?? existing.guideDir ?? '',
    bookId: bookId ?? existing.bookId ?? null,
  })
}

function bookDirOf(root, id) {
  if (!/^[a-f0-9]{12}$/i.test(String(id ?? ''))) throw new Error('书目标识无效。')
  return bookDir(root, id)
}

function readBook(root, id) {
  try {
    if (!id) return null
    const raw = readJson(path.join(bookDirOf(root, id), 'book.json'), null)
    if (!raw || !raw.id || !Array.isArray(raw.chapters)) return null
    return raw
  } catch {
    return null
  }
}

function publicBook(book) {
  if (!book) return null
  const { chapters, ...rest } = book
  return {
    ...rest,
    chapters: chapters.map(({ id, index, title, chars }) => ({ id, index, title, chars })),
  }
}

export function listBooks(root) {
  const dir = booksDir(root)
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return []
  }
  const books = []
  for (const entry of entries) {
    const book = readBook(root, entry.name)
    if (book) books.push(book)
  }
  return books.sort((a, b) => String(b.updatedAt || b.importedAt || '').localeCompare(String(a.updatedAt || a.importedAt || '')))
}

export function importBook(root, filePath) {
  const absolute = resolveUserPath(root, filePath)
  let stat
  try { stat = fs.statSync(absolute) } catch { throw new Error(`找不到文件：${absolute}`) }
  if (!stat.isFile()) throw new Error('请选择一个文件（TXT、Markdown 或 EPUB）。')
  const buffer = fs.readFileSync(absolute)
  const id = createHash('sha256').update(buffer).digest('hex').slice(0, 12)
  const existing = readBook(root, id)
  if (existing) {
    const project = readProject(root)
    if (project && !project.bookId) writeProject(root, { ...project, bookId: id })
    return { ok: true, existing: true, book: publicBook(existing), message: '这本书已经导入过，已直接打开。' }
  }
  const parsed = parseBookFile(absolute)
  const now = nowIso()
  const frontMatterTitles = /^(?:书名页|版权页|目录|扉页|封面|内容简介|作者简介|出版说明|献词|题记)$/
  let firstReadingChapter = 1
  while (firstReadingChapter < parsed.chapters.length && frontMatterTitles.test(String(parsed.chapters[firstReadingChapter - 1].title || '').trim())) {
    firstReadingChapter++
  }
  const chapters = parsed.chapters.map((chapter, index) => {
    const chapterId = `ch${String(index + 1).padStart(4, '0')}`
    return { id: chapterId, index: index + 1, title: chapter.title, chars: charLength(chapter.body) }
  })
  const dir = bookDir(root, id)
  fs.mkdirSync(path.join(dir, 'chapters'), { recursive: true })
  parsed.chapters.forEach((chapter, index) => {
    writeTextAtomic(path.join(dir, 'chapters', `${chapters[index].id}.txt`), chapter.body)
  })
  const meta = {
    id, title: parsed.title, author: parsed.author, format: parsed.format,
    chapterCount: parsed.chapters.length, chars: parsed.totalChars, splitNote: parsed.splitNote,
    currentChapter: firstReadingChapter, sourceFile: absolute.startsWith(path.resolve(root)) ? path.relative(root, absolute) : absolute,
    importedAt: now, updatedAt: now, chapters,
  }
  writeJsonAtomic(path.join(dir, 'book.json'), meta)
  const project = readProject(root)
  if (project && !project.bookId) writeProject(root, { ...project, bookId: id })
  return { ok: true, existing: false, book: publicBook(meta), message: `已导入《${parsed.title}》：${parsed.chapters.length} 节，${parsed.totalChars.toLocaleString('zh-CN')} 字。` }
}

export function selectBook(root, bookId) {
  const book = readBook(root, bookId)
  if (!book) throw new Error('找不到这本书。')
  const project = readProject(root)
  if (project) writeProject(root, { ...project, bookId })
  return { ok: true, book: publicBook(book) }
}

export function setProgress(root, { bookId, chapter }) {
  const book = readBook(root, bookId)
  if (!book) throw new Error('找不到这本书。')
  const value = toInteger(chapter)
  if (!value || value > book.chapterCount) throw new Error(`章节必须在 1–${book.chapterCount} 之间。`)
  book.currentChapter = value
  book.updatedAt = nowIso()
  writeJsonAtomic(path.join(bookDirOf(root, book.id), 'book.json'), book)
  const project = readProject(root)
  if (project && project.bookId !== book.id) writeProject(root, { ...project, bookId: book.id })
  return { ok: true, currentChapter: value, bookId: book.id }
}

export function getChapter(root, { bookId, chapter, offset = 0, limit = MAX_CHAPTER_RETURN }) {
  const book = readBook(root, bookId)
  if (!book) throw new Error('还没有导入原著，或这本书不存在。')
  const index = toInteger(chapter)
  if (!index || index > book.chapterCount) throw new Error(`章节必须在 1–${book.chapterCount} 之间。`)
  const meta = book.chapters[index - 1]
  let body = ''
  try { body = fs.readFileSync(path.join(bookDirOf(root, book.id), 'chapters', `${meta.id}.txt`), 'utf8') } catch {
    throw new Error(`第 ${index} 节的正文文件丢失。`)
  }
  const chars = Array.from(body)
  const start = Math.max(0, Math.min(chars.length, Number(offset) || 0))
  const count = Math.max(1000, Math.min(MAX_CHAPTER_RETURN, Number(limit) || MAX_CHAPTER_RETURN))
  const slice = chars.slice(start, start + count).join('')
  return {
    ok: true, bookId: book.id, chapter: index, title: meta.title, totalChapters: book.chapterCount,
    chars: chars.length, offset: start, text: slice,
    truncated: start + Array.from(slice).length < chars.length,
  }
}

export function searchBook(root, { bookId, query, limit = 20 }) {
  const book = readBook(root, bookId)
  if (!book) throw new Error('还没有导入原著，或这本书不存在。')
  const needle = text(query, 100)
  if (!needle) return []
  const max = Math.max(1, Math.min(40, Number(limit) || 20))
  const lower = needle.toLowerCase()
  const hits = []
  for (const meta of book.chapters) {
    let body = ''
    try { body = fs.readFileSync(path.join(bookDirOf(root, book.id), 'chapters', `${meta.id}.txt`), 'utf8') } catch { continue }
    const lowerBody = body.toLowerCase()
    let from = 0
    let perChapter = 0
    while (perChapter < 3) {
      const at = lowerBody.indexOf(lower, from)
      if (at < 0) break
      const start = Math.max(0, at - 45)
      const end = Math.min(body.length, at + needle.length + 75)
      hits.push({
        chapter: meta.index, chapterTitle: meta.title, offset: at,
        snippet: `${start > 0 ? '…' : ''}${body.slice(start, end).replace(/\s+/g, ' ')}${end < body.length ? '…' : ''}`,
      })
      from = at + Math.max(1, needle.length)
      perChapter++
      if (hits.length >= max) return hits
    }
  }
  return hits
}

function defaultReading() {
  return { version: 1, updatedAt: null, episodeStates: {}, questions: {}, threads: [], notes: [] }
}

export function readReading(root) {
  const raw = readJson(readingFile(root), null) || defaultReading()
  return {
    version: 1,
    updatedAt: raw.updatedAt || null,
    episodeStates: raw.episodeStates && typeof raw.episodeStates === 'object' ? raw.episodeStates : {},
    questions: raw.questions && typeof raw.questions === 'object' ? raw.questions : {},
    threads: Array.isArray(raw.threads) ? raw.threads : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
  }
}

function writeReading(root, reading) {
  reading.version = 1
  reading.updatedAt = nowIso()
  writeJsonAtomic(readingFile(root), reading)
  return reading
}

export function questionKey(episode, index) {
  return `${Number(episode)}:q${Number(index)}`
}

function computeRecap(guide, reading, episodeNumber) {
  const episode = guide.episodes.find((item) => item.number === episodeNumber) ?? guide.episodes.find((item) => item.hasNote) ?? null
  const questions = (episode?.questions ?? []).map((textValue, index) => {
    const state = reading.questions[questionKey(episode.number, index + 1)] || {}
    return { key: questionKey(episode.number, index + 1), index: index + 1, text: textValue, status: state.status || 'unset', answer: state.answer || '' }
  })
  const priorityRank = { high: 0, normal: 1, low: 2 }
  const openThreads = reading.threads
    .filter((thread) => thread.status === 'open' || thread.status === 'partial')
    .filter((thread) => thread.plantedEpisode <= episodeNumber && (thread.resolvedEpisode == null || thread.resolvedEpisode > episodeNumber))
    .sort((a, b) => (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1) || (b.latestEpisode || 0) - (a.latestEpisode || 0))
  const resolvedNear = reading.threads
    .filter((thread) => thread.resolvedEpisode != null && thread.resolvedEpisode <= episodeNumber && thread.resolvedEpisode > episodeNumber - 2)
  const stuck = []
  for (const [key, state] of Object.entries(reading.questions)) {
    if (!state || (state.status !== 'lost' && state.status !== 'half')) continue
    const [episodeText, questionText] = key.split(':q')
    const epNumber = Number(episodeText)
    const qIndex = Number(questionText) - 1
    const ep = guide.episodes.find((item) => item.number === epNumber)
    const question = ep?.questions?.[qIndex]
    if (question) stuck.push({ key, episode: epNumber, index: qIndex + 1, text: question, status: state.status, answer: state.answer || '' })
  }
  stuck.sort((a, b) => a.episode - b.episode || a.index - b.index)
  return {
    episode: episodeNumber,
    episodeState: reading.episodeStates[String(episodeNumber)] || null,
    questions,
    openThreads,
    resolvedNear,
    stuck,
  }
}

function emptyGuide() {
  return {
    found: false, guideDir: '', episodes: [], overview: null,
    map: { lines: [], factions: [], howTo: [] }, progress: { done: 0, total: 0, noteCount: 0 },
    characters: [], concepts: [], totalChars: 0,
  }
}

export function snapshot(root, request = {}) {
  const project = readProject(root)
  const books = listBooks(root)
  let book = null
  if (request.bookId) book = readBook(root, request.bookId)
  if (!book && project?.bookId) book = readBook(root, project.bookId)
  if (!book && books.length) book = books[0]
  const guide = project?.guideDir ? loadGuide(root, project) : emptyGuide()
  const reading = readReading(root)
  const noteEpisodes = guide.episodes.filter((episode) => episode.hasNote).map((episode) => episode.number)
  const requested = toInteger(request.episode)
  const selectedEpisode = requested || (noteEpisodes.length ? Math.max(...noteEpisodes) : (guide.episodes[0]?.number ?? null))
  const episodes = guide.episodes
  return {
    ok: true,
    version: VERSION,
    generatedAt: nowIso(),
    project: project ? {
      title: project.title, subtitle: project.subtitle, guideDir: project.guideDir, configured: true,
    } : { title: '读脉', subtitle: '', guideDir: '', configured: false },
    books: books.map((item) => publicBook(item)),
    book: publicBook(book),
    guide: {
      found: guide.found, guideDir: guide.guideDir, episodes,
      overview: guide.overview ? { title: guide.overview.title, blocks: guide.overview.blocks, file: guide.overview.file } : null,
      map: guide.map, progress: guide.progress,
      characters: guide.characters, concepts: guide.concepts,
    },
    reading,
    selectedEpisode,
    recap: computeRecap(guide, reading, selectedEpisode),
  }
}

export function getEpisodeData(root, number) {
  const project = readProject(root)
  if (!project?.guideDir) return null
  const episode = loadEpisode(root, project, number)
  if (!episode) return null
  const { raw, ...safe } = episode
  return safe
}

export function setEpisodeState(root, { episode, understanding, recap }) {
  const number = toInteger(episode)
  if (!number) throw new Error('缺少集数。')
  const reading = readReading(root)
  const key = String(number)
  const previous = reading.episodeStates[key] || {}
  if (understanding !== undefined) {
    if (!UNDERSTANDING.includes(understanding)) throw new Error('理解状态只能是 stuck / half / got。')
    previous.understanding = understanding
  }
  if (recap !== undefined) previous.recap = text(recap, 6000)
  previous.updatedAt = nowIso()
  reading.episodeStates[key] = previous
  writeReading(root, reading)
  return { ok: true, state: previous }
}

export function setQuestionState(root, { episode, question, status, answer }) {
  const ep = toInteger(episode)
  const q = toInteger(question)
  if (!ep || !q) throw new Error('缺少集数或问题序号。')
  const reading = readReading(root)
  const key = questionKey(ep, q)
  const previous = reading.questions[key] || {}
  if (status !== undefined) {
    if (!['got', 'half', 'lost', 'unset'].includes(status)) throw new Error('问题状态只能是 got / half / lost / unset。')
    previous.status = status === 'unset' ? '' : status
  }
  if (answer !== undefined) previous.answer = text(answer, 4000)
  previous.updatedAt = nowIso()
  reading.questions[key] = previous
  writeReading(root, reading)
  return { ok: true, state: previous }
}

function cleanTags(value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[,，\s]+/)
  return [...new Set(list.map((tag) => text(tag, 32)).filter(Boolean))].slice(0, 12)
}

function cleanEvidence(value, by = 'reader') {
  const list = Array.isArray(value) ? value : []
  const result = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const quote = text(raw.quote, 2000)
    if (!quote) continue
    const source = raw.source === 'guide' ? 'guide' : 'novel'
    const ref = toInteger(raw.ref ?? raw.chapter ?? raw.episode) || null
    result.push({
      id: text(raw.id, 80) || newId('ev'),
      source, ref, quote, note: text(raw.note, 800),
      by: raw.by === 'assistant' || raw.by === 'seed' ? raw.by : by,
      createdAt: raw.createdAt || nowIso(),
    })
  }
  return result.slice(0, 200)
}

function cleanThread(input, existing, { episode, by }) {
  const base = existing || {}
  const kind = THREAD_KINDS.includes(input.kind) ? input.kind : (base.kind || 'mystery')
  const status = THREAD_STATUSES.includes(input.status) ? input.status : (base.status || 'open')
  const priority = THREAD_PRIORITIES.includes(input.priority) ? input.priority : (base.priority || 'normal')
  const plantedEpisode = toInteger(input.plantedEpisode, base.plantedEpisode ?? toInteger(episode, 1))
  if (!plantedEpisode) throw new Error('线索需要一个埋下的集数。')
  const resolvedEpisode = input.resolvedEpisode === undefined
    ? (base.resolvedEpisode ? toInteger(base.resolvedEpisode) : null)
    : (toInteger(input.resolvedEpisode) || null)
  if (status === 'resolved' && resolvedEpisode != null && resolvedEpisode < plantedEpisode) {
    throw new Error('回收的集数不能早于埋下的集数。')
  }
  const evidence = input.evidence === undefined
    ? cleanEvidence(base.evidence || [], base.by || by || 'reader')
    : cleanEvidence(input.evidence, by || 'reader')
  const guideEvidenceMax = evidence.filter((item) => item.source === 'guide' && item.ref).reduce((max, item) => Math.max(max, item.ref), 0)
  const latestEpisode = Math.max(
    plantedEpisode,
    toInteger(input.latestEpisode, 0),
    toInteger(base.latestEpisode, 0),
    guideEvidenceMax,
  )
  const title = text(input.title !== undefined ? input.title : base.title, 160)
  if (!title) throw new Error('线索需要一个标题。')
  const now = nowIso()
  return {
    id: text(input.id || base.id, 80) || newId('th'),
    title,
    question: text(input.question !== undefined ? input.question : base.question, 2000),
    kind, status, priority,
    plantedEpisode, latestEpisode, resolvedEpisode,
    summary: text(input.summary !== undefined ? input.summary : base.summary, 6000),
    tags: input.tags !== undefined ? cleanTags(input.tags) : (Array.isArray(base.tags) ? base.tags : []),
    evidence,
    by: base.by || by || 'reader',
    createdAt: base.createdAt || now,
    updatedAt: now,
  }
}

export function saveThread(root, { item, episode, by = 'reader' }) {
  if (!item || typeof item !== 'object') throw new Error('缺少线索内容。')
  const reading = readReading(root)
  const index = item.id ? reading.threads.findIndex((thread) => thread.id === item.id) : -1
  if (item.id && index < 0) throw new Error('要修改的线索不存在，可能已经被删除。')
  const existing = index >= 0 ? reading.threads[index] : null
  const next = cleanThread(item, existing, { episode, by })
  if (index >= 0) reading.threads[index] = next
  else reading.threads.unshift(next)
  writeReading(root, reading)
  return { ok: true, thread: next }
}

export function deleteThread(root, id) {
  const reading = readReading(root)
  const before = reading.threads.length
  reading.threads = reading.threads.filter((thread) => thread.id !== id)
  if (reading.threads.length === before) throw new Error('要删除的线索不存在。')
  writeReading(root, reading)
  return { ok: true }
}

export function appendEvidence(root, { id, quote, source = 'novel', ref, note = '', by = 'reader' }) {
  const reading = readReading(root)
  const thread = reading.threads.find((item) => item.id === id)
  if (!thread) throw new Error('要补充依据的线索不存在。')
  const evidence = cleanEvidence([{ quote, source, ref, note, by }], by)
  if (!evidence.length) throw new Error('引用的原句不能为空。')
  thread.evidence = [...(thread.evidence || []), ...evidence]
  if (source === 'guide' && toInteger(ref)) thread.latestEpisode = Math.max(thread.latestEpisode || 0, toInteger(ref))
  thread.updatedAt = nowIso()
  writeReading(root, reading)
  return { ok: true, thread, evidence: evidence[0] }
}

function cleanNote(input, existing, { by }) {
  const base = existing || {}
  const kind = NOTE_KINDS.includes(input.kind) ? input.kind : (base.kind || 'thought')
  const source = (input.source || base.source) === 'guide' ? 'guide' : 'novel'
  const ref = input.ref === undefined ? toInteger(base.ref) : (toInteger(input.ref) || null)
  const quote = text(input.quote !== undefined ? input.quote : base.quote, 2000)
  const body = text(input.text !== undefined ? input.text : base.text, 5000)
  if (!body && !quote) throw new Error('摘记至少要写一句话，或附上一段原文。')
  const now = nowIso()
  return {
    id: text(input.id || base.id, 80) || newId('nt'),
    kind, source, ref, quote, text: body,
    tags: input.tags !== undefined ? cleanTags(input.tags) : (Array.isArray(base.tags) ? base.tags : []),
    by: base.by || by || 'reader',
    createdAt: base.createdAt || now, updatedAt: now,
  }
}

export function saveNote(root, { item, by = 'reader' }) {
  if (!item || typeof item !== 'object') throw new Error('缺少摘记内容。')
  const reading = readReading(root)
  const index = item.id ? reading.notes.findIndex((note) => note.id === item.id) : -1
  if (item.id && index < 0) throw new Error('要修改的摘记不存在。')
  const existing = index >= 0 ? reading.notes[index] : null
  const next = cleanNote(item, existing, { by })
  if (index >= 0) reading.notes[index] = next
  else reading.notes.unshift(next)
  writeReading(root, reading)
  return { ok: true, note: next }
}

export function deleteNote(root, id) {
  const reading = readReading(root)
  const before = reading.notes.length
  reading.notes = reading.notes.filter((note) => note.id !== id)
  if (reading.notes.length === before) throw new Error('要删除的摘记不存在。')
  writeReading(root, reading)
  return { ok: true }
}

export function guideSearch(root, request) {
  const project = readProject(root)
  if (!project?.guideDir) return []
  return searchGuide(root, project, request.query, request.limit)
}

export function overviewRaw(root) {
  const project = readProject(root)
  if (!project?.guideDir) return null
  return readOverviewRaw(root, project)
}

export function episodeRaw(root, episode) {
  const project = readProject(root)
  if (!project?.guideDir) return null
  const item = loadEpisode(root, project, episode)
  return item?.raw ?? null
}

function episodeLabel(episode) {
  return episode ? `第${String(episode.number).padStart(2, '0')}集` : '未选单集'
}

export function buildAiBrief(root, request = {}) {
  const snap = snapshot(root, request)
  const guide = snap.guide
  const selected = guide.episodes.find((episode) => episode.number === snap.selectedEpisode) || null
  const recap = snap.recap
  const lines = []
  lines.push(`# 读脉 · 阅读状态`)
  lines.push(`项目：${snap.project.title}${snap.project.subtitle ? `（${snap.project.subtitle}）` : ''}`)
  lines.push(`解说笔记：${guide.progress.noteCount} 篇已有精讲 / 进度勾选 ${guide.progress.done}/${guide.progress.total}`)
  lines.push(snap.book
    ? `原著：《${snap.book.title}》${snap.book.author ? ` / ${snap.book.author}` : ''}，${snap.book.chapterCount} 节，读到第 ${snap.book.currentChapter} 节。`
    : '原著：尚未导入。')
  if (selected) {
    lines.push(`正在看的单集：${episodeLabel(selected)}${selected.hasNote ? `《${selected.theme}》` : '（还没有单集笔记）'}`)
    if (selected.oneLine) lines.push(`一句话：${selected.oneLine}`)
    if (recap.episodeState?.understanding) lines.push(`读者对整集的把握：${LABELS.understanding[recap.episodeState.understanding]}`)
  }
  if (recap.questions.length) {
    lines.push('本集问题与读者作答：')
    for (const question of recap.questions) {
      const status = question.status === 'unset' ? '未标记' : (LABELS.question[question.status] || question.status)
      lines.push(`- Q${question.index} [${status}] ${question.text}`)
      if (question.answer) lines.push(`  我的回答：${question.answer}`)
    }
  }
  if (recap.episodeState?.recap) lines.push(`我的复述：${recap.episodeState.recap}`)
  if (recap.stuck.length) {
    lines.push(`卡点（共 ${recap.stuck.length} 处）：`)
    for (const item of recap.stuck.slice(0, 12)) {
      lines.push(`- 第${String(item.episode).padStart(2, '0')}集 Q${item.index} [${LABELS.question[item.status] || item.status}] ${item.text}${item.answer ? `（我的回答：${item.answer}）` : ''}`)
    }
  }
  const openThreads = snap.reading.threads.filter((thread) => thread.status === 'open' || thread.status === 'partial')
  lines.push(`跨集线索：${openThreads.length} 条未结，${snap.reading.threads.length - openThreads.length} 条已收回或搁置。`)
  for (const thread of openThreads.slice(0, 12)) {
    lines.push(`- [${LABELS.status[thread.status] || thread.status}/${LABELS.priority[thread.priority] || thread.priority}] ${thread.title}（第${thread.plantedEpisode}集 → 最近第${thread.latestEpisode}集${thread.resolvedEpisode ? `，第${thread.resolvedEpisode}集回收` : ''}）${thread.question ? `：${thread.question}` : ''}`)
  }
  if (snap.reading.notes.length) {
    lines.push(`我的摘记：${snap.reading.notes.length} 条。最近一条：${text(snap.reading.notes[0].text || snap.reading.notes[0].quote, 300)}`)
  }
  lines.push('使用提示：回答读者时先分清楚「笔记里的剧情事实」「笔记作者/解读者的判断」「核查与补充」。可以调用 reading_guide 读取本集或某一节原文笔记，用 reading_source 查原著；不要把推断说成原文事实。')
  const body = lines.join('\n')
  return {
    ok: true,
    text: body.length > 9000 ? `${body.slice(0, 9000)}\n…（已截断，完整内容请按集数查询）` : body,
  }
}
