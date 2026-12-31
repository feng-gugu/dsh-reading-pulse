window.__ModuleLoader__.load({
  id: 'dsh-reading-pulse',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const CSS = "__RP_STYLE_TEXT__"
    const VERSION = '0.1.0'

    // Typert descriptors. The matching Host contract is lib/remote-contract.js;
    // tests assert both tables stay in sync.
    const REMOTE_METHOD_SPECS = [
      ['identity', false],
      ['getSnapshot', true],
      ['getEpisode', true],
      ['getChapter', true],
      ['searchBook', true],
      ['setProgress', true],
      ['selectBook', true],
      ['setEpisodeState', true],
      ['setQuestionState', true],
      ['saveThread', true],
      ['deleteThread', true],
      ['appendEvidence', true],
      ['saveNote', true],
      ['deleteNote', true],
      ['importBook', true],
    ]
    const scalar = (validate) => ({
      parse(value) { validate(value); return value },
      safeParse(value) {
        try { validate(value); return { success: true, data: value } } catch (error) { return { success: false, error } }
      },
    })
    const codec = (typeSymbol, schema) => ({ mode: 'strict', typeSymbol, create: () => schema })
    const param = (name, schema) => ({ name, wire: name, source: 'json', codec: codec(name, schema) })
    const sessionIdSchema = scalar((value) => { if (typeof value !== 'string' || !value) throw new Error('sessionId must be a non-empty string') })
    const requestSchema = scalar((value) => {
      if (value === undefined || value === null) return
      if (typeof value !== 'object' || Array.isArray(value)) throw new Error('request must be a plain object')
    })
    const TYPERT_REMOTE = {
      package: 'dsh-reading-pulse',
      descriptors: REMOTE_METHOD_SPECS.map(function (spec) {
        const method = spec[0]
        return {
          id: 'dsh-reading-pulse#readingPulse/' + method,
          namespace: 'readingPulse',
          service: 'readingPulse',
          method,
          invocation: { kind: 'direct' },
          parameters: spec[1] === true
            ? [param('sessionId', sessionIdSchema), param('request', requestSchema)]
            : [param('sessionId', sessionIdSchema)],
          result: codec('ReadingPulsePayload', scalar(() => {})),
        }
      }),
    }

    const PAGE_DEFS = [
      ['episode', '本集', 'episode', '分层读笔记'],
      ['source', '原著', 'source', '查原文句子'],
      ['threads', '脉络', 'threads', '追踪跨集线索'],
      ['characters', '人物', 'characters', '看人物算盘'],
      ['concepts', '词卡', 'concepts', '查名词与制度'],
      ['recap', '回顾', 'recap', '复述与卡点'],
    ]
    const KIND_OPTIONS = [
      ['mystery', '悬念'], ['foreshadow', '伏笔'], ['motivation', '人物动机'], ['relationship', '人物关系'],
      ['policy', '政策制度'], ['world', '世界观'], ['theme', '主题'], ['other', '其他'],
    ]
    const STATUS_OPTIONS = [['open', '未解'], ['partial', '部分明白'], ['resolved', '已回收'], ['dropped', '先搁置']]
    const PRIORITY_OPTIONS = [['high', '高'], ['normal', '中'], ['low', '低']]
    const TEMP_OPTIONS = [['stuck', '还卡着'], ['half', '半懂'], ['got', '能讲清']]
    const QUESTION_OPTIONS = [['got', '懂了'], ['half', '半懂'], ['lost', '还卡着']]
    const NOTE_KINDS = [['thought', '推断'], ['question', '疑问'], ['quote', '摘抄'], ['summary', '小结']]
    const STATUS_LABEL = Object.fromEntries(STATUS_OPTIONS)
    const KIND_LABEL = Object.fromEntries(KIND_OPTIONS)
    const PRIORITY_LABEL = Object.fromEntries(PRIORITY_OPTIONS)
    const TEMP_LABEL = Object.fromEntries(TEMP_OPTIONS)
    const QUESTION_LABEL = Object.fromEntries(QUESTION_OPTIONS)
    const NOTE_LABEL = Object.fromEntries(NOTE_KINDS)
    const STATUS_RANK = { open: 0, partial: 1, resolved: 2, dropped: 3 }
    const PRIORITY_RANK = { high: 0, normal: 1, low: 2 }

    function unwrap(rpc) {
      if (rpc && rpc.ok === false) {
        const reason = rpc.error ? (rpc.error.message || rpc.error.code) : (rpc.message || rpc.code || '未知错误')
        throw new Error(String(reason || ''))
      }
      return rpc && typeof rpc === 'object' && 'value' in rpc ? rpc.value : rpc
    }

    function pad2(number) {
      return String(number ?? 0).padStart(2, '0')
    }

    function charLength(value) {
      return Array.from(String(value ?? '')).length
    }

    async function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch { /* fall through to execCommand */ }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', 'readonly')
        area.style.position = 'fixed'
        area.style.top = '-1000px'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        return ok
      } catch {
        return false
      }
    }

    const ICON_PATHS = {
      episode: ['M12 6.5C9.5 4.8 6.4 4.5 3.5 5.5V19c3-1 6-.6 8.5 1 2.5-1.6 5.5-2 8.5-1V5.5C17.6 4.5 14.5 4.8 12 6.5Z', 'M12 6.5V20'],
      source: ['M5 19c3-9 8-13 14-14-1 6-5 11-14 14Z', 'M5 19l6-6', 'M9.5 14.8h3.5'],
      threads: ['M6.5 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z', 'M17.5 15.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z', 'M6.5 8.5v3.2a4 4 0 0 0 4 4h3.5a3.5 3.5 0 0 1 3.5 3.5'],
      characters: ['M9 10.6a3.1 3.1 0 1 0 0-6.2 3.1 3.1 0 0 0 0 6.2Z', 'M3.5 19.8c.4-3.4 2.5-5.3 5.5-5.3s5.1 1.9 5.5 5.3', 'M16 5.4a3 3 0 0 1 0 5.6', 'M16.6 14.7c2.2.4 3.4 2.1 3.7 5.1'],
      concepts: ['M20 13l-7 7-9-9V4h7l9 9Z', 'M8 8h.01'],
      recap: ['M20 12a8 8 0 1 1-2.3-5.7', 'M20 4v5h-5'],
      refresh: ['M20 12a8 8 0 1 1-2.3-5.7', 'M20 4v5h-5'],
      plus: ['M12 5v14M5 12h14'],
      close: ['M6 6l12 12M18 6 6 18'],
      search: ['M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z', 'M15.5 15.5 20 20'],
      left: ['M14.5 6.5 9 12l5.5 5.5'],
      right: ['M9.5 6.5 15 12l-5.5 5.5'],
      chevron: ['M9 6l6 6-6 6'],
      check: ['M5 12l4.5 4.5L19 7'],
      copy: ['M9 9h10v11H9V9Z', 'M5 15V4h10'],
      arrow: ['M5 12h14M13 6l6 6-6 6'],
      trash: ['M5 7h14', 'M9 7V4.5h6V7', 'M7 7l.8 12h8.4L17 7', 'M10 10.5v5M14 10.5v5'],
      edit: ['M4 20l4.2-.9L19 8.3 15.7 5 4.9 15.8 4 20Z', 'M13.8 6.8l3.4 3.4'],
      book: ['M12 6.5C9.5 4.8 6.4 4.5 3.5 5.5V19c3-1 6-.6 8.5 1 2.5-1.6 5.5-2 8.5-1V5.5C17.6 4.5 14.5 4.8 12 6.5Z'],
      spark: ['M12 3l1.5 5.1L19 9.5l-5.1 1.9L12 16.5l-1.9-5.1L5 9.5l5.1-1.4L12 3Z', 'M19 16l.7 2.1L22 19l-2.3.8L19 22l-.8-2.2L16 19l2.2-.9L19 16Z'],
      copyok: ['M5 12l4.5 4.5L19 7'],
      pause: ['M9 5v14M15 5v14'],
    }
    function Icon({ name, size = 18 }) {
      const paths = ICON_PATHS[name] || ICON_PATHS.book
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false',
      }, paths.map(function (d, index) { return h('path', { key: index, d }) }))
    }

    function renderInline(value) {
      const source = String(value ?? '')
      if (!source) return []
      const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\))/g
      const parts = []
      let last = 0
      let key = 0
      let match
      while ((match = pattern.exec(source))) {
        if (match.index > last) parts.push(source.slice(last, match.index))
        const token = match[0]
        if (token.startsWith('**') && token.endsWith('**')) {
          parts.push(h('strong', { key: 'i' + key++ }, token.slice(2, -2)))
        } else if (token.startsWith('`') && token.endsWith('`')) {
          parts.push(h('code', { key: 'i' + key++ }, token.slice(1, -1)))
        } else if (token.startsWith('[[') && token.endsWith(']]')) {
          const inner = token.slice(2, -2)
          const label = inner.includes('|') ? inner.split('|').slice(1).join('|') : inner
          parts.push(h('span', { key: 'i' + key++, className: 'rp-wikilink' }, label))
        } else {
          const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
          if (link) parts.push(h('a', { key: 'i' + key++, href: link[2], target: '_blank', rel: 'noreferrer' }, link[1]))
          else parts.push(token)
        }
        last = match.index + token.length
      }
      if (last < source.length) parts.push(source.slice(last))
      return parts
    }
    function Inline({ text: value }) {
      return h(React.Fragment, null, ...renderInline(value))
    }

    function renderMarkdownBlock(block, key) {
      if (!block) return null
      if (block.type === 'heading') {
        if (block.level === 1) return null
        return h('h' + Math.min(6, Math.max(2, block.level)), { key }, ...renderInline(block.text))
      }
      if (block.type === 'paragraph') return h('p', { key }, ...renderInline(block.text))
      if (block.type === 'quote') return h('blockquote', { key }, ...renderInline(block.text))
      if (block.type === 'code') return h('pre', { key }, h('code', { className: block.lang ? 'language-' + block.lang : undefined }, block.text))
      if (block.type === 'hr') return h('hr', { key })
      if (block.type === 'list') {
        return h(block.ordered ? 'ol' : 'ul', { key },
          block.items.map(function (item, index) { return h('li', { key: index }, ...renderInline(item)) }))
      }
      if (block.type === 'table') {
        return h('div', { key, className: 'rp-table-wrap' },
          h('table', null,
            h('thead', null, h('tr', null, block.headers.map(function (cell, index) {
              return h('th', { key: index, style: { textAlign: (block.align && block.align[index]) || 'left' } }, ...renderInline(cell))
            }))),
            h('tbody', null, block.rows.map(function (row, rowIndex) {
              return h('tr', { key: rowIndex }, row.map(function (cell, cellIndex) {
                return h('td', { key: cellIndex, style: { textAlign: (block.align && block.align[cellIndex]) || 'left' } }, ...renderInline(cell))
              }))
            }))))
      }
      return null
    }
    function MarkdownBlocks({ blocks }) {
      return h('div', { className: 'rp-prose' }, (blocks || []).map(function (block, index) {
        return renderMarkdownBlock(block, index)
      }))
    }

    function groupSections(blocks) {
      const sections = []
      let current = { title: '', blocks: [] }
      for (const block of blocks || []) {
        if (block.type === 'heading' && block.level === 1) continue
        if (block.type === 'heading' && block.level === 2) {
          // The leading quote/meta before the first H2 is already represented
          // by the hero. Drop it instead of creating an empty-titled fold.
          if (current.title) sections.push(current)
          current = { title: block.text, blocks: [] }
        } else {
          current.blocks.push(block)
        }
      }
      if (current.title) sections.push(current)
      if (!sections.length) {
        const fallback = (blocks || []).filter(function (block) { return !(block.type === 'heading' && block.level === 1) })
        if (fallback.length) sections.push({ title: '本集笔记', blocks: fallback })
      }
      return sections
    }
    function sectionLayer(title) {
      if (/人物算盘/.test(title)) return 'calculus'
      if (/逐场精讲|逐场/.test(title)) return 'scenes'
      if (/^\s*0[.、]|^\s*1[.、]|要回答的问题|本集.*问题|本章.*问题|读前问题|导读问题|时间线|结构|概要|概览|导读|要点|核心问题/.test(title)) return 'skeleton'
      return 'deep'
    }
    function splitScenes(blocks) {
      const scenes = []
      let current = { title: '', blocks: [] }
      for (const block of blocks || []) {
        if (block.type === 'heading' && block.level === 3) {
          if (current.title || current.blocks.length) scenes.push(current)
          current = { title: block.text, blocks: [] }
        } else {
          current.blocks.push(block)
        }
      }
      if (current.title || current.blocks.length) scenes.push(current)
      return scenes
    }

    function EpisodeNav({ episodes, value, onChange }) {
      const list = episodes || []
      const index = list.findIndex(function (episode) { return episode.number === value })
      const previous = index > 0 ? list[index - 1] : null
      const next = index >= 0 && index < list.length - 1 ? list[index + 1] : null
      return h('div', { className: 'rp-episode-nav' },
        h('button', {
          type: 'button', className: 'rp-btn icon-only', 'aria-label': '上一集', title: previous ? '上一集：' + previous.label : '已经是第一集',
          disabled: !previous, onClick: function () { if (previous) onChange(previous.number) },
        }, h(Icon, { name: 'left', size: 17 })),
        h('select', {
          className: 'rp-select', 'aria-label': '选择集数', value: value ?? '',
          onChange: function (event) { onChange(Number(event.target.value)) },
        }, list.map(function (episode) {
          return h('option', { key: episode.number, value: episode.number },
            episode.label + (episode.hasNote ? ' · ' + episode.theme : ' · 还没有笔记'))
        })),
        h('button', {
          type: 'button', className: 'rp-btn icon-only', 'aria-label': '下一集', title: next ? '下一集：' + next.label : '已经是最后一集',
          disabled: !next, onClick: function () { if (next) onChange(next.number) },
        }, h(Icon, { name: 'right', size: 17 })))
    }

    function Fold({ eyebrow, title, sub, defaultOpen = false, children, resetKey }) {
      const [open, setOpen] = useState(defaultOpen)
      useEffect(function () { setOpen(defaultOpen) }, [resetKey])
      return h('div', { className: 'rp-fold' + (open ? ' open' : '') },
        h('button', {
          type: 'button', className: 'rp-fold-btn', 'aria-expanded': open,
          onClick: function () { setOpen(function (value) { return !value }) },
        },
          eyebrow ? h('span', { className: 'rp-scene-no' }, eyebrow) : null,
          h('span', { className: 'rp-fold-title' }, title),
          sub ? h('span', { className: 'rp-fold-sub' }, sub) : null,
          h('span', { className: 'rp-fold-chev' }, h(Icon, { name: 'chevron', size: 16 }))),
        open ? h('div', { className: 'rp-fold-body' }, children) : null)
    }

    function EpisodeSelect({ episodes, value, onChange, ariaLabel }) {
      return h('select', {
        className: 'rp-select', 'aria-label': ariaLabel || '选择集数', value: value ?? '',
        onChange: function (event) { onChange(Number(event.target.value)) },
      }, (episodes || []).map(function (episode) {
        return h('option', { key: episode.number, value: episode.number },
          episode.label + (episode.hasNote ? ' · ' + episode.theme : ' · 还没有笔记'))
      }))
    }
