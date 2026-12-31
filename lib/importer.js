// Original-text import for 读脉. No third-party npm runtime dependencies:
// TXT / Markdown / HTML / EPUB / DOCX are parsed natively with Node's built-in
// zlib and TextDecoder. PDF, AZW3, MOBI and other e-book containers use an
// optional local converter (pdftotext or Calibre's ebook-convert) when found.

import fs from 'node:fs'
import os from 'node:os'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { inflateRawSync } from 'node:zlib'

export const MAX_BYTES = 60 * 1024 * 1024
export const MAX_CHARS = 6_000_000
const MAX_CHAPTER_CHARS = 14000
const CONVERTIBLE_EXTS = new Set(['.azw3', '.azw', '.mobi', '.fb2', '.lit', '.rtf', '.odt'])

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  mdash: '—', ndash: '–', hellip: '…', ldquo: '“', rdquo: '”',
  lsquo: '‘', rsquo: '’', middot: '·', times: '×', copy: '©',
}

export function decodeEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    if (body[0] === '#') {
      const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match
      try { return String.fromCodePoint(code) } catch { return match }
    }
    const entity = NAMED_ENTITIES[body.toLowerCase()]
    return entity ?? match
  })
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/\uFEFF/g, '')
    .replace(/[ \t\u00a0]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function charLength(text) {
  return Array.from(String(text ?? '')).length
}

/**
 * Strict UTF-8 first, then GB18030. BOM-marked UTF-16 is decoded explicitly.
 */
export function decodeTextBuffer(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2))
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const tmp = swapped[i]
      swapped[i] = swapped[i + 1]
      swapped[i + 1] = tmp
    }
    return new TextDecoder('utf-16le').decode(swapped)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes).replace(/^\uFEFF/, '')
    } catch {
      return bytes.toString('utf8').replace(/^\uFEFF/, '')
    }
  }
}

function looksLikeChapterHeading(line) {
  const text = String(line ?? '').trim()
  if (!text || text.length > 60) return false
  if (/^第[0-9０-９零〇一二两三四五六七八九十百千万]+[章回卷部篇集节](?:[\s　:：·\-—]+.{0,45})?$/.test(text)) return true
  if (/^(?:楔子|序章|引子|序幕|尾声|后记|番外|终章)(?:[\s　:：·\-—]+.{0,40})?$/.test(text)) return true
  if (/^Chapter\s+\d+(?:[\s:.\-—]+.{0,60})?$/i.test(text)) return true
  return false
}

