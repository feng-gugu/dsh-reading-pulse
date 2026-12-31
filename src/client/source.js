    function SourcePage({
      snap, chapter, chapterData, loading, error,
      onChapterChange, onSearch, onCapture, onOpenConcept, onOpenThreads, onImportBook, onBookChange, notify,
    }) {
      const book = snap.book
      const [selection, setSelection] = useState('')
      const [query, setQuery] = useState('')
      const [hits, setHits] = useState(null)
      const [searching, setSearching] = useState(false)
      const [font, setFont] = useState('normal')
      const [importPath, setImportPath] = useState('')
      const [importing, setImporting] = useState(false)
      const [importOpen, setImportOpen] = useState(false)
      const textRef = useRef(null)

      useEffect(function () {
        setSelection('')
      }, [chapter, book?.id])
      useEffect(function () { setImportOpen(false) }, [book?.id])

      async function importNow() {
        if (!importPath.trim() || importing) return
        setImporting(true)
        try {
          const result = await onImportBook(importPath.trim())
          notify(result.message || '已导入原著', 'success')
        } catch (importError) {
          notify(String(importError?.message ?? importError), 'error')
        } finally {
          setImporting(false)
        }
      }

      const header = h('div', { className: 'rp-page-head' },
        h('div', { className: 'rp-page-head-main' },
          h('div', { className: 'rp-eyebrow' }, '对照原著'),
          h('h1', { className: 'rp-title' }, '回到原著原文'),
          h('p', { className: 'rp-lede' }, '原著的节与指南的集数不一定一一对应。读到笔记里引用原著的地方，可以回来找原句；选中一句话，就能把它记成线索或摘记。')),
        h('div', { className: 'rp-actions' },
          h('span', { className: 'rp-pill' }, h(Icon, { name: 'book', size: 14 }), book ? book.chapterCount + ' 节' : '未导入')))

      if (!book) {
        return h('div', { className: 'rp-page' }, header,
          h('div', { className: 'rp-empty' },
            h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'book', size: 34 })),
            h('strong', null, '还没有把原著带进来'),
            h('p', null, '直接支持 EPUB、TXT、Markdown、HTML、DOCX（最大 60 MB）。本机有 pdftotext 或 Calibre 的 ebook-convert 时，还可以导入 PDF、AZW3、MOBI、FB2、LIT、RTF、ODT。'),
            h('div', { className: 'rp-card', style: { maxWidth: 680, margin: '18px auto 0', textAlign: 'left' } },
              h('div', { className: 'rp-field' },
                h('label', { htmlFor: 'rp-import-path' }, '书籍文件路径（可相对当前工作区）'),
                h('input', {
                  id: 'rp-import-path', className: 'rp-input', value: importPath,
                  placeholder: '例如 书籍/我的书.epub',
                  onChange: function (event) { setImportPath(event.target.value) },
                  onKeyDown: function (event) { if (event.key === 'Enter') importNow() },
                })),
              h('div', { className: 'rp-form-actions' },
                h('button', { type: 'button', className: 'rp-btn primary', disabled: importing || !importPath.trim(), onClick: importNow },
                  importing ? '正在拆书…' : '导入原著')))))
      }

      async function runSearch(event) {
        if (event) event.preventDefault()
        const value = query.trim()
        if (!value) return
        setSearching(true)
        try {
          const results = await onSearch(value)
          setHits(Array.isArray(results) ? results : [])
        } catch (searchError) {
          notify(String(searchError?.message ?? searchError), 'error')
        } finally {
          setSearching(false)
        }
      }

      function handleSelection() {
        const container = textRef.current
        if (!container) return
        const sel = window.getSelection()
        if (!sel || sel.isCollapsed || !sel.rangeCount) return
        const range = sel.getRangeAt(0)
        if (!container.contains(range.commonAncestorContainer)) return
        const value = sel.toString().trim()
        if (value.length < 2) return
        if (value.length > 1200) {
          notify('一次引用太长了，先选一小句。', 'error')
          return
        }
        setSelection(value)
      }

      function clearSelection() {
        setSelection('')
        try { window.getSelection()?.removeAllRanges() } catch { /* ignore */ }
      }

      const paragraphs = chapterData?.text ? chapterData.text.split(/\n+/).map(function (part) { return part.trim() }).filter(Boolean) : []
      const relatedTerms = chapterData?.text ? (snap.guide.concepts || []).filter(function (concept) {
        const terms = String(concept.term || '').split(/[\/、]/).filter(Boolean)
        return terms.some(function (term) { return chapterData.text.includes(term) })
      }).slice(0, 7) : []
      const openThreads = (snap.reading.threads || []).filter(function (thread) {
        return thread.status === 'open' || thread.status === 'partial'
      }).sort(function (a, b) {
        return (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) || (b.latestEpisode || 0) - (a.latestEpisode || 0)
      }).slice(0, 5)
      const prevChapter = chapter > 1 ? chapter - 1 : null
      const nextChapter = chapter < book.chapterCount ? chapter + 1 : null

      return h('div', { className: 'rp-page' }, header,
        importOpen ? h('div', { className: 'rp-card', style: { marginBottom: 14 } },
          h('div', { className: 'rp-field' },
            h('label', { htmlFor: 'rp-import-path' }, '导入另一本原著（相对当前工作区或绝对路径）'),
            h('input', {
              id: 'rp-import-path', className: 'rp-input', value: importPath,
              placeholder: '例如 书籍/我的另一本书.epub',
              onChange: function (event) { setImportPath(event.target.value) },
              onKeyDown: function (event) { if (event.key === 'Enter') importNow() },
            })),
          h('div', { className: 'rp-form-actions' },
            h('button', { type: 'button', className: 'rp-btn ghost', onClick: function () { setImportOpen(false) } }, '取消'),
            h('button', { type: 'button', className: 'rp-btn primary', disabled: importing || !importPath.trim(), onClick: importNow },
              importing ? '正在拆书…' : '导入并切换')))
        : null,
        h('div', { className: 'rp-source-head' },
          h('div', null,
            h('div', { className: 'rp-kicker' }, '《' + book.title + '》' + (book.author ? ' · ' + book.author : '')),
            h('h2', { className: 'rp-source-title' }, '第 ' + (chapterData?.chapter ?? chapter) + ' 节 · ' + (chapterData?.title || (loading ? '载入中…' : error ? '载入失败' : ''))),
            h('div', { className: 'rp-hero-meta', style: { marginTop: 6 } },
              h('span', null, '第 ' + chapter + ' / ' + book.chapterCount + ' 节'),
              h('span', null, '阅读节：按导入时的自然节拆分，不等同于指南里的集数'))),
          h('div', { className: 'rp-actions' },
            snap.books && snap.books.length > 1 ? h('select', {
              className: 'rp-select', 'aria-label': '切换原著', style: { width: 'auto', maxWidth: 220 },
              value: book.id, onChange: function (event) { onBookChange(event.target.value) },
            }, snap.books.map(function (item) {
              return h('option', { key: item.id, value: item.id }, item.title)
            })) : null,
            h('button', {
              type: 'button', className: 'rp-btn small',
              onClick: function () { setImportOpen(function (value) { return !value }) },
            }, importOpen ? '收起导入' : '导入新书'),
            h('button', { type: 'button', className: 'rp-btn icon-only', 'aria-label': '上一节', disabled: !prevChapter, onClick: function () { if (prevChapter) onChapterChange(prevChapter) } }, h(Icon, { name: 'left', size: 17 })),
            h('select', {
              className: 'rp-select', 'aria-label': '选择原文章节', style: { width: 'auto', maxWidth: 310 },
              value: chapter, onChange: function (event) { onChapterChange(Number(event.target.value)) },
            }, book.chapters.map(function (item) {
              return h('option', { key: item.id, value: item.index }, '第 ' + item.index + ' 节 · ' + item.title)
            })),
            h('button', { type: 'button', className: 'rp-btn icon-only', 'aria-label': '下一节', disabled: !nextChapter, onClick: function () { if (nextChapter) onChapterChange(nextChapter) } }, h(Icon, { name: 'right', size: 17 })),
            h('button', {
              type: 'button', className: 'rp-btn icon-only', title: '换字号', 'aria-label': '切换阅读字号',
              onClick: function () { setFont(function (value) { return value === 'normal' ? 'large' : value === 'large' ? 'small' : 'normal' }) },
            }, h('span', { style: { fontSize: 14, fontWeight: 600 } }, font === 'normal' ? '字' : font === 'large' ? '大字' : '小字')))),
        h('div', { className: 'rp-source-grid' },
          h('div', { className: 'rp-reading-stack' },
            h('article', { className: 'rp-reader' },
              h('div', { className: 'rp-reader-toolbar' },
                h('span', { className: 'rp-reader-label' }, '原文 · ' + (chapterData?.chars ? chapterData.chars.toLocaleString('zh-CN') + ' 字' : '载入中')),
                book.splitNote ? h('span', { className: 'rp-tiny' }, book.splitNote) : null),
              loading ? h('div', { className: 'rp-reading-stack' },
                h('div', { className: 'rp-skeleton', style: { height: 22, width: '40%' } }),
                h('div', { className: 'rp-skeleton', style: { height: 18, width: '92%' } }),
                h('div', { className: 'rp-skeleton', style: { height: 18, width: '87%' } }),
                h('div', { className: 'rp-skeleton', style: { height: 18, width: '90%' } }))
              : error ? h('div', null, h('div', { className: 'rp-errorbar', role: 'alert' }, error))
              : chapterData ? h('div', {
                ref: textRef, className: 'rp-reader-text ' + (font === 'large' ? 'font-large' : font === 'small' ? 'font-small' : ''),
                onMouseUp: handleSelection, onTouchEnd: handleSelection,
              }, paragraphs.length ? paragraphs.map(function (paragraph, index) {
                return h('p', { key: index }, paragraph)
              }) : h('p', null, '这一节没有正文。'))
              : null,
              chapterData?.truncated ? h('div', { className: 'rp-tiny', style: { marginTop: 12 } }, '本节较长，只显示了开头部分。') : null,
              selection ? h('div', { className: 'rp-selectbar', role: 'group', 'aria-label': '引用选中的原句' },
                h('span', { className: 'rp-selectbar-label' }, '选中了'),
                h('span', { className: 'rp-selectbar-quote', title: selection }, '“' + selection + '”'),
                h('button', { type: 'button', className: 'rp-btn primary small', onClick: function () { onCapture({ quote: selection, source: 'novel', ref: chapter, noteMode: false }); clearSelection() } }, '记入线索'),
                h('button', { type: 'button', className: 'rp-btn small', onClick: function () { onCapture({ quote: selection, source: 'novel', ref: chapter, noteMode: true }); clearSelection() } }, '写摘记'),
                h('button', { type: 'button', className: 'rp-btn ghost small', onClick: clearSelection }, '取消')) : null),
            h('div', { className: 'rp-tiny', style: { padding: '0 6px' } }, '小提示：在原文里拖选一句，就能把这句话接到已有线索，或写成自己的摘记。')),
          h('aside', { className: 'rp-aside', 'aria-label': '原著随读助手' },
            h('section', { className: 'rp-aside-card' },
              h('div', { className: 'rp-aside-head' }, h('div', { className: 'rp-aside-title' }, '在原著里找一句')),
              h('form', { className: 'rp-searchbox', onSubmit: runSearch },
                h('input', {
                  className: 'rp-input', value: query, placeholder: '人名、台词、关键词…',
                  'aria-label': '在原著里检索', onChange: function (event) { setQuery(event.target.value) },
                }),
                h('button', { type: 'submit', className: 'rp-btn icon-only', 'aria-label': '检索', disabled: searching || !query.trim() }, h(Icon, { name: 'search', size: 16 }))),
              hits === null ? h('div', { className: 'rp-aside-note' }, '比如搜一个反复出现的人名、物件或线索词，再回到上下文核对。')
                : hits.length === 0 ? h('div', { className: 'rp-aside-note' }, searching ? '正在找…' : '原文里没有找到这个词。')
                : h('div', { className: 'rp-results' }, hits.map(function (hit, index) {
                  return h('button', {
                    key: index, type: 'button', className: 'rp-result',
                    onClick: function () { onChapterChange(hit.chapter) },
                  },
                    h('span', { className: 'rp-result-title' }, '第 ' + hit.chapter + ' 节 · ' + hit.chapterTitle),
                    h('span', { className: 'rp-result-snippet' }, hit.snippet))
                }))),
            relatedTerms.length ? h('section', { className: 'rp-aside-card' },
              h('div', { className: 'rp-aside-head' }, h('div', { className: 'rp-aside-title' }, '这一节碰到的词')),
              h('div', { className: 'rp-term-list' }, relatedTerms.map(function (concept) {
                return h('button', {
                  key: concept.term, type: 'button', className: 'rp-term', onClick: function () { onOpenConcept(concept.term) },
                },
                  h('span', { className: 'rp-term-name' }, concept.term),
                  h('span', { className: 'rp-term-def' }, concept.definition))
              }))) : null,
            openThreads.length ? h('section', { className: 'rp-aside-card' },
              h('div', { className: 'rp-aside-head' },
                h('div', { className: 'rp-aside-title' }, '读原文时，手边带着的问题'),
                h('button', { type: 'button', className: 'rp-linkbtn', style: { fontSize: 12 }, onClick: onOpenThreads }, '全部线索')),
              h('div', { className: 'rp-term-list' }, openThreads.map(function (thread) {
                return h('div', { key: thread.id, className: 'rp-term' },
                  h('span', { className: 'rp-term-name' }, thread.title),
                  h('span', { className: 'rp-term-def' }, (thread.question || thread.summary || '').slice(0, 90)))
              }))) : null)))
    }
