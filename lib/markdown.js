// A deliberately small Markdown reader for the note structures used by
// 读脉: headings, paragraphs, quotes, lists, tables, fenced code and rules.
// It never executes HTML and leaves inline emphasis to the client renderer.

export function stripInline(value) {
  return String(value ?? '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_[^_]+_/g, (match) => match)
    .replace(/\s+/g, ' ')
    .trim()
}

function splitTableRow(line) {
  let text = String(line).trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1)
  const cells = []
  let current = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|'
      i++
    } else if (ch === '|') {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

function isTableSeparator(line) {
  const trimmed = String(line).trim()
  if (!trimmed.includes('|')) return false
  const cells = splitTableRow(trimmed)
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
}

const isFence = (line) => /^\s*```/.test(line)
const isHeading = (line) => /^(#{1,6})\s+\S/.test(line)
const isRule = (line) => /^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)
const isQuote = (line) => /^\s*>/.test(line)
const isUnordered = (line) => /^\s*[-*+]\s+\S/.test(line)
const isOrdered = (line) => /^\s*\d+[.)]\s+\S/.test(line)

function isBlockStart(lines, i) {
  const line = lines[i]
  return isFence(line) || isHeading(line) || isRule(line) || isQuote(line)
    || isUnordered(line) || isOrdered(line)
    || (i + 1 < lines.length && line.includes('|') && isTableSeparator(lines[i + 1]))
}

/**
 * Turn source Markdown into JSON-safe blocks. Inline markers such as ** and
 * [[wiki links]] stay in `text`; the Client renders them without innerHTML.
 */
export function parseMarkdownBlocks(source) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i++
      continue
    }

    if (isFence(line)) {
      const lang = line.trim().replace(/^```+\s*/, '').trim()
      const body = []
      i++
      while (i < lines.length && !isFence(lines[i])) body.push(lines[i++])
      if (i < lines.length) i++
      blocks.push({ type: 'code', lang, text: body.join('\n') })
      continue
    }

    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() })
      i++
      continue
    }

    if (isRule(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    if (isQuote(line)) {
      const quoted = []
      while (i < lines.length && (isQuote(lines[i]) || !lines[i].trim())) {
        if (!isQuote(lines[i]) && quoted.length && quoted[quoted.length - 1] === '') break
        quoted.push(lines[i].replace(/^\s*>\s?/, ''))
        i++
      }
      while (quoted.length && !quoted[quoted.length - 1].trim()) quoted.pop()
      blocks.push({ type: 'quote', text: quoted.join('\n').trim() })
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line)
      const align = splitTableRow(lines[i + 1]).map((cell) => {
        const left = cell.startsWith(':')
        const right = cell.endsWith(':')
        return left && right ? 'center' : right ? 'right' : 'left'
      })
      const rows = []
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]))
        i++
      }
      blocks.push({ type: 'table', headers, align, rows })
      continue
    }

    if (isUnordered(line) || isOrdered(line)) {
      const ordered = isOrdered(line)
      const marker = ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/
      const items = []
      while (i < lines.length) {
        if (marker.test(lines[i])) {
          items.push(lines[i].replace(marker, '').trim())
          i++
          // Markdown soft continuation lines belong to the same item.
          while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
            items[items.length - 1] += `\n${lines[i].trim()}`
            i++
          }
        } else if (!lines[i].trim() && i + 1 < lines.length && marker.test(lines[i + 1])) {
          i++
        } else {
          break
        }
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }

    const paragraph = []
    while (i < lines.length) {
      if (!lines[i].trim()) break
      if (paragraph.length && isBlockStart(lines, i)) break
      if (!paragraph.length && (isHeading(lines[i]) || isUnordered(lines[i]) || isOrdered(lines[i]))) break
      paragraph.push(lines[i])
      i++
    }
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join('\n').trim() })
    else i++
  }

  return blocks
}

export function concatBlocks(blocks) {
  const pieces = []
  for (const block of blocks) {
    if (!block) continue
    if (block.type === 'heading') pieces.push(block.text)
    else if (block.type === 'paragraph' || block.type === 'quote' || block.type === 'code') pieces.push(block.text)
    else if (block.type === 'list') pieces.push(block.items.join('\n'))
    else if (block.type === 'table') {
      pieces.push(block.headers.join(' | '))
      for (const row of block.rows) pieces.push(row.join(' | '))
    }
  }
  return pieces.join('\n')
}

/**
 * Split blocks into level-2 sections. A leading level-1 heading is skipped.
 */
export function sectionsOf(blocks) {
  const sections = []
  let current = { title: '', heading: null, blocks: [] }
  for (const block of blocks) {
    if (block.type === 'heading' && block.level === 1) continue
    if (block.type === 'heading' && block.level === 2) {
      if (current.title || current.blocks.length) sections.push(current)
      current = { title: block.text, heading: block, blocks: [] }
    } else {
      current.blocks.push(block)
    }
  }
  if (current.title || current.blocks.length) sections.push(current)
  return sections
}

export function plainTextBlocks(blocks) {
  return concatBlocks(blocks).replace(/\n{2,}/g, '\n').trim()
}
