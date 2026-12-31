// Model-facing tools for 读脉. They share the exact store functions used by
// the session view; there is no second implementation of the reading record.

import {
  snapshot, readProject, episodeRaw, overviewRaw, guideSearch,
  getChapter, searchBook, readReading, saveThread, deleteThread, saveNote,
  deleteNote, setQuestionState, setEpisodeState, buildAiBrief,
  questionKey, LABELS,
} from './store.js'
import { loadGuide } from './guide.js'

function parameterSchema(properties) {
  const required = []
  const props = {}
  for (const [name, spec] of Object.entries(properties)) {
    const { required: isRequired, ...rest } = spec
    props[name] = rest
    if (isRequired) required.push(name)
  }
  return { type: 'object', properties: props, ...(required.length ? { required } : {}), additionalProperties: false }
}

const text = (value) => ({ type: 'text', text: String(value) })
const ok = (body) => ({ ok: true, text: String(body) })
const fail = (body) => ({ ok: false, text: String(body) })
const output = {
  schema: { type: 'object', additionalProperties: true, properties: { ok: { type: 'boolean' }, text: { type: 'string' } } },
  render: (_args, value) => [text(value?.text ?? '')],
}

function truncate(value, limit) {
  const chars = Array.from(String(value ?? ''))
  return chars.length > limit ? `${chars.slice(0, limit).join('')}\n…（后续内容已省略，可缩小查询范围或继续读取）` : chars.join('')
}

function asLimit(value, fallback, min, max) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.floor(number))) : fallback
}

