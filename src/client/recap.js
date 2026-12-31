    function buildRecapPrompt(epMeta, questions, states, episodeState, projectTitle) {
      const lines = []
      lines.push('我在读《' + (projectTitle || '这本书') + '》的解说笔记第' + pad2(epMeta.number) + '集《' + (epMeta.theme || epMeta.title) + '》。')
      lines.push('下面是我自己的理解，不是标准答案。请先检查我哪里混淆了，不要重新讲整集：')
      const answered = []
      ;(questions || []).forEach(function (question, index) {
        const state = states[epMeta.number + ':q' + (index + 1)] || {}
        if (!state.status && !state.answer) return
        const label = state.status ? (QUESTION_LABEL[state.status] || state.status) : '未标记'
        answered.push('Q' + (index + 1) + '：' + question)
        answered.push('我的理解（' + label + '）：' + (state.answer || '（只标了状态，还没写）'))
      })
      if (episodeState?.recap) {
        answered.push('整集复述：' + episodeState.recap)
      }
      if (answered.length) {
        lines.push(...answered)
      } else {
        lines.push('我还没有作答。请先只问我 Q1，等我回答后再继续。')
      }
      lines.push('还卡着的地方：' + ((questions || []).map(function (question, index) {
        const state = states[epMeta.number + ':q' + (index + 1)] || {}
        return state.status === 'lost' || state.status === 'half' ? 'Q' + (index + 1) : null
      }).filter(Boolean).join('、') || '还没有标出来'))
      lines.push('')
      lines.push('请这样帮我：每次只处理一个卡点。先用一句话指出我混淆的地方；再给一个笔记或原著里的线索，标明它是剧情事实、笔记作者的解读，还是核查补充；最后问我一个很小的问题确认。不要替我编答案，也不要一口气给完整结论。')
      lines.push('如果需要核对，请先用 reading_guide 读第' + pad2(epMeta.number) + '集笔记（必要时用 reading_source 查原著），不要把推断说成原文事实。')
      return lines.join('\n')
    }

    function NoteComposer({ defaultRef, defaultSource = 'guide', onSaveNote, notify }) {
      const [kind, setKind] = useState('thought')
      const [source, setSource] = useState(defaultSource)
      const [ref, setRef] = useState(String(defaultRef || 1))
      const [text, setText] = useState('')
      const [quote, setQuote] = useState('')
      const [saving, setSaving] = useState(false)

      useEffect(function () {
        if (defaultRef && source === defaultSource) setRef(String(defaultRef))
      }, [defaultRef, defaultSource, source])

      async function submit() {
        if (saving) return
        if (!text.trim() && !quote.trim()) {
          notify('写一句自己的话，或附上一段原文。', 'error')
          return
        }
        setSaving(true)
        try {
          await onSaveNote({
            kind, source, quote, text,
            ref: ref ? Number(ref) : null,
          })
          setText('')
          setQuote('')
          notify('摘记已保存。', 'success')
        } catch (error) {
          notify(String(error?.message ?? error), 'error')
        } finally {
          setSaving(false)
        }
      }

      return h('div', { className: 'rp-form-stack' },
        h('div', { className: 'rp-form-grid three' },
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-note-kind' }, '类型'),
            h('select', { id: 'rp-note-kind', className: 'rp-select', value: kind, onChange: function (event) { setKind(event.target.value) } },
              NOTE_KINDS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) }))),
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-note-source' }, '来源'),
            h('select', { id: 'rp-note-source', className: 'rp-select', value: source, onChange: function (event) { setSource(event.target.value) } },
              h('option', { value: 'novel' }, '原著'),
              h('option', { value: 'guide' }, '解说笔记'))),
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-note-ref' }, source === 'guide' ? '集数' : '原著节数'),
            h('input', {
              id: 'rp-note-ref', className: 'rp-input', type: 'number', min: 1, value: ref,
              onChange: function (event) { setRef(event.target.value) },
            }))),
        h('div', { className: 'rp-field' },
          h('label', { htmlFor: 'rp-note-text' }, '我的批注 / 复述'),
          h('textarea', {
            id: 'rp-note-text', className: 'rp-textarea', rows: 2, value: text,
            placeholder: '写下自己的话：这里为什么重要？我联想到什么？',
            onChange: function (event) { setText(event.target.value) },
          })),
        h('div', { className: 'rp-field' },
          h('label', { htmlFor: 'rp-note-quote' }, '原文摘句（可选）'),
          h('textarea', {
            id: 'rp-note-quote', className: 'rp-textarea', rows: 2, value: quote,
            placeholder: '抄下或从原著里引用一句原文。',
            onChange: function (event) { setQuote(event.target.value) },
          })),
        h('div', { className: 'rp-form-actions', style: { marginTop: 0 } },
          h('button', { type: 'button', className: 'rp-btn primary', disabled: saving || (!text.trim() && !quote.trim()), onClick: submit },
            saving ? '保存中…' : '保存摘记')))
    }

    function NoteItem({ note, onDelete, notify }) {
      const [confirm, setConfirm] = useState(false)
      const [deleting, setDeleting] = useState(false)
      const location = note.source === 'guide'
        ? '解说笔记 · 第 ' + pad2(note.ref) + ' 集'
        : note.ref ? '原著 · 第 ' + note.ref + ' 节' : '未绑定位置'
      async function remove() {
        setDeleting(true)
        try {
          await onDelete(note.id)
          notify('摘记已删除。', 'success')
        } catch (error) {
          notify(String(error?.message ?? error), 'error')
          setDeleting(false)
          setConfirm(false)
        }
      }
      return h('div', { className: 'rp-note' },
        h('div', { className: 'rp-note-head' },
          h('span', { className: 'rp-chip muted' }, NOTE_LABEL[note.kind] || note.kind),
          h('span', { className: 'rp-tiny' }, location),
          note.by === 'assistant' ? h('span', { className: 'rp-chip muted' }, 'AI 记') : null,
          h('span', { style: { marginLeft: 'auto' } },
            confirm
              ? h('span', { className: 'rp-actions' },
                h('button', { type: 'button', className: 'rp-btn danger small', disabled: deleting, onClick: remove }, deleting ? '删除中…' : '确认删除'),
                h('button', { type: 'button', className: 'rp-btn ghost small', disabled: deleting, onClick: function () { setConfirm(false) } }, '取消'))
              : h('button', { type: 'button', className: 'rp-btn ghost small', 'aria-label': '删除摘记', onClick: function () { setConfirm(true) } }, h(Icon, { name: 'trash', size: 13 })))),
        note.quote ? h('div', { className: 'rp-note-quote' }, '“' + note.quote + '”') : null,
        note.text ? h('div', { className: 'rp-note-text', style: { marginTop: note.quote ? 7 : 0 } }, note.text) : null)
    }

    function RecapPage({
      snap, episode, onEpisodeChange, onOpenEpisode, onSaveNote, onDeleteNote, onOpenThreads, notify, chapter,
    }) {
      const episodes = snap.guide.episodes || []
      const epMeta = episodes.find(function (item) { return item.number === episode })
      const episodeState = snap.reading.episodeStates?.[String(episode)] || {}
      const states = snap.reading.questions || {}
      const questions = epMeta?.questions || []
      const openThreads = (snap.reading.threads || []).filter(function (thread) {
        return thread.status === 'open' || thread.status === 'partial'
      }).sort(function (a, b) {
        return (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) || (b.latestEpisode || 0) - (a.latestEpisode || 0)
      })
      const stuckAll = []
      for (const ep of episodes) {
        ;(ep.questions || []).forEach(function (question, index) {
          const state = states[ep.number + ':q' + (index + 1)] || {}
          if (state.status === 'half' || state.status === 'lost') {
            stuckAll.push({ episode: ep.number, index: index + 1, question, state, theme: ep.theme })
          }
        })
      }
      const prompt = epMeta ? buildRecapPrompt(epMeta, questions, states, episodeState, snap.project?.title) : ''

      const header = h('div', { className: 'rp-page-head' },
        h('div', { className: 'rp-page-head-main' },
          h('div', { className: 'rp-eyebrow' }, '回顾与复述'),
          h('h1', { className: 'rp-title' }, '读到这里，带走三样'),
          h('p', { className: 'rp-lede' }, epMeta
            ? '一集读完，不要求记住所有细节。能用自己的话说出这一集在争什么、还欠哪一个答案，就已经在往前走了。'
            : '即使没有解说笔记，也可以在这里留下自己的摘记、跨集线索和问题；它们会一直留在手边。')),
        h('div', { className: 'rp-actions' },
          h('button', { type: 'button', className: 'rp-btn ghost', onClick: onOpenThreads }, h(Icon, { name: 'threads', size: 15 }), '去脉络页')))

      const nav = episodes.length ? h(EpisodeNav, { episodes, value: episode, onChange: onEpisodeChange }) : null

      const understanding = episodeState.understanding ? TEMP_LABEL[episodeState.understanding] : '还没标记'
      const questionsCard = epMeta ? h('section', { className: 'rp-card' },
        h('div', { className: 'rp-kicker' }, '第 ' + pad2(epMeta.number) + ' 集 · ' + (epMeta.theme || epMeta.title)),
        h('div', { className: 'rp-chip-row', style: { margin: '8px 0 10px' } },
          h('span', { className: 'rp-chip ' + (episodeState.understanding === 'got' ? 'got' : episodeState.understanding === 'half' ? 'half' : episodeState.understanding === 'stuck' ? 'lost' : 'muted') }, '整集：' + understanding),
          epMeta.updated ? h('span', { className: 'rp-chip muted' }, '笔记更新 ' + epMeta.updated) : null),
        epMeta.oneLine ? h('p', { className: 'rp-char-detail-line' }, epMeta.oneLine) : h('p', { className: 'rp-tiny' }, '这一集还没有精讲笔记。'),
        questions.length ? h('div', { style: { marginTop: 14 } }, questions.map(function (question, index) {
          const state = states[epMeta.number + ':q' + (index + 1)] || {}
          const label = state.status ? (QUESTION_LABEL[state.status] || state.status) : '未标记'
          return h('div', { key: index, className: 'rp-stuck-item' },
            h('div', { className: 'rp-stuck-item-main' },
              h('div', { className: 'rp-chip-row', style: { marginBottom: 5 } },
                h('span', { className: 'rp-chip muted' }, 'Q' + (index + 1)),
                h('span', { className: 'rp-chip ' + (state.status === 'got' ? 'got' : state.status === 'half' ? 'half' : state.status === 'lost' ? 'lost' : 'muted') }, label)),
              h('div', { className: 'rp-stuck-q' }, question),
              state.answer ? h('div', { className: 'rp-stuck-a' }, '我的回答：' + state.answer) : null),
            h('button', { type: 'button', className: 'rp-btn ghost small', onClick: function () { onOpenEpisode(epMeta.number) } }, '回本集'))
        })) : null,
        h('div', { className: 'rp-form-actions' },
          h('button', { type: 'button', className: 'rp-btn', onClick: function () { onOpenEpisode(epMeta.number) } }, '回到本集'))
      ) : null

      const promptCard = epMeta ? h('section', { className: 'rp-card' },
        h('div', { className: 'rp-aside-head' },
          h('div', { className: 'rp-aside-title' }, '让 AI 检查我的复述'),
          h('span', { className: 'rp-chip muted' }, '不重新概述全集')),
        h('p', { className: 'rp-tiny', style: { marginBottom: 9 } }, '把下面这段提示贴回目标会话。它会先指出你混淆的地方，再给线索，不会直接替你讲完。'),
        h('div', { className: 'rp-prompt-box' }, prompt),
        h('div', { className: 'rp-form-actions' },
          h('button', {
            type: 'button', className: 'rp-btn primary',
            onClick: async function () {
              const copied = await copyText(prompt)
              notify(copied ? '复述检查提示已复制。' : '复制没有成功，可以展开后手动复制。', copied ? 'success' : 'error')
            },
          }, h(Icon, { name: 'copy', size: 15 }), '复制给 AI 的检查提示'))) : null

      const notes = snap.reading.notes || []
      const notesCard = h('section', { className: 'rp-card' },
        h('div', { className: 'rp-kicker', style: { marginBottom: 10 } }, '我的摘记 · ' + notes.length + ' 条'),
        h('div', { className: 'rp-form-stack' },
          h('div', { className: 'rp-field' },
            h('span', { className: 'rp-field-label' }, '写一条摘记'),
            h(NoteComposer, { defaultRef: epMeta ? episode : chapter, defaultSource: epMeta ? 'guide' : 'novel', onSaveNote, notify })),
          notes.length ? h('div', { className: 'rp-note-list' }, notes.map(function (note) {
            return h(NoteItem, { key: note.id, note, onDelete: onDeleteNote, notify })
          })) : h('div', { className: 'rp-empty', style: { padding: '18px 14px' } }, h('p', null, '还没有摘记。可以在原著里选中一句，或在这里写一条。'))))

      const stuckCard = h('section', { className: 'rp-card' },
        h('div', { className: 'rp-kicker', style: { marginBottom: 9 } }, '还卡着的地方 · ' + stuckAll.length),
        stuckAll.length ? stuckAll.map(function (item) {
          return h('div', { key: item.episode + ':' + item.index, className: 'rp-stuck-item' },
            h('div', { className: 'rp-stuck-item-main' },
              h('div', { className: 'rp-chip-row', style: { marginBottom: 5 } },
                h('span', { className: 'rp-chip muted' }, '第 ' + pad2(item.episode) + ' 集'),
                h('span', { className: 'rp-chip ' + (item.state.status === 'lost' ? 'lost' : 'half') }, QUESTION_LABEL[item.state.status] || item.state.status)),
              h('div', { className: 'rp-stuck-q' }, 'Q' + item.index + ' · ' + item.question),
              item.state.answer ? h('div', { className: 'rp-stuck-a' }, '我的回答：' + item.state.answer) : null),
            h('button', { type: 'button', className: 'rp-btn ghost small', onClick: function () { onOpenEpisode(item.episode) } }, '回去看'))
        }) : h('p', { className: 'rp-tiny' }, '还没有标出“半懂 / 还卡着”的问题。读的时候在问题下面点一下，它们会集中到这里。'))

      const threadsCard = h('section', { className: 'rp-card' },
        h('div', { className: 'rp-aside-head' },
          h('div', { className: 'rp-kicker' }, '还没收回的线索 · ' + openThreads.length),
          h('button', { type: 'button', className: 'rp-linkbtn', style: { fontSize: 12 }, onClick: onOpenThreads }, '去脉络页')),
        openThreads.length ? openThreads.slice(0, 8).map(function (thread) {
          return h('div', { key: thread.id, className: 'rp-stuck-item' },
            h('div', { className: 'rp-stuck-item-main' },
              h('div', { className: 'rp-chip-row', style: { marginBottom: 5 } },
                h('span', { className: 'rp-chip ' + (thread.status === 'partial' ? 'half' : 'muted') }, STATUS_LABEL[thread.status] || thread.status),
                h('span', { className: 'rp-tiny' }, '第 ' + pad2(thread.plantedEpisode) + ' 集提出')),
              h('div', { className: 'rp-stuck-q' }, thread.title),
              thread.question ? h('div', { className: 'rp-stuck-a' }, thread.question) : null))
        }) : h('p', { className: 'rp-tiny' }, '暂时没有登记的跨集线索。'))

      return h('div', { className: 'rp-page' }, header, nav,
        h('div', { className: 'rp-recap-grid' },
          h('div', { className: 'rp-recap-stack' }, questionsCard, promptCard, notesCard),
          h('div', { className: 'rp-recap-stack' }, stuckCard, threadsCard)))
    }

    function CaptureDialog({
      capture, threads, currentEpisode, maxEpisode, onClose, onSaveThread, onAppendEvidence, onSaveNote, notify,
    }) {
      const [mode, setMode] = useState(capture.noteMode ? 'note' : 'thread')
      const [existingId, setExistingId] = useState('')
      const [title, setTitle] = useState('')
      const [question, setQuestion] = useState('')
      const [kind, setKind] = useState('mystery')
      const [plantedEpisode, setPlantedEpisode] = useState(currentEpisode || 1)
      const [threadNote, setThreadNote] = useState('')
      const [noteKind, setNoteKind] = useState('question')
      const [noteText, setNoteText] = useState('')
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')

      const existing = (threads || []).find(function (thread) { return thread.id === existingId })
      const max = Math.max(maxEpisode || 1, 46, currentEpisode || 1)

      async function saveThreadMode() {
        if (!existingId && !title.trim()) {
          setError('新建线索需要一个标题。')
          return
        }
        setSaving(true)
        setError('')
        try {
          if (existingId) {
            await onAppendEvidence({
              id: existingId, quote: capture.quote, source: capture.source, ref: capture.ref, note: threadNote,
            })
            notify('已把这句话加到「' + (existing?.title || '这条线索') + '」。', 'success')
          } else {
            await onSaveThread({
              title, question, kind, status: 'open', priority: 'normal', plantedEpisode: Number(plantedEpisode),
              summary: '', evidence: [{ quote: capture.quote, source: capture.source, ref: capture.ref, note: threadNote }],
            })
            notify('新线索已记下，原句已经作为依据。', 'success')
          }
          onClose()
        } catch (saveError) {
          setError(String(saveError?.message ?? saveError))
        } finally {
          setSaving(false)
        }
      }

      async function saveNoteMode() {
        if (!noteText.trim() && !capture.quote) {
          setError('至少写一句自己的批注，或保留原句。')
          return
        }
        setSaving(true)
        setError('')
        try {
          await onSaveNote({
            kind: noteKind, source: capture.source, ref: capture.ref, quote: capture.quote, text: noteText,
          })
          notify('摘记已保存，并附带这段原句。', 'success')
          onClose()
        } catch (saveError) {
          setError(String(saveError?.message ?? saveError))
        } finally {
          setSaving(false)
        }
      }

      const sourceLabel = capture.source === 'guide'
        ? '解说笔记 · 第 ' + pad2(capture.ref) + ' 集'
        : '原著 · 第 ' + capture.ref + ' 节'

      return h(Modal, {
        title: '把这句话放进脉络',
        sub: '原句可以成为线索的依据，也可以只留一条自己的摘记。',
        onClose,
      },
        h('div', { className: 'rp-chip-row', style: { marginBottom: 10 } },
          h('span', { className: 'rp-chip muted' }, sourceLabel),
          h('span', { className: 'rp-tiny' }, '读脉只记录你确认保存的内容')),
        h('div', { className: 'rp-quote-box' }, '“' + capture.quote + '”'),
        error ? h('div', { className: 'rp-errorbar', role: 'alert' }, error) : null,
        h('div', { className: 'rp-chip-row', style: { marginBottom: 13 } },
          h('button', { type: 'button', className: 'rp-chip', 'aria-pressed': mode === 'thread', onClick: function () { setMode('thread') } }, h(Icon, { name: 'threads', size: 13 }), '记入线索'),
          h('button', { type: 'button', className: 'rp-chip', 'aria-pressed': mode === 'note', onClick: function () { setMode('note') } }, h(Icon, { name: 'edit', size: 13 }), '写摘记')),
        mode === 'thread' ? h('div', { className: 'rp-form-stack' },
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-cap-existing' }, '接到哪里'),
            h('select', {
              id: 'rp-cap-existing', className: 'rp-select', value: existingId,
              onChange: function (event) { setExistingId(event.target.value) },
            },
              h('option', { value: '' }, '新建一条线索'),
              (threads || []).map(function (thread) {
                return h('option', { key: thread.id, value: thread.id }, thread.title + '（' + (STATUS_LABEL[thread.status] || thread.status) + '）')
              }))),
          existing ? h('div', { className: 'rp-statusbox' },
            h('b', { style: { color: 'var(--rp-text)' } }, existing.title),
            existing.question ? h('div', null, existing.question) : null)
            : h('div', null,
              h('div', { className: 'rp-form-stack' },
                h('div', { className: 'rp-field' },
                  h('label', { htmlFor: 'rp-cap-title' }, '线索标题'),
                  h('input', { id: 'rp-cap-title', className: 'rp-input', value: title, autoFocus: true, placeholder: '这句话让你想追问什么？', onChange: function (event) { setTitle(event.target.value) } })),
                h('div', { className: 'rp-form-grid' },
                  h('div', { className: 'rp-field' },
                    h('label', { htmlFor: 'rp-cap-kind' }, '类型'),
                    h('select', { id: 'rp-cap-kind', className: 'rp-select', value: kind, onChange: function (event) { setKind(event.target.value) } },
                      KIND_OPTIONS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) }))),
                  h('div', { className: 'rp-field' },
                    h('label', { htmlFor: 'rp-cap-episode' }, '在第几集提出'),
                    h('select', { id: 'rp-cap-episode', className: 'rp-select', value: plantedEpisode, onChange: function (event) { setPlantedEpisode(event.target.value) } },
                      h(EpisodeNumberOptions, { max, value: plantedEpisode })))))),
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-cap-note' }, existing ? '补一句为什么把它放进这条线索（可选）' : '补充说明（可选）'),
            h('input', { id: 'rp-cap-note', className: 'rp-input', value: threadNote, placeholder: '例如：这句话让我觉得他不只是在帮忙，而是在下一步棋。', onChange: function (event) { setThreadNote(event.target.value) } })))
          : h('div', { className: 'rp-form-stack' },
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-cap-note-kind' }, '摘记类型'),
              h('select', { id: 'rp-cap-note-kind', className: 'rp-select', value: noteKind, onChange: function (event) { setNoteKind(event.target.value) } },
                NOTE_KINDS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) }))),
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-cap-note-text' }, '我的批注'),
              h('textarea', { id: 'rp-cap-note-text', className: 'rp-textarea', rows: 3, value: noteText, placeholder: '这句话为什么值得记？它让你想到什么？', onChange: function (event) { setNoteText(event.target.value) } }))),
        h('div', { className: 'rp-form-actions' },
          h('button', { type: 'button', className: 'rp-btn ghost', onClick: onClose }, '取消'),
          h('button', {
            type: 'button', className: 'rp-btn primary', disabled: saving,
            onClick: mode === 'thread' ? saveThreadMode : saveNoteMode,
          }, saving ? '保存中…' : mode === 'thread' ? (existingId ? '加到这条线索' : '新建线索并引用') : '保存摘记')))
    }
