// Read-only view of the user's Obsidian guide folder. 读脉 never writes into
// the vault: it parses the existing Markdown into layers and keeps the
// reader's own answers, questions and threads in its own workspace store.

import fs from 'node:fs'
import path from 'node:path'
import {
  parseMarkdownBlocks, sectionsOf, stripInline, plainTextBlocks,
} from './markdown.js'

const noteCache = new Map()

function charLength(text) {
  return Array.from(String(text ?? '')).length
}

export function parseFrontmatter(raw) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n')
  const match = text.match(/^---\n([\s\S]*?)\n---\s*\n?/)
  if (!match) return { data: {}, body: text }
  const data = {}
  for (const line of match[1].split('\n')) {
    const pair = line.match(/^([^\s:#][^:]*):\s*(.*)$/)
    if (pair) data[pair[1].trim()] = pair[2].trim().replace(/^['"]|['"]$/g, '')
  }
  return { data, body: text.slice(match[0].length) }
}

/**
 * Extract a reading unit number from common note filenames:
 * 第01集_..., 第1章..., Chapter 01.md, ch01.md, ep01.md, 01.md, 12 - ....
 * 00_总览 and README return null.
 */
function episodeNumberFromFilename(name) {
  const base = String(name ?? '')
  const valid = (value) => {
    const number = Number(value)
    return Number.isInteger(number) && number >= 1 && number <= 9999 ? number : null
  }
  let match = base.match(/第\s*(\d+)\s*[集章回节讲篇]/)
  if (match) return valid(match[1])
  match = base.match(/^(?:ch|ep|chapter|episode)[\s._-]*(\d+)/i)
  if (match) return valid(match[1])
  match = base.match(/^(\d{1,3})[\s._-]+/)
  if (match) return valid(match[1])
  return null
}

function findSection(blocks, pattern) {
  return sectionsOf(blocks).find((section) => pattern.test(section.title)) ?? null
}

function blocksUnderHeading(blocks, pattern) {
  let collecting = false
  let level = 0
  const found = []
  for (const block of blocks) {
    if (block.type === 'heading') {
      if (collecting && block.level <= level) collecting = false
      if (!collecting && pattern.test(block.text)) {
        collecting = true
        level = block.level
      }
      continue
    }
    if (collecting) found.push(block)
  }
  return found
}

function extractOneLine(body) {
  const lines = String(body).split('\n')
  let active = false
  const collected = []
  for (const line of lines) {
    const quote = line.match(/^\s*>\s?(.*)$/)
    const stripped = quote ? quote[1] : line
    if (quote && /^\*\*一句话\*\*/.test(stripped)) {
      active = true
      collected.push(stripped.replace(/^\*\*一句话\*\*\s*[：:]\s*/, ''))
      continue
    }
    if (!active) continue
    if (!quote) break
    if (/^\*\*[^*]+\*\*\s*[：:]/.test(stripped)) break
    collected.push(stripped)
  }
  return stripInline(collected.join(' '))
}

function extractQuoteField(body, label) {
  const escaped = String(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = String(body).match(new RegExp(`^\\s*>\\s*\\*\\*${escaped}\\*\\*\\s*[：:]\\s*(.+)$`, 'm'))
  return match ? stripInline(match[1]) : ''
}

function parseQuestions(blocks) {
  const section = findSection(blocks, /要回答的问题|本集.*问题|本章.*问题|读前问题|导读问题|带着.*问题|阅读问题/)
  if (!section) return []
  const items = []
  for (const block of section.blocks) {
    if (block.type === 'list') items.push(...block.items.map(stripInline))
  }
  return items.filter(Boolean)
}

function parseCalculus(blocks) {
  // Notes written for a general novel may not use the exact heading
  // “人物算盘”. Accept any table in a level-2 section that clearly looks like
  // a character-goal table; the first matching one wins.
  for (const section of sectionsOf(blocks)) {
    for (const table of section.blocks.filter((block) => block.type === 'table')) {
      const header = table.headers.map((cell) => stripInline(cell))
      const find = (patterns) => header.findIndex((cell) => patterns.some((pattern) => pattern.test(cell)))
      const nameIndex = find([/人物|角色|谁/])
      const wantIndex = find([/要什么|想要|目的|诉求|目标/])
      const didIndex = find([/做了什么|动作|行动/])
      const costIndex = find([/结果|代价|后果/])
      if (nameIndex < 0 || [wantIndex, didIndex, costIndex].filter((index) => index >= 0).length < 2) continue
      const rows = []
      for (const raw of table.rows) {
        const cell = (index) => stripInline(raw[index] ?? '')
        const name = cell(nameIndex >= 0 ? nameIndex : 0)
        if (!name || /^(?:人物|角色|谁)$/.test(name)) continue
        rows.push({
          name,
          want: wantIndex >= 0 ? cell(wantIndex) : '',
          did: didIndex >= 0 ? cell(didIndex) : '',
          cost: costIndex >= 0 ? cell(costIndex) : '',
        })
      }
      if (rows.length) return rows
    }
  }
  return []
}

function parseTermItem(text) {
  const raw = String(text ?? '').trim()
  const match = raw.match(/^\*\*([^*]+)\*\*\s*[：:]\s*([\s\S]+)$/)
  if (match) return { term: stripInline(match[1]), definition: stripInline(match[2]) }
  const dash = raw.match(/^\*\*([^*]+)\*\*\s*[—\-–]\s*([\s\S]+)$/)
  if (dash) return { term: stripInline(dash[1]), definition: stripInline(dash[2]) }
  return null
}

function parseConcepts(blocks) {
  const concepts = []
  let glossaryLevel = 0
  let lastHeadingLevel = 0
  for (const block of blocks) {
    if (block.type === 'heading') {
      lastHeadingLevel = block.level
      if (glossaryLevel && block.level <= glossaryLevel) glossaryLevel = 0
      if (/名词卡|术语(?:\/|与)?背景|制度.*卡|制度与名词|名词解释|概念卡|词条|专有名词|重要名词/.test(block.text)) {
        glossaryLevel = block.level
      }
      continue
    }
    // The single-episode template uses the bold paragraph **术语/背景** as a
    // sub-heading inside a scene rather than a Markdown heading.
    if (block.type === 'paragraph' && /^\*\*(?:术语\/背景|术语与背景|名词卡|制度小卡|制度与名词|名词解释|概念卡|词条|专有名词|重要名词)\*\*$/.test(block.text.trim())) {
      glossaryLevel = lastHeadingLevel || 1
      continue
    }
    if (!glossaryLevel || block.type !== 'list') continue
    for (const item of block.items) {
      const parsed = parseTermItem(item)
      if (parsed?.term && parsed.definition) concepts.push(parsed)
    }
  }
  return concepts
}

function splitNames(value) {
  return String(value ?? '').split(/[\/、,，]/).map((name) => name.trim()).filter(Boolean)
}

function parseOverviewMeta(blocks) {
  const map = { lines: [], factions: [], howTo: [] }
  const lineBlocks = blocksUnderHeading(blocks, /三条主线|三条线|钱.*权.*命/)
  if (lineBlocks.length) {
    for (const block of lineBlocks) {
      if (block.type !== 'list') continue
      for (const item of block.items) {
        const text = stripInline(item)
        const split = text.match(/^([^：:]{1,12})[：:]\s*(.+)$/)
        if (split) map.lines.push({ label: split[1].trim(), text: split[2].trim() })
        else if (text) map.lines.push({ label: '', text })
      }
      if (map.lines.length) break
    }
  }
  const factionBlocks = blocksUnderHeading(blocks, /一句话记住各方|各方/)
  if (factionBlocks.length) {
    for (const block of factionBlocks) {
      if (block.type !== 'list') continue
      for (const item of block.items) {
        const text = stripInline(item)
        const split = text.match(/^([^：:]{1,16})[：:]\s*(.+)$/)
        if (split) map.factions.push({ label: split[1].trim(), text: split[2].trim() })
        else if (text) map.factions.push({ label: '', text })
      }
    }
  }
  const howToBlocks = blocksUnderHeading(blocks, /他的读法|怎么读|读法/)
  if (howToBlocks.length) {
    for (const block of howToBlocks) {
      if (block.type === 'list') map.howTo.push(...block.items.map(stripInline).filter(Boolean))
    }
  }
  return { map, blockCount: blocks.length, plain: plainTextBlocks(blocks) }
}

function parseOverviewCharacters(blocks) {
  const section = findSection(blocks, /主要人物/)
  if (!section) return []
  const table = section.blocks.find((block) => block.type === 'table')
  if (!table) return []
  const headers = table.headers.map((cell) => stripInline(cell))
  const roleIndex = headers.findIndex((text) => /身份|职位|角色/.test(text))
  const lineIndex = headers.findIndex((text) => /看点|一句话|备注/.test(text))
  const list = []
  for (const raw of table.rows) {
    const name = stripInline(raw[0] ?? '')
    if (!name) continue
    for (const single of splitNames(name)) {
      list.push({
        name: single,
        role: stripInline(raw[roleIndex >= 0 ? roleIndex : 1] ?? ''),
        line: stripInline(raw[lineIndex >= 0 ? lineIndex : 2] ?? ''),
      })
    }
  }
  return list
}

export function parseGuideNote(raw, file = '') {
  const { data, body } = parseFrontmatter(raw)
  const base = path.basename(file)
  const fileEpisode = episodeNumberFromFilename(base)
  const frontEpisode = String(data['集数'] ?? data['章节'] ?? data['章'] ?? data['集'] ?? data['episode'] ?? data['chapter'] ?? data['number'] ?? '').match(/\d+/)?.[0]
  const number = Number(frontEpisode ?? fileEpisode) || null
  const blocks = parseMarkdownBlocks(body)
  const h1 = blocks.find((block) => block.type === 'heading' && block.level === 1)?.text?.trim() || ''
  const fallbackTitle = base.replace(/\.md$/i, '').replace(/_/g, ' · ')
  const title = h1 || fallbackTitle
  const theme = title.replace(/^第\s*\d+\s*集\s*[·:：\-—]?\s*/, '').trim() || title
  const questions = parseQuestions(blocks)
  const calculus = parseCalculus(blocks)
  const concepts = parseConcepts(blocks)
  return {
    number,
    title,
    theme,
    oneLine: extractOneLine(body),
    sourceNote: extractQuoteField(body, '解说原文'),
    status: data['状态'] || '',
    updated: data['updated'] || '',
    chars: charLength(body),
    hasNote: true,
    blocks,
    questions,
    calculus,
    concepts,
    raw: body,
    file,
  }
}

function readCached(file) {
  const absolute = path.resolve(file)
  let stat
  try { stat = fs.statSync(absolute) } catch { return null }
  if (!stat.isFile()) return null
  const cached = noteCache.get(absolute)
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached.data
  let raw
  try { raw = fs.readFileSync(absolute, 'utf8') } catch { return null }
  const data = parseGuideNote(raw, absolute)
  noteCache.set(absolute, { mtimeMs: stat.mtimeMs, size: stat.size, data })
  return data
}

export function clearGuideCache() {
  noteCache.clear()
}

function parseReadme(raw) {
  const items = []
  for (const line of String(raw ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const match = line.match(/^\s*[-*]\s*\[([ xX])\]\s*(.+)$/)
    if (!match) continue
    const rest = match[2]
    const number = Number(rest.match(/第\s*(\d+)\s*[集章回节讲篇]/)?.[1] ?? rest.match(/(?:ch|ep|chapter|episode)[\s_-]*(\d+)/i)?.[1])
    if (!Number.isInteger(number) || number < 1) continue
    const label = rest.match(/\[\[[^\]|]+\|([^\]]+)\]\]/)?.[1]?.trim() || `第${String(number).padStart(2, '0')}集`
    const summary = rest
      .replace(/\[\[[^\]]+\]\]/g, '')
      .replace(/^\s*(?:第\s*\d+\s*[集章回节讲篇]|(?:ch|ep|chapter|episode)[\s_-]*\d+)\s*/i, '')
      .trim()
    items.push({ number, label, summary, checked: match[1].toLowerCase() === 'x' })
  }
  const unique = new Map()
  for (const item of items) if (!unique.has(item.number)) unique.set(item.number, item)
  return [...unique.values()]
}

function publicEpisode(episode) {
  if (!episode) return null
  const { blocks, raw, ...rest } = episode
  return { ...rest, concepts: episode.concepts ?? [] }
}

/**
 * Load and parse the guide directory on each call. Individual note files are
 * cached against mtime + size, so an edit in Obsidian appears on refresh.
 */
export function loadGuide(root, project) {
  const guideDirValue = project?.guideDir || ''
  const guideDir = guideDirValue ? path.resolve(root, guideDirValue) : ''
  const empty = {
    found: false, guideDir: guideDirValue, episodes: [], overview: null,
    map: { lines: [], factions: [], howTo: [] }, progress: { done: 0, total: 0, noteCount: 0 },
    characters: [], concepts: [], totalChars: 0,
  }
  if (!guideDir) return empty
  let files = []
  try { files = fs.readdirSync(guideDir).filter((name) => /\.md$/i.test(name)) } catch { return empty }
  const noteFiles = files
    .filter((name) => episodeNumberFromFilename(name) != null && !/^00[_\-\s]?(?:总览|overview)/i.test(name) && !/^readme\.md$/i.test(name))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
  const notes = []
  for (const name of noteFiles) {
    const note = readCached(path.join(guideDir, name))
    if (note && Number.isInteger(note.number)) notes.push(note)
  }
  const readmeName = files.find((name) => /^readme\.md$/i.test(name))
  let readmeItems = []
  if (readmeName) {
    try { readmeItems = parseReadme(fs.readFileSync(path.join(guideDir, readmeName), 'utf8')) } catch { readmeItems = [] }
  }
  const overviewName = files.find((name) => /^00[_\-\s]?(?:总览|overview).*\.md$/i.test(name))
    || files.find((name) => /总览/.test(name) && !/模板/.test(name))
    || files.find((name) => /overview/i.test(name) && !/readme/i.test(name))
  let overview = null
  if (overviewName) {
    const parsed = readCached(path.join(guideDir, overviewName))
    if (parsed) {
      const overviewMeta = parseOverviewMeta(parsed.blocks)
      overview = {
        title: parsed.title,
        blocks: parsed.blocks,
        map: overviewMeta.map,
        raw: parsed.raw,
        file: overviewName,
        concepts: parsed.concepts,
      }
    }
  }
  const noteByNumber = new Map(notes.map((note) => [note.number, note]))
  const readmeByNumber = new Map(readmeItems.map((item) => [item.number, item]))
  const numbers = [...new Set([...readmeItems.map((item) => item.number), ...notes.map((note) => note.number)])].sort((a, b) => a - b)
  const episodes = numbers.map((number) => {
    const note = noteByNumber.get(number)
    const readme = readmeByNumber.get(number)
    if (note) {
      return {
        ...publicEpisode(note),
        hasNote: true,
        checked: readme ? readme.checked : true,
        readmeSummary: readme?.summary || '',
        label: readme?.label || `第${String(number).padStart(2, '0')}集`,
        file: path.basename(note.file),
      }
    }
    const label = readme?.label || `第${String(number).padStart(2, '0')}集`
    return {
      number,
      title: label,
      theme: readme?.summary || label,
      oneLine: '',
      status: '',
      updated: '',
      chars: 0,
      hasNote: false,
      checked: false,
      readmeSummary: readme?.summary || '',
      label,
      file: '',
      questions: [],
      calculus: [],
      concepts: [],
    }
  })
  const noteCount = notes.length
  const done = readmeItems.length
    ? episodes.filter((episode) => episode.checked).length
    : noteCount
  const total = numbers.length
  const conceptsMap = new Map()
  const addConcept = (concept, episodeNumber, sourceTitle) => {
    const term = stripInline(concept.term)
    if (!term) return
    const key = term.toLowerCase()
    let item = conceptsMap.get(key)
    if (!item) {
      item = { term, definition: stripInline(concept.definition), episodes: [], sources: [] }
      conceptsMap.set(key, item)
    }
    if (episodeNumber && !item.episodes.includes(episodeNumber)) item.episodes.push(episodeNumber)
    if (sourceTitle && !item.sources.includes(sourceTitle)) item.sources.push(sourceTitle)
  }
  for (const note of notes) {
    for (const concept of note.concepts) addConcept(concept, note.number, `第${String(note.number).padStart(2, '0')}集`)
  }
  if (overview) {
    for (const concept of overview.concepts ?? []) addConcept(concept, null, '总览')
  }
  const concepts = [...conceptsMap.values()].sort((a, b) => {
    const aMin = a.episodes[0] ?? 0
    const bMin = b.episodes[0] ?? 0
    return aMin - bMin || a.term.localeCompare(b.term, 'zh-Hans-CN')
  })

  const charactersMap = new Map()
  const overviewChars = overview ? parseOverviewCharacters(overview.blocks) : []
  for (const character of overviewChars) {
    charactersMap.set(character.name, {
      name: character.name, role: character.role, line: character.line, order: charactersMap.size, episodes: [],
    })
  }
  for (const note of notes) {
    for (const row of note.calculus) {
      for (const single of splitNames(row.name)) {
        if (!charactersMap.has(single)) {
          charactersMap.set(single, { name: single, role: '', line: '', order: 1000 + charactersMap.size, episodes: [] })
        }
        const character = charactersMap.get(single)
        character.episodes.push({
          number: note.number,
          episodeTitle: note.theme,
          rowLabel: row.name,
          want: row.want, did: row.did, cost: row.cost,
        })
      }
    }
  }
  const characters = [...charactersMap.values()]
    .map((character) => ({ ...character, episodes: character.episodes.sort((a, b) => a.number - b.number) }))
    .sort((a, b) => a.order - b.order)

  return {
    found: true,
    guideDir: guideDirValue,
    episodes,
    overview,
    map: overview?.map ?? { lines: [], factions: [], howTo: [] },
    progress: { done, total, noteCount },
    characters,
    concepts,
    totalChars: notes.reduce((sum, note) => sum + note.chars, 0),
  }
}

export function loadEpisode(root, project, number) {
  const guide = loadGuide(root, project)
  const episode = guide.episodes.find((item) => item.number === Number(number))
  if (!episode) return null
  if (!episode.hasNote) return { ...episode, blocks: [], raw: '', concepts: [] }
  const file = path.join(path.resolve(root, project.guideDir), episode.file)
  const note = readCached(file)
  if (!note) return null
  return {
    ...publicEpisode(note),
    label: episode.label,
    checked: episode.checked,
    readmeSummary: episode.readmeSummary,
    file: episode.file,
    blocks: note.blocks,
    raw: note.raw,
    concepts: note.concepts,
  }
}

export function readOverviewRaw(root, project) {
  const guide = loadGuide(root, project)
  if (!guide.found) return null
  const dir = path.resolve(root, project.guideDir)
  const name = guide.overview?.file
  if (!name) return null
  try { return fs.readFileSync(path.join(dir, name), 'utf8') } catch { return null }
}

export function searchGuide(root, project, query, limit = 12) {
  const guide = loadGuide(root, project)
  const needle = String(query ?? '').trim()
  if (!needle) return []
  const lower = needle.toLowerCase()
  const sources = []
  if (guide.overview?.raw) sources.push({ number: null, title: guide.overview.title, raw: guide.overview.raw })
  for (const episode of guide.episodes) {
    if (!episode.hasNote) continue
    const file = path.join(path.resolve(root, project.guideDir), episode.file)
    const note = readCached(file)
    if (note) sources.push({ number: episode.number, title: note.title, raw: note.raw })
  }
  const hits = []
  for (const source of sources) {
    const text = source.raw
    let from = 0
    let perSource = 0
    while (perSource < 3) {
      const at = text.toLowerCase().indexOf(lower, from)
      if (at < 0) break
      const start = Math.max(0, at - 55)
      const end = Math.min(text.length, at + needle.length + 85)
      hits.push({
        number: source.number, title: source.title, offset: at,
        snippet: `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ')}${end < text.length ? '…' : ''}`,
      })
      from = at + Math.max(1, needle.length)
      perSource++
      if (hits.length >= limit) return hits
    }
  }
  return hits
}