export function toolDefinitions({ rootOf }) {
  return [
    {
      name: 'reading_state',
      description: '查看读脉里这部书的阅读状态：解说笔记进度、原著读到哪一节、读者标记的理解卡点、跨集未解线索和摘记。可用 episode 指定某一集。先调用它，再决定读哪一篇指南或哪一段原著。',
      parameters: parameterSchema({
        episode: { type: 'integer', minimum: 1, description: '可选：以第几集的笔记为当前集。' },
      }),
      output,
      async execute(args = {}, exec) {
        try {
          return buildAiBrief(await rootOf(exec), { episode: args.episode })
        } catch (error) {
          return fail(`读脉状态读取失败：${error?.message ?? error}`)
        }
      },
    },
    {
      name: 'reading_guide',
      description: '读取读脉整理的解说笔记（只读工作区里的指南文件夹）。action=list 列出各集是否有精讲；action=episode 读某一集完整 Markdown（可配合 limit 截断）；action=search 在所有单集笔记和总览里检索；action=overview 读读前总览。回答读者时请区分笔记里的剧情事实、解读者判断与核查补充。',
      parameters: parameterSchema({
        action: { type: 'string', required: true, enum: ['list', 'episode', 'search', 'overview'], description: 'list | episode | search | overview' },
        episode: { type: 'integer', minimum: 1, description: 'action=episode 时的集数。' },
        query: { type: 'string', description: 'action=search 时的检索词。' },
        limit: { type: 'integer', minimum: 1500, maximum: 32000, description: '返回文本的最大字符数，默认 16000。' },
      }),
      output,
      async execute(args = {}, exec) {
        try {
          const root = await rootOf(exec)
          const action = String(args.action ?? '')
          if (action === 'list') {
            const project = readProject(root)
            if (!project?.guideDir) return fail('还没有配置解说笔记文件夹。')
            const guide = loadGuide(root, project)
            if (!guide.found) return fail('读脉还没有找到解说笔记文件夹。')
            const lines = [`解说笔记：${guide.guideDir}`, `精讲 ${guide.progress.noteCount} 篇；README 进度 ${guide.progress.done}/${guide.progress.total}。`]
            for (const episode of guide.episodes) {
              lines.push(`第${String(episode.number).padStart(2, '0')}集\t${episode.hasNote ? `[精讲] ${episode.theme} · ${episode.questions.length} 问` : '[未写]'}`)
            }
            return ok(lines.join('\n'))
          }
          if (action === 'episode') {
            const raw = episodeRaw(root, Number(args.episode))
            if (!raw) return fail(`第 ${args.episode} 集还没有单集笔记。`)
            return ok(truncate(raw, asLimit(args.limit, 16000, 1500, 32000)))
          }
          if (action === 'search') {
            if (!String(args.query ?? '').trim()) return fail('query 必填。')
            const hits = guideSearch(root, { query: args.query, limit: 20 })
            if (!hits.length) return ok('没有在现有解说笔记里找到相关内容。')
            return ok(hits.map((hit) => `- ${hit.number ? `第${String(hit.number).padStart(2, '0')}集` : '总览'}：${hit.snippet}`).join('\n'))
          }
          if (action === 'overview') {
            const raw = overviewRaw(root)
            if (!raw) return fail('还没有总览笔记。')
            return ok(truncate(raw, asLimit(args.limit, 16000, 1500, 32000)))
          }
          return fail('action 只能是 list / episode / search / overview。')
        } catch (error) {
          return fail(`阅读指南读取失败：${error?.message ?? error}`)
        }
      },
    },
    {
      name: 'reading_source',
      description: '查阅读脉已导入的原著原文（按导入时拆出的阅读节，不等同于指南里的集数）。action=list 列出章节；action=chapter 读某一节的原文；action=search 在原书检索。用原文回查时不要把它和指南里的集数当成一一对应。',
      parameters: parameterSchema({
        action: { type: 'string', required: true, enum: ['list', 'chapter', 'search'], description: 'list | chapter | search' },
        chapter: { type: 'integer', minimum: 1, description: 'action=chapter 时的节号。' },
        query: { type: 'string', description: 'action=search 时的检索词。' },
        limit: { type: 'integer', minimum: 1000, maximum: 30000, description: '章节最多返回多少字符或检索条数。' },
      }),
      output,
      async execute(args = {}, exec) {
        try {
          const root = await rootOf(exec)
          const action = String(args.action ?? '')
          const snap = snapshot(root, {})
          if (!snap.book) return fail('还没有导入原著；可以先在读脉视图里导入 EPUB/TXT，或调用视图里的导入入口。')
          const bookId = snap.book.id
          if (action === 'list') {
            const lines = [`《${snap.book.title}》${snap.book.author ? ` / ${snap.book.author}` : ''}：${snap.book.chapterCount} 节，当前读到第 ${snap.book.currentChapter} 节。`]
            for (const chapter of snap.book.chapters) lines.push(`第 ${chapter.index} 节\t${chapter.title}（${chapter.chars} 字）`)
            return ok(lines.join('\n'))
          }
          if (action === 'chapter') {
            const result = getChapter(root, { bookId, chapter: args.chapter, limit: asLimit(args.limit, 15000, 1000, 30000) })
            return ok(`《${snap.book.title}》第 ${result.chapter} 节「${result.title}」\n\n${result.text}${result.truncated ? '\n…（本节较长，后续已省略）' : ''}`)
          }
          if (action === 'search') {
            if (!String(args.query ?? '').trim()) return fail('query 必填。')
            const hits = searchBook(root, { bookId, query: args.query, limit: asLimit(args.limit, 12, 1, 30) })
            if (!hits.length) return ok('原著里没有检索到这个词。')
            return ok(hits.map((hit) => `- 第 ${hit.chapter} 节「${hit.chapterTitle}」：${hit.snippet}`).join('\n'))
          }
          return fail('action 只能是 list / chapter / search。')
        } catch (error) {
          return fail(`原著读取失败：${error?.message ?? error}`)
        }
      },
    },
    {
      name: 'reading_thread',
      description: '维护读者的跨集线索。只记录读者明确要求记录的内容；引用原句时用 quote，并尽量给出 source（guide=解说笔记，novel=原著）与 ref（集数或节数）。action=list/create/update/delete。状态 status=open 未解、partial 部分明白、resolved 已回收、dropped 先搁置。',
      parameters: parameterSchema({
        action: { type: 'string', required: true, enum: ['list', 'create', 'update', 'delete'], description: 'list | create | update | delete' },
        id: { type: 'string', description: 'update/delete 时的线索 id。' },
        title: { type: 'string', description: '线索标题。' },
        question: { type: 'string', description: '想继续追的问题。' },
        summary: { type: 'string', description: '目前读到哪里、知道了什么。' },
        kind: { type: 'string', enum: ['mystery', 'foreshadow', 'motivation', 'relationship', 'policy', 'world', 'theme', 'other'], description: '线索类型。' },
        status: { type: 'string', enum: ['open', 'partial', 'resolved', 'dropped'], description: '线索状态。' },
        priority: { type: 'string', enum: ['high', 'normal', 'low'], description: '优先级。' },
        planted_episode: { type: 'integer', minimum: 1, description: '在第几集埋下或提出。' },
        resolved_episode: { type: 'integer', minimum: 1, description: '在第几集回收；未回收不要填。' },
        quote: { type: 'string', description: '可选：要追加的一条原句依据。' },
        source: { type: 'string', enum: ['guide', 'novel'], description: 'quote 的来源：guide 解说笔记，novel 原著。' },
        ref: { type: 'integer', minimum: 1, description: 'quote 所在的集数（guide）或节数（novel）。' },
      }),
      output,
      async execute(args = {}, exec) {
        try {
          const root = await rootOf(exec)
          const action = String(args.action ?? '')
          if (action === 'list') {
            const reading = readReading(root)
            if (!reading.threads.length) return ok('还没有登记跨集线索。')
            return ok(reading.threads.map((thread) => `- [${thread.id}] ${thread.title}｜${LABELS.status[thread.status]}｜第${thread.plantedEpisode}集 → 最近第${thread.latestEpisode}集${thread.resolvedEpisode ? `，第${thread.resolvedEpisode}集回收` : ''}${thread.question ? `｜${thread.question}` : ''}`).join('\n'))
          }
          if (action === 'create') {
            const planted = args.planted_episode ?? 1
            const source = args.source === 'novel' ? 'novel' : 'guide'
            const evidence = args.quote
              ? [{ quote: args.quote, source, ref: args.ref ?? (source === 'guide' ? planted : null), by: 'assistant' }]
              : []
            const result = saveThread(root, {
              by: 'assistant',
              episode: planted,
              item: {
                title: args.title,
                question: args.question ?? '',
                summary: args.summary ?? '',
                kind: args.kind ?? 'mystery',
                status: args.status ?? 'open',
                priority: args.priority ?? 'normal',
                plantedEpisode: planted,
                resolvedEpisode: args.resolved_episode,
                evidence,
              },
            })
            return ok(`已登记线索 [${result.thread.id}]「${result.thread.title}」，状态：${LABELS.status[result.thread.status]}。`)
          }
          if (action === 'update') {
            const reading = readReading(root)
            const existing = reading.threads.find((thread) => thread.id === args.id)
            if (!existing) return fail('找不到要修改的线索 id。先 action=list。')
            const patch = { id: existing.id }
            if (args.title !== undefined) patch.title = args.title
            if (args.question !== undefined) patch.question = args.question
            if (args.summary !== undefined) patch.summary = args.summary
            if (args.kind !== undefined) patch.kind = args.kind
            if (args.status !== undefined) patch.status = args.status
            if (args.priority !== undefined) patch.priority = args.priority
            if (args.planted_episode !== undefined) patch.plantedEpisode = args.planted_episode
            if (args.resolved_episode !== undefined) patch.resolvedEpisode = args.resolved_episode
            if (args.quote) {
              patch.evidence = [...(existing.evidence || []), {
                quote: args.quote,
                source: args.source === 'novel' ? 'novel' : 'guide',
                ref: args.ref ?? null,
                by: 'assistant',
              }]
            }
            const result = saveThread(root, { item: patch, episode: args.planted_episode ?? existing.plantedEpisode, by: 'assistant' })
            return ok(`已更新线索 [${result.thread.id}]「${result.thread.title}」，状态：${LABELS.status[result.thread.status]}。`)
          }
          if (action === 'delete') {
            if (!args.id) return fail('delete 需要 id。')
            deleteThread(root, args.id)
            return ok(`已删除线索 ${args.id}。`)
          }
          return fail('action 只能是 list / create / update / delete。')
        } catch (error) {
          return fail(`线索操作失败：${error?.message ?? error}`)
        }
      },
    },
    {
      name: 'reading_mark',
      description: '记录读者的理解状态。action=question 标记某集笔记里的某个问题（question 为从 1 开始的问题序号，status=got/half/lost，answer 是读者自己的回答）；action=episode 给整集打理解标记并保存读者复述；action=list 读取状态。不要替读者编造回答；只有读者要求记录时才写入。',
      parameters: parameterSchema({
        action: { type: 'string', required: true, enum: ['question', 'episode', 'list'], description: 'question | episode | list' },
        episode: { type: 'integer', minimum: 1, description: '集数。' },
        question: { type: 'integer', minimum: 1, description: 'action=question 时的问题序号。' },
        status: { type: 'string', enum: ['got', 'half', 'lost', 'unset'], description: '问题理解状态。' },
        answer: { type: 'string', description: '读者对这个问题自己的回答。' },
        understanding: { type: 'string', enum: ['stuck', 'half', 'got'], description: '整集理解温度。' },
        recap: { type: 'string', description: '读者对整集的复述。' },
      }),
      output,
      async execute(args = {}, exec) {
        try {
          const root = await rootOf(exec)
          const action = String(args.action ?? '')
          if (action === 'list') return buildAiBrief(root, { episode: args.episode })
          const episode = Number(args.episode)
          if (!Number.isInteger(episode) || episode < 1) return fail('episode 必填。')
          if (action === 'question') {
            const question = Number(args.question)
            if (!Number.isInteger(question) || question < 1) return fail('question 必填，且从 1 开始。')
            const result = setQuestionState(root, { episode, question, status: args.status, answer: args.answer })
            const label = result.state.status ? (LABELS.question[result.state.status] || result.state.status) : '未标记'
            return ok(`已记录第${episode}集问题 ${question}：${label}${result.state.answer ? `；回答：${result.state.answer}` : ''}。`)
          }
          if (action === 'episode') {
            const result = setEpisodeState(root, { episode, understanding: args.understanding, recap: args.recap })
            const label = result.state.understanding ? LABELS.understanding[result.state.understanding] : '未标记'
            return ok(`已记录第${episode}集理解状态：${label}${result.state.recap ? '，复述已保存。' : '。'}`)
          }
          return fail('action 只能是 question / episode / list。')
        } catch (error) {
          return fail(`理解标记失败：${error?.message ?? error}`)
        }
      },
    },
    {
      name: 'reading_note',
      description: '维护读者的摘记（由读者要求记录时才写入）。用 quote 保存原文，text 保存读者自己的话；source=novel 时 ref 是原著节号，source=guide 时 ref 是集数。action=list/create/delete。',
      parameters: parameterSchema({
        action: { type: 'string', required: true, enum: ['list', 'create', 'delete'], description: 'list | create | delete' },
        id: { type: 'string', description: 'delete 时的摘记 id。' },
        text: { type: 'string', description: '读者的批注或摘记。' },
        quote: { type: 'string', description: '可选：原文引句。' },
        kind: { type: 'string', enum: ['thought', 'question', 'quote', 'summary'], description: '摘记类型。' },
        source: { type: 'string', enum: ['novel', 'guide'], description: '引句来源。' },
        ref: { type: 'integer', minimum: 1, description: '来源的节号或集数。' },
      }),
      output,
      async execute(args = {}, exec) {
        try {
          const root = await rootOf(exec)
          const action = String(args.action ?? '')
          if (action === 'list') {
            const notes = readReading(root).notes
            if (!notes.length) return ok('还没有摘记。')
            return ok(notes.map((note) => `- [${note.id}] ${LABELS.noteKind[note.kind] || note.kind}｜${note.source === 'guide' ? `第${note.ref}集笔记` : note.ref ? `原著第${note.ref}节` : '未绑定位置'}｜${note.quote ? `“${note.quote}”｜` : ''}${note.text || '（只引原文）'}`).join('\n'))
          }
          if (action === 'create') {
            const result = saveNote(root, { by: 'assistant', item: {
              kind: args.kind ?? 'thought', source: args.source ?? 'novel', ref: args.ref,
              quote: args.quote, text: args.text,
            } })
            return ok(`已保存摘记 [${result.note.id}]：${result.note.text || result.note.quote}`)
          }
          if (action === 'delete') {
            if (!args.id) return fail('delete 需要 id。')
            deleteNote(root, args.id)
            return ok(`已删除摘记 ${args.id}。`)
          }
          return fail('action 只能是 list / create / delete。')
        } catch (error) {
          return fail(`摘记操作失败：${error?.message ?? error}`)
        }
      },
    },
  ]
}
