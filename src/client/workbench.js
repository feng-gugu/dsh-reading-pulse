    function Workbench(props) {
      const { sessionId, remote } = props
      const [snap, setSnap] = useState(null)
      const [phase, setPhase] = useState('loading')
      const [error, setError] = useState('')
      const [page, setPage] = useState('episode')
      const [episode, setEpisode] = useState(null)
      const [episodeData, setEpisodeData] = useState(null)
      const [episodeLoading, setEpisodeLoading] = useState(false)
      const [episodeError, setEpisodeError] = useState('')
      const [episodeFetchToken, setEpisodeFetchToken] = useState(0)
      const [chapter, setChapter] = useState(1)
      const [chapterData, setChapterData] = useState(null)
      const [chapterLoading, setChapterLoading] = useState(false)
      const [chapterError, setChapterError] = useState('')
      const [chapterFetchToken, setChapterFetchToken] = useState(0)
      const [focusTerm, setFocusTerm] = useState(null)
      const [focusName, setFocusName] = useState(null)
      const [capture, setCapture] = useState(null)
      const [toast, setToast] = useState(null)

      const requestRef = useRef(0)
      const autoPagedRef = useRef(false)
      const episodeRef = useRef(null)
      const chapterRef = useRef(1)
      const bookIdRef = useRef(null)
      const contentRef = useRef(null)
      const toastTimer = useRef(null)

      useEffect(function () { episodeRef.current = episode }, [episode])
      useEffect(function () { chapterRef.current = chapter }, [chapter])
      useEffect(function () { return function () { if (toastTimer.current) clearTimeout(toastTimer.current) } }, [])
      useEffect(function () { if (contentRef.current) contentRef.current.scrollTop = 0 }, [page])

      const notify = useCallback(function (message, tone = 'info') {
        const entry = { id: Date.now() + Math.random(), message: String(message ?? ''), tone }
        setToast(entry)
        if (toastTimer.current) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(function () {
          setToast(function (current) { return current && current.id === entry.id ? null : current })
        }, tone === 'error' ? 5200 : 3200)
      }, [])

      const load = useCallback(async function (options = {}) {
        if (!remote) {
          setPhase('error')
          setError('无法连接读脉的后台读取服务。请确认插件已经启用，再刷新页面重试。')
          return
        }
        const requestId = ++requestRef.current
        setPhase(function (previous) { return previous === 'ready' ? 'refreshing' : 'loading' })
        setError('')
        try {
          let data
          for (let attempt = 0; ; attempt++) {
            try {
              data = await Promise.resolve(remote.getSnapshot(sessionId, {
                bookId: options.bookId || bookIdRef.current || undefined,
                episode: options.episode ?? episodeRef.current ?? undefined,
              })).then(unwrap)
              break
            } catch (readError) {
              if (String(readError?.message || '').includes('会话尚未加载') && attempt < 7) {
                await new Promise(function (resolve) { setTimeout(resolve, 250 * 2 ** attempt) })
                if (requestRef.current !== requestId) return
                continue
              }
              throw readError
            }
          }
          if (requestRef.current !== requestId) return
          if (!data || data.ok === false) throw new Error(data?.message || '读取失败')
          setSnap(data)
          setPhase('ready')
          if (!autoPagedRef.current) {
            autoPagedRef.current = true
            if (!data.guide.episodes.length && data.book) setPage('source')
          }
          const previousEpisode = episodeRef.current
          const stillExists = previousEpisode != null && data.guide.episodes.some(function (item) { return item.number === previousEpisode })
          const nextEpisode = options.episode != null ? options.episode : stillExists ? previousEpisode : data.selectedEpisode
          if (nextEpisode != null) {
            episodeRef.current = nextEpisode
            setEpisode(nextEpisode)
          }
          if (options.resetEpisodeData) {
            setEpisodeData(null)
            setEpisodeFetchToken(function (value) { return value + 1 })
          }
          if (data.book) {
            const bookChanged = bookIdRef.current !== data.book.id
            bookIdRef.current = data.book.id
            if (bookChanged || options.resetChapter) {
              chapterRef.current = data.book.currentChapter || 1
              setChapter(chapterRef.current)
              setChapterData(null)
              setChapterFetchToken(function (value) { return value + 1 })
            }
          }
        } catch (readError) {
          if (requestRef.current !== requestId) return
          setError(String(readError?.message ?? readError))
          setPhase('error')
        }
      }, [remote, sessionId])

      useEffect(function () { load() }, [load])

      useEffect(function () {
        if (page !== 'episode' || episode == null || !remote) return undefined
        let cancelled = false
        setEpisodeLoading(true)
        setEpisodeError('')
        Promise.resolve(remote.getEpisode(sessionId, { episode })).then(unwrap).then(function (result) {
          if (cancelled) return
          if (!result || result.ok === false) throw new Error(result?.message || '这一集没有读出来。')
          setEpisodeData(result.episode)
        }).catch(function (readError) {
          if (cancelled) return
          setEpisodeData(null)
          setEpisodeError(String(readError?.message ?? readError))
        }).finally(function () {
          if (!cancelled) setEpisodeLoading(false)
        })
        return function () { cancelled = true }
      }, [page, episode, episodeFetchToken, remote, sessionId])

      useEffect(function () {
        if (page !== 'source' || !remote || !snap?.book) return undefined
        let cancelled = false
        setChapterLoading(true)
        setChapterError('')
        Promise.resolve(remote.getChapter(sessionId, { bookId: snap.book.id, chapter })).then(unwrap).then(function (result) {
          if (cancelled) return
          if (!result || result.ok === false) throw new Error(result?.message || '这一节没有读出来。')
          setChapterData(result)
        }).catch(function (readError) {
          if (cancelled) return
          setChapterData(null)
          setChapterError(String(readError?.message ?? readError))
        }).finally(function () {
          if (!cancelled) setChapterLoading(false)
        })
        return function () { cancelled = true }
      }, [page, chapter, chapterFetchToken, remote, sessionId, snap?.book?.id])

      const call = useCallback(async function (method, payload) {
        if (!remote) throw new Error('无法连接读脉的后台服务。')
        const fn = remote[method]
        if (typeof fn !== 'function') throw new Error('后台还没有注册读脉接口“' + method + '”，请重启 DSH 后再试。')
        const result = await Promise.resolve(fn(sessionId, payload || {})).then(unwrap)
        if (result && result.ok === false) throw new Error(result.message || result.code || '操作没有成功。')
        return result
      }, [remote, sessionId])

      async function reload(options = {}) {
        await load({ ...options, episode: options.episode ?? episodeRef.current ?? undefined })
      }

      async function refresh() {
        setEpisodeFetchToken(function (value) { return value + 1 })
        setChapterFetchToken(function (value) { return value + 1 })
        await load({ episode: episodeRef.current ?? undefined })
      }

      async function saveQuestion(payload) {
        await call('setQuestionState', payload)
        await reload()
      }

      async function saveEpisode(payload) {
        await call('setEpisodeState', payload)
        await reload()
      }

      async function saveThread(item) {
        const result = await call('saveThread', { item, episode: episodeRef.current ?? 1 })
        await reload()
        return result.thread
      }

      async function deleteThread(id) {
        await call('deleteThread', { id })
        await reload()
      }

      async function appendEvidence(payload) {
        const result = await call('appendEvidence', payload)
        await reload()
        return result.thread
      }

      async function saveNote(item) {
        const result = await call('saveNote', { item })
        await reload()
        return result.note
      }

      async function deleteNote(id) {
        await call('deleteNote', { id })
        await reload()
      }

      async function searchBook(query) {
        if (!bookIdRef.current) throw new Error('还没有导入原著。')
        const result = await call('searchBook', { bookId: bookIdRef.current, query })
        return result.hits || []
      }

      async function importBook(path) {
        const result = await call('importBook', { path })
        if (result?.book?.id) bookIdRef.current = result.book.id
        setPage('source')
        await load({
          bookId: result?.book?.id,
          episode: episodeRef.current ?? undefined,
          resetChapter: true,
        })
        return result
      }

      async function switchBook(bookId) {
        if (!bookId || bookId === bookIdRef.current) return
        try {
          await call('selectBook', { bookId })
          bookIdRef.current = bookId
          setChapterData(null)
          setChapterError('')
          setPage('source')
          await load({ bookId, episode: episodeRef.current ?? undefined, resetChapter: true })
        } catch (switchError) {
          notify(String(switchError?.message ?? switchError), 'error')
        }
      }

      function openEpisode(next) {
        episodeRef.current = next
        setEpisode(next)
        setEpisodeData(null)
        setEpisodeError('')
        setPage('episode')
      }

      function handleEpisodeChange(next) {
        episodeRef.current = next
        setEpisode(next)
        setEpisodeData(null)
        setEpisodeError('')
        if (page !== 'episode' && page !== 'recap') setPage('episode')
      }

      async function changeChapter(next) {
        if (!snap?.book) return
        const bookId = snap.book.id
        chapterRef.current = next
        setChapter(next)
        setChapterData(null)
        setChapterError('')
        try {
          await call('setProgress', { bookId, chapter: next })
          setSnap(function (previous) {
            if (!previous || !previous.book || previous.book.id !== bookId) return previous
            return {
              ...previous,
              book: { ...previous.book, currentChapter: next },
              books: (previous.books || []).map(function (book) {
                return book.id === bookId ? { ...book, currentChapter: next } : book
              }),
            }
          })
        } catch (progressError) {
          notify(String(progressError?.message ?? progressError), 'error')
        }
      }

      function openConcept(term) {
        setFocusTerm(term)
        setPage('concepts')
      }

      function openCharacter(name) {
        setFocusName(name)
        setPage('characters')
      }

      function openEvidence(evidence) {
        if (!evidence || evidence.ref == null) return
        if (evidence.source === 'guide') {
          openEpisode(Number(evidence.ref))
        } else {
          setPage('source')
          changeChapter(Number(evidence.ref))
        }
      }

      if (!snap) {
        if (phase === 'error') {
          return h('div', { className: 'rp-app' },
            h('main', { className: 'rp-content' },
              h('div', { className: 'rp-empty' },
                h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'book', size: 34 })),
                h('strong', null, '读脉还没有读起来'),
                h('p', null, error || '正在等待后台读取服务。'),
                h('div', { className: 'rp-actions' },
                  h('button', { type: 'button', className: 'rp-btn primary', onClick: function () { load() } }, '再试一次')))))
        }
        return h('div', { className: 'rp-app' },
          h('main', { className: 'rp-content' },
            h('div', { className: 'rp-loading' },
              h('div', { className: 'rp-skeleton', style: { height: 130 } }),
              h('div', { className: 'rp-skeleton', style: { height: 70 } }),
              h('div', { className: 'rp-skeleton', style: { height: 260 } }))))
      }

      let pageNode = null
      if (page === 'episode') {
        pageNode = h(EpisodePage, {
          snap, episode, episodeData,
          loading: episodeLoading, error: episodeError,
          onEpisodeChange: handleEpisodeChange, onSaveQuestion: saveQuestion, onSaveEpisode: saveEpisode,
          onOpenCharacter: openCharacter, onOpenConcept: openConcept, notify,
        })
      } else if (page === 'source') {
        pageNode = h(SourcePage, {
          snap, chapter, chapterData, loading: chapterLoading, error: chapterError,
          onChapterChange: changeChapter, onSearch: searchBook, onCapture: setCapture,
          onOpenConcept: openConcept, onOpenThreads: function () { setPage('threads') },
          onImportBook: importBook, onBookChange: switchBook, notify,
        })
      } else if (page === 'threads') {
        pageNode = h(ThreadsPage, {
          snap, episode, onSaveThread: saveThread, onDeleteThread: deleteThread,
          onOpenEvidence: openEvidence, notify,
        })
      } else if (page === 'characters') {
        pageNode = h(CharactersPage, { snap, focusName, onOpenEpisode: openEpisode })
      } else if (page === 'concepts') {
        pageNode = h(ConceptsPage, { snap, episode, focusTerm })
      } else if (page === 'recap') {
        pageNode = h(RecapPage, {
          snap, episode, onEpisodeChange: handleEpisodeChange, onOpenEpisode: openEpisode,
          onSaveNote: saveNote, onDeleteNote: deleteNote,
          onOpenThreads: function () { setPage('threads') }, notify, chapter,
        })
      }

      return h('div', { className: 'rp-app' },
        h('aside', { className: 'rp-rail', 'aria-label': '读脉导航' },
          h('div', { className: 'rp-brand' },
            h('div', { className: 'rp-brand-seal' }, h(Icon, { name: 'threads', size: 23 })),
            h('div', { className: 'rp-brand-name' }, '读脉')),
          h('nav', { className: 'rp-rail-nav', 'aria-label': '工作台页面' },
            PAGE_DEFS.map(function (item) {
              const key = item[0]
              return h('button', {
                key, type: 'button', className: 'rp-rail-item' + (page === key ? ' active' : ''),
                'aria-current': page === key ? 'page' : undefined, title: item[3],
                onClick: function () { setPage(key) },
              }, h(Icon, { name: item[2], size: 19 }), item[1])
            })),
          h('div', { className: 'rp-rail-foot' },
            h('div', { className: 'rp-rail-thread' }),
            h('div', { className: 'rp-rail-note' }, '不改笔记'))),
        h('div', { className: 'rp-shell' },
          h('header', { className: 'rp-top' },
            h('div', { className: 'rp-top-title', title: snap.project.title || '读脉' }, snap.project.title || '读脉'),
            h('span', { className: 'rp-top-rule' }),
            h('div', { className: 'rp-top-sub', title: snap.project.subtitle || '' }, snap.project.subtitle || '把笔记和原著读成一条脉络'),
            h('span', { className: 'rp-top-spacer' }),
            h('span', { className: 'rp-pill rp-hide-mobile' }, h('span', { className: 'rp-dot' }),
              '笔记 ' + snap.guide.progress.noteCount + '/' + (snap.guide.progress.total || '—') + ' 讲'),
            snap.book ? h('span', { className: 'rp-pill rp-hide-mobile' }, '原著 ' + snap.book.chapterCount + ' 节') : null,
            h('button', {
              type: 'button', className: 'rp-iconbtn', title: '刷新笔记与原著', 'aria-label': '刷新笔记与原著',
              disabled: phase === 'loading', onClick: refresh,
            }, h(Icon, { name: 'refresh', size: 17 }))),
          h('main', { className: 'rp-content', ref: contentRef },
            error ? h('div', { className: 'rp-errorbar', role: 'alert', style: { maxWidth: 1240, margin: '0 auto 12px' } }, error) : null,
            pageNode)),
        capture ? h(CaptureDialog, {
          capture,
          threads: snap.reading.threads || [],
          currentEpisode: episodeRef.current || snap.selectedEpisode || 1,
          maxEpisode: Math.max(46, ...(snap.guide.episodes || []).map(function (item) { return item.number || 0 })),
          onClose: function () { setCapture(null) },
          onSaveThread: saveThread,
          onAppendEvidence: appendEvidence,
          onSaveNote: saveNote,
          notify,
        }) : null,
        toast ? h('div', {
          className: 'rp-toast' + (toast.tone === 'error' ? ' error' : toast.tone === 'success' ? ' success' : ''),
          role: toast.tone === 'error' ? 'alert' : 'status', 'aria-live': 'polite',
        }, toast.tone === 'error' ? h(Icon, { name: 'close', size: 14 }) : h(Icon, { name: 'check', size: 14 }), toast.message) : null)
    }

    return {
      inject: ['slots', 'remote'],
      async apply(ctx) {
        try {
          if (typeof document !== 'undefined' && !document.getElementById('dsh-reading-pulse-ui-css')) {
            const tag = document.createElement('style')
            tag.id = 'dsh-reading-pulse-ui-css'
            tag.textContent = CSS
            document.head.appendChild(tag)
            ctx.effect(function () { return function () { try { tag.remove() } catch { /* ignore */ } } })
          }
        } catch { /* host without DOM */ }
        let panelRemote = null
        try {
          const dispose = await ctx.remote.$mount(TYPERT_REMOTE)
          if (typeof dispose === 'function') {
            ctx.effect(function () { return function () { try { dispose() } catch { /* already disposed */ } } })
          }
          panelRemote = ctx.get('remote.readingPulse') ?? null
          if (!panelRemote) console.error('[reading-pulse] remote.readingPulse 未注册')
        } catch (mountError) {
          console.error('[reading-pulse] panel remote mount 失败', mountError)
        }
        ctx.effect(function () {
          return ctx.slots.inject('conversation.view', function () {
            return ctx.slots.register({
              name: 'conversation.view',
              id: 'reading-pulse.view',
              label: '读脉',
              order: 35,
              inject: function (sessionId) { return { sessionId, remote: panelRemote } },
            }, Workbench)
          })
        })
      },
    }
  },
})
