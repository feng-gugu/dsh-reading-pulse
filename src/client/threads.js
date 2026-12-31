    function Modal({ title, sub, onClose, children, wide = false }) {
      useEffect(function () {
        function onKey(event) {
          if (event.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', onKey)
        return function () { document.removeEventListener('keydown', onKey) }
      }, [onClose])
      return h('div', {
        className: 'rp-modal-scrim', role: 'presentation',
        onMouseDown: function (event) { if (event.target === event.currentTarget) onClose() },
      }, h('section', {
        className: 'rp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title,
        style: wide ? { width: 'min(880px, 100%)' } : undefined,
      },
        h('div', { className: 'rp-modal-head' },
          h('div', null,
            h('div', { className: 'rp-modal-title' }, title),
            sub ? h('div', { className: 'rp-modal-sub' }, sub) : null),
          h('button', { type: 'button', className: 'rp-btn ghost icon-only', 'aria-label': '关闭', onClick: onClose }, h(Icon, { name: 'close', size: 17 }))),
        h('div', { className: 'rp-modal-body' }, children)))
    }

    function EpisodeNumberOptions({ max, value }) {
      const top = Math.max(max || 1, Number(value) || 1)
      const options = []
      for (let number = 1; number <= top; number++) {
        options.push(h('option', { key: number, value: number }, '第 ' + pad2(number) + ' 集'))
      }
      return options
    }

    function ThreadDialog({ item, currentEpisode, maxEpisode, onClose, onSave, onDelete, notify }) {
      const editing = Boolean(item?.id)
      const [form, setForm] = useState(function () {
        return {
          title: item?.title || '',
          question: item?.question || '',
          summary: item?.summary || '',
          kind: item?.kind || 'mystery',
          status: item?.status || 'open',
          priority: item?.priority || 'normal',
          plantedEpisode: item?.plantedEpisode || currentEpisode || 1,
          resolvedEpisode: item?.resolvedEpisode || '',
          evidence: item?.evidence ? item.evidence.map(function (evidence) { return { ...evidence } }) : [],
        }
      })
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [confirmDelete, setConfirmDelete] = useState(false)

      function update(key, value) {
        setForm(function (previous) { return { ...previous, [key]: value } })
      }

      async function submit() {
        if (saving) return
        if (!String(form.title).trim()) {
          setError('先给这条线索写一个标题。')
          return
        }
        setSaving(true)
        setError('')
        const payload = {
          title: form.title,
          question: form.question,
          summary: form.summary,
          kind: form.kind,
          status: form.status,
          priority: form.priority,
          plantedEpisode: Number(form.plantedEpisode),
          resolvedEpisode: form.resolvedEpisode ? Number(form.resolvedEpisode) : null,
          evidence: form.evidence,
        }
        if (editing) payload.id = item.id
        try {
          await onSave(payload)
          notify(editing ? '线索已更新。' : '新线索已记下。', 'success')
          onClose()
        } catch (saveError) {
          setError(String(saveError?.message ?? saveError))
        } finally {
          setSaving(false)
        }
      }

      async function remove() {
        if (saving || !editing) return
        setSaving(true)
        setError('')
        try {
          await onDelete(item.id)
          notify('线索已删除。', 'success')
          onClose()
        } catch (deleteError) {
          setError(String(deleteError?.message ?? deleteError))
          setConfirmDelete(false)
        } finally {
          setSaving(false)
        }
      }

      const max = Math.max(maxEpisode || 1, Number(form.plantedEpisode) || 1, Number(form.resolvedEpisode) || 1, 46)

      return h(Modal, {
        title: editing ? '编辑这条跨集线索' : '新建一条跨集线索',
        sub: '线索不是猜结局，是把“我还在等哪个答案”留在手边。',
        onClose,
      },
        error ? h('div', { className: 'rp-errorbar', role: 'alert' }, error) : null,
        h('div', { className: 'rp-form-stack' },
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-th-title' }, '标题'),
            h('input', {
              id: 'rp-th-title', className: 'rp-input', value: form.title, autoFocus: true,
              placeholder: '例如：他为什么在这里改了主意？',
              onChange: function (event) { update('title', event.target.value) },
            })),
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-th-question' }, '想继续追的问题'),
            h('textarea', {
              id: 'rp-th-question', className: 'rp-textarea', rows: 2, value: form.question,
              placeholder: '这条线索真正让你卡住的是什么？',
              onChange: function (event) { update('question', event.target.value) },
            })),
          h('div', { className: 'rp-form-grid three' },
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-th-kind' }, '类型'),
              h('select', { id: 'rp-th-kind', className: 'rp-select', value: form.kind, onChange: function (event) { update('kind', event.target.value) } },
                KIND_OPTIONS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) }))),
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-th-status' }, '状态'),
              h('select', { id: 'rp-th-status', className: 'rp-select', value: form.status, onChange: function (event) { update('status', event.target.value) } },
                STATUS_OPTIONS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) }))),
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-th-priority' }, '优先级'),
              h('select', { id: 'rp-th-priority', className: 'rp-select', value: form.priority, onChange: function (event) { update('priority', event.target.value) } },
                PRIORITY_OPTIONS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) })))),
          h('div', { className: 'rp-form-grid' },
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-th-planted' }, '在第几集埋下 / 提出'),
              h('select', { id: 'rp-th-planted', className: 'rp-select', value: form.plantedEpisode, onChange: function (event) { update('plantedEpisode', event.target.value) } },
                h(EpisodeNumberOptions, { max, value: form.plantedEpisode }))),
            h('div', { className: 'rp-field' },
              h('label', { htmlFor: 'rp-th-resolved' }, '在第几集回收（还没回收就留空）'),
              h('select', { id: 'rp-th-resolved', className: 'rp-select', value: form.resolvedEpisode, onChange: function (event) { update('resolvedEpisode', event.target.value) } },
                h('option', { value: '' }, '还没回收'),
                h(EpisodeNumberOptions, { max, value: form.resolvedEpisode })))),
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-th-summary' }, '现在读到哪里、知道了什么'),
            h('textarea', {
              id: 'rp-th-summary', className: 'rp-textarea', rows: 3, value: form.summary,
              placeholder: '记下目前的理解，不必一次写完整。',
              onChange: function (event) { update('summary', event.target.value) },
            })),
          form.evidence.length ? h('div', { className: 'rp-field' },
            h('span', { className: 'rp-field-label' }, '原文依据（' + form.evidence.length + '）'),
            form.evidence.map(function (evidence, index) {
              return h('div', { key: evidence.id || index, className: 'rp-evidence-row' },
                h('div', { className: 'rp-evidence-meta' },
                  h('span', null, (evidence.source === 'guide' ? '解说笔记 · 第 ' + pad2(evidence.ref) + ' 集' : '原著 · 第 ' + (evidence.ref ?? '?') + ' 节') + (evidence.note ? ' · ' + evidence.note : '')),
                  h('button', {
                    type: 'button', className: 'rp-linkbtn', style: { color: 'var(--rp-err)' },
                    onClick: function () { update('evidence', form.evidence.filter(function (_, current) { return current !== index })) },
                  }, '移除')),
                h('div', { className: 'rp-evidence-quote' }, '“' + evidence.quote + '”'))
            })) : null),
        h('div', { className: 'rp-form-actions', style: { justifyContent: 'space-between' } },
          editing ? (confirmDelete
            ? h('div', { className: 'rp-actions' },
              h('button', { type: 'button', className: 'rp-btn danger', disabled: saving, onClick: remove }, saving ? '删除中…' : '确认删除'),
              h('button', { type: 'button', className: 'rp-btn ghost', disabled: saving, onClick: function () { setConfirmDelete(false) } }, '再想想'))
            : h('button', { type: 'button', className: 'rp-btn ghost', onClick: function () { setConfirmDelete(true) } }, h(Icon, { name: 'trash', size: 14 }), '删除线索')) : h('span'),
          h('div', { className: 'rp-actions' },
            h('button', { type: 'button', className: 'rp-btn ghost', onClick: onClose }, '取消'),
            h('button', { type: 'button', className: 'rp-btn primary', disabled: saving, onClick: submit }, saving ? '保存中…' : (editing ? '保存修改' : '记下线索')))))
    }

    function ThreadsPage({
      snap, episode, onSaveThread, onDeleteThread, onOpenEvidence, notify,
    }) {
      const [statusFilter, setStatusFilter] = useState('all')
      const [kindFilter, setKindFilter] = useState('all')
      const [query, setQuery] = useState('')
      const [dialog, setDialog] = useState(null)
      const episodes = snap.guide.episodes || []
      const maxEpisode = Math.max(46, ...episodes.map(function (item) { return item.number || 0 }))
      const map = snap.guide.map || { lines: [], factions: [] }
      const mapLabels = (map.lines || []).map(function (line) { return line.label }).filter(Boolean)
      const mapTitle = mapLabels.length
        ? '先记住' + (mapLabels.length === 3 ? '三条线' : '这几条线') + '：' + mapLabels.join('、')
        : '先记住读前地图'
      const overview = snap.guide.overview
      const threads = snap.reading.threads || []

      const filtered = useMemo(function () {
        const needle = query.trim().toLowerCase()
        return threads.filter(function (thread) {
          if (statusFilter !== 'all' && thread.status !== statusFilter) return false
          if (kindFilter !== 'all' && thread.kind !== kindFilter) return false
          if (!needle) return true
          return [thread.title, thread.question, thread.summary, ...(thread.tags || [])]
            .join(' ').toLowerCase().includes(needle)
        }).slice().sort(function (a, b) {
          return (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9)
            || (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1)
            || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
        })
      }, [threads, statusFilter, kindFilter, query])

      const statusCounts = useMemo(function () {
        const counts = { all: threads.length, open: 0, partial: 0, resolved: 0, dropped: 0 }
        for (const thread of threads) counts[thread.status] = (counts[thread.status] || 0) + 1
        return counts
      }, [threads])

      const header = h('div', { className: 'rp-page-head' },
        h('div', { className: 'rp-page-head-main' },
          h('div', { className: 'rp-eyebrow' }, '理清脉络'),
          h('h1', { className: 'rp-title' }, '把问题接到下一集'),
          h('p', { className: 'rp-lede' }, '一集里冒出来的问题，不必当场解决。把还不能回答的留成线索，下一集读到证据时再回来补上一句。')),
        h('div', { className: 'rp-actions' },
          h('button', { type: 'button', className: 'rp-btn primary', onClick: function () { setDialog({ item: null }) } },
            h(Icon, { name: 'plus', size: 16 }), '新建线索')))

      const mapCard = (map.lines?.length || overview) ? h('section', { className: 'rp-map-card' },
        h('div', { className: 'rp-map-head' },
          h('div', null,
            h('div', { className: 'rp-kicker' }, '读前地图 · ' + (overview?.title || '总览')),
            h('h2', { className: 'rp-map-title' }, mapTitle)),
          h('span', { className: 'rp-pill' }, '从总览笔记读取')),
        map.lines?.length ? h('div', { className: 'rp-map-lines' }, map.lines.map(function (line, index) {
          return h('div', { key: index, className: 'rp-map-line' },
            h('b', null, line.label || '·'),
            h('p', null, line.text))
        })) : null,
        map.factions?.length ? h('div', { className: 'rp-map-factions' }, map.factions.map(function (item, index) {
          return h('span', { key: index, className: 'rp-faction' }, item.label ? h('b', null, item.label + '：') : null, item.text)
        })) : null,
        overview?.blocks ? h('details', { className: 'rp-map-details' },
          h('summary', null, '展开完整读前总览（人物、制度与读法）'),
          h(MarkdownBlocks, { blocks: overview.blocks })) : null) : null

      const toolbar = h('div', { className: 'rp-toolbar' },
        [['all', '全部'], ['open', '未解'], ['partial', '部分明白'], ['resolved', '已回收'], ['dropped', '先搁置']].map(function (option) {
          return h('button', {
            key: option[0], type: 'button', className: 'rp-chip', 'aria-pressed': statusFilter === option[0],
            onClick: function () { setStatusFilter(option[0]) },
          }, option[1] + ' ' + (statusCounts[option[0]] || 0))
        }),
        h('select', {
          className: 'rp-select', 'aria-label': '按类型筛选线索', style: { width: 'auto' }, value: kindFilter,
          onChange: function (event) { setKindFilter(event.target.value) },
        },
          h('option', { value: 'all' }, '所有类型'),
          KIND_OPTIONS.map(function (option) { return h('option', { key: option[0], value: option[0] }, option[1]) })),
        h('input', {
          className: 'rp-input', value: query, placeholder: '搜线索…', 'aria-label': '搜索线索',
          onChange: function (event) { setQuery(event.target.value) },
        }))

      const cards = filtered.length ? h('div', { className: 'rp-thread-grid' }, filtered.map(function (thread) {
        const evidence = (thread.evidence || [])[0]
        const timeline = '第 ' + pad2(thread.plantedEpisode) + ' 集提出'
          + (thread.latestEpisode && thread.latestEpisode !== thread.plantedEpisode ? ' · 最近推进到第 ' + pad2(thread.latestEpisode) + ' 集' : '')
          + (thread.resolvedEpisode ? ' · 第 ' + pad2(thread.resolvedEpisode) + ' 集回收' : '')
        return h('article', { key: thread.id, className: 'rp-card rp-thread-card' },
          h('div', { className: 'rp-thread-top' },
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'rp-chip-row', style: { marginBottom: 7 } },
                h('span', { className: 'rp-chip ' + (thread.status === 'open' ? 'muted' : thread.status === 'resolved' ? 'got' : thread.status === 'dropped' ? 'muted' : 'half') }, STATUS_LABEL[thread.status] || thread.status),
                h('span', { className: 'rp-chip' }, KIND_LABEL[thread.kind] || thread.kind),
                thread.priority === 'high' ? h('span', { className: 'rp-chip half' }, '优先看') : null,
                thread.by === 'assistant' || thread.by === 'seed' ? h('span', { className: 'rp-chip muted' }, thread.by === 'assistant' ? 'AI 记' : '读前线索') : null),
              h('h3', { className: 'rp-thread-title' }, thread.title)),
            h('button', {
              type: 'button', className: 'rp-btn ghost small', 'aria-label': '编辑线索',
              onClick: function () { setDialog({ item: thread }) },
            }, h(Icon, { name: 'edit', size: 14 }), '编辑')),
          thread.question ? h('p', { className: 'rp-thread-question' }, thread.question) : null,
          thread.summary ? h('p', { className: 'rp-thread-summary' }, thread.summary) : null,
          evidence ? h('div', { className: 'rp-thread-evidence' }, '“' + evidence.quote + '”') : null,
          h('div', { className: 'rp-thread-meta' },
            h('span', null, timeline),
            h('span', null, '依据 ' + (thread.evidence?.length || 0) + ' 条')),
          h('div', { className: 'rp-thread-foot' },
            h('div', { className: 'rp-chip-row' },
              evidence && evidence.ref ? h('button', {
                type: 'button', className: 'rp-btn small',
                onClick: function () { onOpenEvidence(evidence) },
              }, h(Icon, { name: evidence.source === 'guide' ? 'episode' : 'source', size: 14 }), evidence.source === 'guide' ? '回笔记看第 ' + pad2(evidence.ref) + ' 集' : '回原著看第 ' + evidence.ref + ' 节') : null),
            h('button', { type: 'button', className: 'rp-btn ghost small', onClick: function () { setDialog({ item: thread }) } }, '继续补一句', h(Icon, { name: 'arrow', size: 13 }))))
      })) : h('div', { className: 'rp-empty' },
        h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'threads', size: 32 })),
        h('strong', null, threads.length ? '没有符合筛选条件的线索' : '还没有把问题留下来'),
        h('p', null, threads.length ? '换一个状态或类型看看。' : '读完一集后，把“我还想知道什么”记成一条线索。也可以在原著里选中一句，作为它的原文依据。'),
        h('div', { className: 'rp-actions' },
          h('button', { type: 'button', className: 'rp-btn primary', onClick: function () { setDialog({ item: null }) } }, h(Icon, { name: 'plus', size: 15 }), '新建第一条线索')))

      return h('div', { className: 'rp-page' }, header, mapCard, toolbar, cards,
        dialog ? h(ThreadDialog, {
          item: dialog.item,
          currentEpisode: episode || snap.selectedEpisode || 1,
          maxEpisode,
          onClose: function () { setDialog(null) },
          onSave: onSaveThread,
          onDelete: onDeleteThread,
          notify,
        }) : null)
    }