function chapterTitleFromLine(line) {
  return String(line).trim().replace(/^#{1,6}\s+/, '').replace(/\s+#+\s*$/, '').trim()
}

function splitMarkdownHeadings(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  const headings = []
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^(#{1,3})\s+(.+?)\s*#*\s*$/)
    if (match) headings.push({ index: i, level: match[1].length, title: match[2].trim() })
  }
  if (!headings.length) return null
  const count = (level) => headings.filter((heading) => heading.level === level).length
  const h1 = count(1)
  const h2 = count(2)
  // A single H1 is usually the book title; H2 then carries the chapters.
  const level = h1 === 1 && h2 >= 2 ? 2 : h1 >= 2 ? 1 : h2 >= 2 ? 2 : h1 === 1 ? 1 : 3
  const splitPoints = headings.filter((heading) => heading.level === level)
  if (splitPoints.length < 2) return null
  const chapters = []
  let cursor = 0
  for (const point of splitPoints) {
    if (point.index > 0) {
      const preamble = lines.slice(cursor, point.index).join('\n').trim()
      if (chapters.length === 0 && preamble.replace(/^#\s+.*$/gm, '').trim().length > 30) {
        chapters.push({ title: '卷首', body: preamble })
      }
    }
    cursor = point.index + 1
    chapters.push({ title: point.title, body: '' })
    let end = lines.length
    for (const next of splitPoints) {
      if (next.index > point.index) { end = next.index; break }
    }
    chapters[chapters.length - 1].body = lines.slice(cursor, end).join('\n').trim()
  }
  return chapters.filter((chapter) => chapter.body || chapter.title)
}

function splitPlainChapters(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  const chapters = []
  let current = { title: '卷首', body: [] }
  let foundHeading = false
  for (const line of lines) {
    if (looksLikeChapterHeading(line)) {
      if (foundHeading || current.body.join('\n').trim().length > 30) chapters.push(current)
      current = { title: chapterTitleFromLine(line), body: [] }
      foundHeading = true
    } else {
      current.body.push(line)
    }
  }
  if (current.body.join('\n').trim() || current.title !== '卷首') chapters.push(current)
  if (!foundHeading) return []
  const textChapters = chapters
    .map((chapter) => ({ title: chapter.title, body: normalizeText(chapter.body.join('\n')) }))
    .filter((chapter) => chapter.body.length > 0)
  return textChapters
}

function chunkParagraphs(body, maxChars = MAX_CHAPTER_CHARS) {
  const text = String(body ?? '')
  if (charLength(text) <= maxChars) return [text]
  const paragraphs = text.split(/\n+/).map((p) => p.trim()).filter(Boolean)
  const chunks = []
  let current = ''
  const push = () => {
    if (current.trim()) chunks.push(current.trim())
    current = ''
  }
  for (const paragraph of paragraphs) {
    if (charLength(paragraph) > maxChars) {
      push()
      const chars = Array.from(paragraph)
      for (let i = 0; i < chars.length; i += maxChars) {
        chunks.push(chars.slice(i, i + maxChars).join('').trim())
      }
      continue
    }
    if (current && charLength(current) + charLength(paragraph) + 1 > maxChars) push()
    current += (current ? '\n' : '') + paragraph
  }
  push()
  return chunks
}

function splitLongChapters(chapters, maxChars = MAX_CHAPTER_CHARS) {
  const result = []
  let split = false
  for (const chapter of chapters) {
    const parts = chunkParagraphs(chapter.body, maxChars)
    if (parts.length <= 1) {
      result.push({ title: chapter.title || '正文', body: parts[0] ?? '' })
      continue
    }
    split = true
    const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六']
    parts.forEach((part, index) => {
      result.push({ title: `${chapter.title || '正文'}（${numerals[index] ?? String(index + 1)}）`, body: part })
    })
  }
  return { chapters: result, split }
}

function fallbackChapters(text, title) {
  const parts = chunkParagraphs(text, 12000)
  if (parts.length === 1) return [{ title: title || '正文', body: parts[0] ?? '' }]
  return parts.map((body, index) => ({ title: `第 ${index + 1} 节`, body }))
}

function normalizeChapters(rawChapters, fallbackTitle) {
  let chapters = rawChapters
    .map((chapter) => ({
      title: String(chapter.title || '').trim() || fallbackTitle || '正文',
      body: normalizeText(chapter.body),
    }))
    .filter((chapter) => chapter.body.length > 0)
  if (!chapters.length) chapters = [{ title: fallbackTitle || '正文', body: '' }]
  const { chapters: splitChapters, split } = splitLongChapters(chapters)
  if (splitChapters.length > 5000) throw new Error('章节数超过 5000，请先把书拆成几册再导入。')
  return { chapters: splitChapters, split }
}

function parsePlainBook(text, filename) {
  const base = path.basename(filename).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim()
  const markdown = /\.(?:md|markdown)$/i.test(filename)
  const byHeading = markdown ? splitMarkdownHeadings(text) : null
  let chapters = byHeading && byHeading.length ? byHeading : splitPlainChapters(text)
  let splitNote = ''
  if (!chapters.length) {
    const normalized = normalizeText(text)
    if (!normalized) throw new Error('这个文件里没有可读的文本。')
    chapters = fallbackChapters(normalized, base)
    splitNote = chapters.length > 1
      ? `没有识别到章节标题，按约 1.2 万字分成 ${chapters.length} 节。`
      : '没有识别到章节标题，作为一篇正文导入。'
  }
  const title = markdown && byHeading ? (text.match(/^#\s+(.+)$/m)?.[1]?.trim() || base) : base
  const normalized = normalizeChapters(chapters, title)
  if (normalized.split && !splitNote) splitNote = '较长的章节已按自然段拆成小节，便于分段阅读。'
  return {
    title, author: '', format: markdown ? 'markdown' : 'txt',
    chapters: normalized.chapters, splitNote,
  }
}

// ── EPUB: a small ZIP reader plus OPF spine extraction ──────────────────────

function readZipEntries(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  let eocd = -1
  const earliest = Math.max(0, bytes.length - 22 - 65535)
  for (let i = bytes.length - 22; i >= earliest; i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 EPUB/ZIP 文件（找不到目录尾）。')
  const count = bytes.readUInt16LE(eocd + 10)
  const directoryOffset = bytes.readUInt32LE(eocd + 16)
  if (count === 0xffff || directoryOffset === 0xffffffff) {
    throw new Error('这个 EPUB 使用了 ZIP64 格式，暂不支持；可以用 Calibre 重新导出标准 EPUB。')
  }
  const entries = new Map()
  let cursor = directoryOffset
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > bytes.length || bytes.readUInt32LE(cursor) !== 0x02014b50) break
    const flags = bytes.readUInt16LE(cursor + 8)
    const method = bytes.readUInt16LE(cursor + 10)
    const compressedSize = bytes.readUInt32LE(cursor + 20)
    const uncompressedSize = bytes.readUInt32LE(cursor + 24)
    const nameLength = bytes.readUInt16LE(cursor + 28)
    const extraLength = bytes.readUInt16LE(cursor + 30)
    const commentLength = bytes.readUInt16LE(cursor + 32)
    const localOffset = bytes.readUInt32LE(cursor + 42)
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength)
    const name = nameBytes.toString(flags & 0x800 ? 'utf8' : 'utf8')
    cursor += 46 + nameLength + extraLength + commentLength
    if (name.endsWith('/')) continue
    entries.set(name, { method, compressedSize, uncompressedSize, localOffset })
  }
  return entries
}

function readZipEntry(buffer, entries, name) {
  let key = name
  if (!entries.has(key)) {
    const lower = name.toLowerCase()
    for (const candidate of entries.keys()) {
      if (candidate.toLowerCase() === lower) { key = candidate; break }
    }
  }
  const entry = entries.get(key)
  if (!entry) return null
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const offset = entry.localOffset
  if (offset + 30 > bytes.length || bytes.readUInt32LE(offset) !== 0x04034b50) {
    throw new Error('EPUB 内部条目损坏（本地头不正确）。')
  }
  if (entry.compressedSize === 0xffffffff || entry.uncompressedSize === 0xffffffff) throw new Error('EPUB 条目使用了 ZIP64，暂不支持。')
  const nameLength = bytes.readUInt16LE(offset + 26)
  const extraLength = bytes.readUInt16LE(offset + 28)
  const start = offset + 30 + nameLength + extraLength
  const compressed = bytes.subarray(start, start + entry.compressedSize)
  if (entry.method === 0) return compressed
  if (entry.method === 8) {
    try { return inflateRawSync(compressed) } catch { throw new Error('EPUB 内部压缩数据无法解开。') }
  }
  throw new Error(`EPUB 使用了暂不支持的压缩方式（${entry.method}）。`)
}

function attr(tag, name) {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`, 'i'))
  return match ? decodeEntities(match[1]) : ''
}

function stripTags(html) {
  return decodeEntities(String(html ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function resolveEpubHref(baseDir, href) {
  const clean = String(href ?? '').split('#')[0].trim()
  if (!clean) return ''
  let decoded = clean
  try { decoded = decodeURIComponent(clean) } catch { /* keep raw */ }
  // posix.join handles ../; strip a leading slash to keep ZIP paths relative.
  return path.posix.normalize(path.posix.join(baseDir, decoded)).replace(/^\.\//, '').replace(/^\/+/, '')
}

function htmlToChapter(html) {
  let source = String(html ?? '').replace(/<!--[\s\S]*?-->/g, '')
  const headingMatch = source.match(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/i)
  const titleTagMatch = source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)
  const headingText = headingMatch ? stripTags(headingMatch[2]) : ''
  const titleTag = titleTagMatch ? stripTags(titleTagMatch[1]) : ''
  const navBlock = /<nav\b[^>]*>[\s\S]*?<\/nav>/i.test(source)
  const bodyMatch = source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)
  let body = bodyMatch ? bodyMatch[1] : source
  body = body
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|h[1-6]|li|ul|ol|tr|table|section|article|blockquote|pre|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(?:td|th)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
  body = normalizeText(decodeEntities(body))
  const title = (headingText || titleTag || '').replace(/\s+/g, ' ').trim()
  if (headingText) {
    const lines = body.split('\n')
    if (lines.length && lines[0].trim().replace(/\s+/g, '').startsWith(headingText.replace(/\s+/g, ''))) {
      lines.shift()
      body = normalizeText(lines.join('\n'))
    }
  }
  return { title, body, nav: navBlock }
}

function parseEpubBuffer(buffer, filename) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const entries = readZipEntries(bytes)
  const containerBytes = readZipEntry(bytes, entries, 'META-INF/container.xml')
  if (!containerBytes) throw new Error('EPUB 缺少 META-INF/container.xml。')
  const container = containerBytes.toString('utf8')
  const rootfile = container.match(/<rootfile\b[^>]*>/i)?.[0] ?? ''
  let opfPath = attr(rootfile, 'full-path')
  if (!opfPath) {
    const candidate = [...entries.keys()].find((name) => name.toLowerCase().endsWith('.opf'))
    if (!candidate) throw new Error('EPUB 里找不到 OPF 清单。')
    opfPath = candidate
  }
  opfPath = decodeEntities(opfPath).replace(/^\/+/, '')
  const opfBytes = readZipEntry(bytes, entries, opfPath)
  if (!opfBytes) throw new Error('EPUB 的 OPF 清单缺失。')
  const opf = opfBytes.toString('utf8')
  const opfDir = path.posix.dirname(opfPath)

  const title = stripTags(opf.match(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1] ?? '') || path.basename(filename).replace(/\.[^.]+$/, '')
  const authors = [...opf.matchAll(/<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/gi)].map((match) => stripTags(match[1])).filter(Boolean)
  const manifest = new Map()
  for (const match of opf.matchAll(/<item\b[^>]*>/gi)) {
    const tag = match[0]
    const id = attr(tag, 'id')
    const href = attr(tag, 'href')
    if (!id || !href) continue
    manifest.set(id, {
      id, href, mediaType: attr(tag, 'media-type'), properties: attr(tag, 'properties'),
      path: resolveEpubHref(opfDir, href),
    })
  }
  const spineIds = []
  const spineBlock = opf.match(/<spine\b[^>]*>([\s\S]*?)<\/spine>/i)?.[1] ?? ''
  for (const match of spineBlock.matchAll(/<itemref\b[^>]*>/gi)) {
    const ref = match[0]
    if (/linear\s*=\s*["']no["']/i.test(ref)) continue
    const id = attr(ref, 'idref')
    if (id && manifest.has(id)) spineIds.push(id)
  }
  let ordered = spineIds.map((id) => manifest.get(id)).filter(Boolean)
  if (!ordered.length) {
    ordered = [...manifest.values()].filter((item) => /html|xml/i.test(item.mediaType) || /\.(?:x?html?)$/i.test(item.path))
  }
  const chapters = []
  let skippedNav = 0
  for (const item of ordered) {
    const isNav = /nav|toc/i.test(item.properties) || /^(?:nav|toc)$/i.test(item.id) || /(?:^|\/)(?:nav|toc)\.(?:x?html?)$/i.test(item.path)
    if (isNav) { skippedNav++; continue }
    const raw = readZipEntry(bytes, entries, item.path)
    if (!raw) continue
    const parsed = htmlToChapter(raw.toString('utf8'))
    if (parsed.nav && parsed.body.length < 300) { skippedNav++; continue }
    if (parsed.body.length < 8) continue
    chapters.push({ title: parsed.title, body: parsed.body })
  }
  if (!chapters.length) throw new Error('EPUB 里没有提取到可读正文；它可能受 DRM 保护，或正文不是标准 XHTML。')
  const normalized = normalizeChapters(chapters, title)
  let splitNote = ''
  if (normalized.split) splitNote = '原文章节较长，已按自然段拆成小节，便于分段对照阅读。'
  if (skippedNav) splitNote += `${splitNote ? ' ' : ''}已跳过 ${skippedNav} 个目录页。`
  return { title, author: authors.join(' / '), format: 'epub', chapters: normalized.chapters, splitNote }
}

function htmlBodyText(html) {
  const source = String(html ?? '').replace(/<!--[\s\S]*?-->/g, '')
  const bodyMatch = source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)
  let body = bodyMatch ? bodyMatch[1] : source
  body = body
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|h[1-6]|li|ul|ol|tr|table|section|article|blockquote|pre|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/?(?:td|th)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
  return normalizeText(decodeEntities(body))
}

function parseHtmlBook(raw, filename) {
  const title = stripTags(String(raw).match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
    || path.basename(filename).replace(/\.[^.]+$/, '')
  const text = htmlBodyText(raw)
  if (!text) throw new Error('HTML 文件里没有提取到正文。')
  const parsed = parsePlainBook(text, filename.replace(/\.[^.]+$/, '.txt'))
  return { ...parsed, title, format: 'html' }
}

function parseDocxBuffer(buffer, filename) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const entries = readZipEntries(bytes)
  const documentBytes = readZipEntry(bytes, entries, 'word/document.xml')
  if (!documentBytes) throw new Error('DOCX 缺少 word/document.xml；请确认它是未加密的 Word 文档。')
  const xml = documentBytes.toString('utf8')
  const paragraphs = []
  for (const match of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi)) {
    let line = ''
    for (const textNode of match[1].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)) line += decodeEntities(textNode[1])
    line = line.replace(/\s+/g, ' ').trim()
    if (line) paragraphs.push(line)
  }
  if (!paragraphs.length) throw new Error('DOCX 里没有提取到正文。')
  const parsed = parsePlainBook(paragraphs.join('\n'), filename.replace(/\.docx$/i, '.txt'))
  let title = parsed.title
  let author = ''
  const core = readZipEntry(bytes, entries, 'docProps/core.xml')
  if (core) {
    const xmlCore = core.toString('utf8')
    title = stripTags(xmlCore.match(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1] ?? '') || title
    author = stripTags(xmlCore.match(/<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1] ?? '')
  }
  return { ...parsed, title, author, format: 'docx' }
}

// Optional local converters. We never shell out through a shell string and
// never download anything; if the tool is absent we return a clear message.
function convertWithCalibre(filePath, targetExtension) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-convert-'))
  const output = path.join(directory, `converted.${targetExtension}`)
  try {
    const result = spawnSync('ebook-convert', [filePath, output], {
      timeout: 180000,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'utf8',
    })
    if (result.error?.code === 'ENOENT') return null
    if (result.error) throw new Error(`Calibre 转换失败：${result.error.message}`)
    if (result.status !== 0 || !fs.existsSync(output)) {
      const detail = String(result.stderr || result.stdout || '').trim().slice(-300)
      throw new Error(`Calibre 转换失败：${detail || `ebook-convert 退出码 ${result.status}`}`)
    }
    return fs.readFileSync(output)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

function convertPdfToText(filePath) {
  const result = spawnSync('pdftotext', ['-enc', 'UTF-8', filePath, '-'], {
    timeout: 120000,
    maxBuffer: 80 * 1024 * 1024,
  })
  if (!result.error && result.status === 0 && result.stdout?.length) {
    return { buffer: result.stdout, filename: path.basename(filePath).replace(/\.pdf$/i, '.txt') }
  }
  const converted = convertWithCalibre(filePath, 'txt')
  if (converted?.length) {
    return { buffer: converted, filename: path.basename(filePath).replace(/\.pdf$/i, '.txt') }
  }
  throw new Error('读取 PDF 需要本机安装 pdftotext（Poppler）或 Calibre 的 ebook-convert；也可以先把 PDF 转成 EPUB / TXT 再导入。')
}

/** Parse a local book file, using optional local converters for PDF/AZW3/MOBI. */
export function parseBookFile(filePath) {
  const absolute = path.resolve(filePath)
  const ext = path.extname(absolute).toLowerCase()
  if (ext === '.pdf') {
    const converted = convertPdfToText(absolute)
    return parseBookBuffer({ buffer: converted.buffer, filename: converted.filename })
  }
  if (CONVERTIBLE_EXTS.has(ext)) {
    const converted = convertWithCalibre(absolute, 'epub')
    if (!converted) {
      throw new Error(`读取 ${ext.slice(1).toUpperCase()} 需要本机安装 Calibre 的 ebook-convert；也可以先把文件转成 EPUB / TXT 再导入。`)
    }
    return parseBookBuffer({ buffer: converted, filename: path.basename(absolute).replace(ext, '.epub') })
  }
  return parseBookBuffer({ buffer: fs.readFileSync(absolute), filename: absolute })
}

export function parseBookBuffer({ buffer, filename }) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (bytes.length === 0) throw new Error('文件是空的。')
  if (bytes.length > MAX_BYTES) throw new Error(`文件超过 ${Math.round(MAX_BYTES / 1024 / 1024)} MB，请先拆分或重新导出。`)
  const ext = path.extname(filename).toLowerCase()
  let parsed
  if (ext === '.epub') parsed = parseEpubBuffer(bytes, filename)
  else if (ext === '.txt' || ext === '.text' || ext === '.md' || ext === '.markdown') parsed = parsePlainBook(decodeTextBuffer(bytes), filename)
  else if (ext === '.html' || ext === '.htm' || ext === '.xhtml') parsed = parseHtmlBook(decodeTextBuffer(bytes), filename)
  else if (ext === '.docx') parsed = parseDocxBuffer(bytes, filename)
  else if (ext === '.pdf' || CONVERTIBLE_EXTS.has(ext)) {
    throw new Error('PDF、AZW3、MOBI 等格式需要通过本地文件导入入口读取（会尝试本机 pdftotext / Calibre）；也可以先转换为 EPUB / TXT。')
  } else {
    throw new Error('读脉支持 TXT、Markdown、HTML、EPUB、DOCX；PDF、AZW3、MOBI 等需要本机可选转换器，或先转换成 EPUB / TXT。')
  }
  const totalChars = parsed.chapters.reduce((sum, chapter) => sum + charLength(chapter.body), 0)
  if (totalChars > MAX_CHARS) throw new Error(`正文超过 ${Math.round(MAX_CHARS / 10000)} 万字，请分册导入。`)
  if (!parsed.chapters.some((chapter) => chapter.body.length > 0)) throw new Error('没有提取到正文。')
  return { ...parsed, totalChars, chapters: parsed.chapters.map((chapter, index) => ({ ...chapter, index: index + 1 })) }
}
