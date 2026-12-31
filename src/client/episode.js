    function QuestionCard({ episode, index, text: questionText, state, onSave, notify }) {
      const savedStatus = state?.status || ''
      const savedAnswer = state?.answer || ''
      const [status, setStatus] = useState(savedStatus)
      const [answer, setAnswer] = useState(savedAnswer)
      const [open, setOpen] = useState(Boolean(savedAnswer))
      const [saving, setSaving] = useState(false)

      useEffect(function () {
        setStatus(savedStatus)
        setAnswer(savedAnswer)
      }, [savedStatus, savedAnswer])

      async function persist(nextStatus, nextAnswer) {
        setSaving(true)
        try {
          await onSave({
            episode,
            question: index,
            status: nextStatus || 'unset',
            answer: nextAnswer,
          })
        } catch (error) {
          notify(String(error?.message ?? error), 'error')
        } finally {
          setSaving(false)
        }
      }

      async function choose(next) {
        const value = savedStatus === next && status === next ? '' : next
        setStatus(value)
        if (value === 'half' || value === 'lost') setOpen(true)
        await persist(value, answer)
      }

      const dirty = status !== savedStatus || answer !== savedAnswer

      return h('div', { className: 'rp-question' },
        h('div', { className: 'rp-question-head' },
          h('span', { className: 'rp-q-num' }, 'Q' + index),
          h('div', null,
            h('div', { className: 'rp-q-text' }, ...renderInline(questionText)),
            h('div', { className: 'rp-q-actions' },
              QUESTION_OPTIONS.map(function (option) {
                const value = option[0]
                const label = option[1]
                return h('button', {
                  key: value, type: 'button', className: 'rp-chip' + (status === value ? ' ' + value : ''),
                  'aria-pressed': status === value, disabled: saving,
                  onClick: function () { choose(value) },
                }, status === value ? h(Icon, { name: 'check', size: 12 }) : null, label)
              }),
              savedAnswer ? h('button', {
                type: 'button', className: 'rp-btn ghost small',
                onClick: function () { setOpen(function (value) { return !value }) },
              }, open ? '收起回答' : '看我的回答') : h('button', {
                type: 'button', className: 'rp-btn ghost small',
                onClick: function () { setOpen(true) },
              }, '写下我的回答')),
            savedAnswer && !open ? h('div', { className: 'rp-q-answer' }, savedAnswer) : null,
            open ? h('div', { className: 'rp-q-editor' },
              h('textarea', {
                className: 'rp-textarea', rows: 2, value: answer,
                'aria-label': '第 ' + index + ' 题我的回答',
                placeholder: '用自己的话答一句，不必写成标准答案…',
                onChange: function (event) { setAnswer(event.target.value) },
              }),
              h('div', { className: 'rp-form-actions', style: { marginTop: 8 } },
                h('button', {
                  type: 'button', className: 'rp-btn primary small',
                  disabled: saving || !dirty, onClick: function () { persist(status, answer) },
                }, saving ? '保存中…' : (savedAnswer ? '保存回答' : '记下回答')))) : null))
      )
    }

    function QuestionTracker({ episode, questions, states, onSave, notify }) {
      if (!questions || !questions.length) return null
      return h('div', { className: 'rp-section' },
        h('div', { className: 'rp-section-title' }, '本集要回答的问题'),
        h('p', { className: 'rp-tiny', style: { marginBottom: 10 } }, '先试着自己答。答不出就点“还卡着”，它会去到回顾页，等你回来再补。'),
        questions.map(function (question, index) {
          const key = episode + ':q' + (index + 1)
          return h(QuestionCard, {
            key, episode, index: index + 1, text: question, state: states[key], onSave, notify,
          })
        }))
    }

    function EpisodeAside({ episodeData, concepts, questions, states, episodeState, onSaveEpisode, notify, onOpenConcept }) {
      const savedUnderstanding = episodeState?.understanding || ''
      const savedRecap = episodeState?.recap || ''
      const [understanding, setUnderstanding] = useState(savedUnderstanding)
      const [recap, setRecap] = useState(savedRecap)
      const [saving, setSaving] = useState('')

      useEffect(function () {
        setUnderstanding(savedUnderstanding)
        setRecap(savedRecap)
      }, [savedUnderstanding, savedRecap])

      async function chooseUnderstanding(value) {
        if (understanding === value || saving) return
        const previous = understanding
        setUnderstanding(value)
        setSaving('understanding')
        try {
          await onSaveEpisode({ episode: episodeData.number, understanding: value })
        } catch (error) {
          setUnderstanding(previous)
          notify(String(error?.message ?? error), 'error')
        } finally {
          setSaving('')
        }
      }

      async function saveRecap() {
        setSaving('recap')
        try {
          await onSaveEpisode({ episode: episodeData.number, recap })
          notify('复述已保存。之后可以在“回顾”里复制给 AI 检查。', 'success')
        } catch (error) {
          notify(String(error?.message ?? error), 'error')
        } finally {
          setSaving('')
        }
      }

      const recapDirty = recap !== savedRecap
      const stuck = (questions || []).map(function (question, index) {
        return { index: index + 1, status: states[episodeData.number + ':q' + (index + 1)]?.status || '' }
      }).filter(function (item) { return item.status === 'lost' || item.status === 'half' })
      const episodeConcepts = (concepts || []).filter(function (concept) {
        return (concept.episodes || []).includes(episodeData.number)
      }).slice(0, 7)

      return h('aside', { className: 'rp-aside', 'aria-label': '本集随读助手' },
        h('section', { className: 'rp-aside-card' },
          h('div', { className: 'rp-aside-head' },
            h('div', { className: 'rp-aside-title' }, '这一集，你跟到哪了？'),
            saving === 'understanding' ? h('span', { className: 'rp-tiny' }, '保存中…') : null),
          h('div', { className: 'rp-temp-grid', role: 'group', 'aria-label': '整集理解状态' },
            TEMP_OPTIONS.map(function (option) {
              return h('button', {
                key: option[0], type: 'button', className: 'rp-temp', 'aria-pressed': understanding === option[0],
                onClick: function () { chooseUnderstanding(option[0]) },
              }, option[1])
            })),
          stuck.length
            ? h('div', { className: 'rp-aside-note' }, '还卡着 ' + stuck.map(function (item) { return 'Q' + item.index }).join('、') + '。先带着，不必现在全部弄懂。')
            : h('div', { className: 'rp-aside-note' }, '先只读骨架也行。读不懂的地方点“还卡着”，回头集中问。'),
          h('div', { className: 'rp-aside-note' }, '复述不会自动保存；切换集数前请先点保存。'),
          h('div', { className: 'rp-field', style: { marginTop: 13 } },
            h('label', { htmlFor: 'rp-recap-' + episodeData.number }, '用一句话复述这一集'),
            h('textarea', {
              id: 'rp-recap-' + episodeData.number, className: 'rp-textarea', rows: 3, value: recap,
              placeholder: '例如：这一集上面在造神，下面在逼百姓改田，两条线是一对照…',
              onChange: function (event) { setRecap(event.target.value) },
            }),
            h('div', { className: 'rp-form-actions', style: { marginTop: 8 } },
              h('button', {
                type: 'button', className: 'rp-btn primary small', disabled: saving === 'recap' || !recapDirty,
                onClick: saveRecap,
              }, saving === 'recap' ? '保存中…' : (savedRecap ? '保存复述' : '记下复述'))))),
        episodeConcepts.length ? h('section', { className: 'rp-aside-card' },
          h('div', { className: 'rp-aside-head' }, h('div', { className: 'rp-aside-title' }, '本集词卡')),
          h('div', { className: 'rp-term-list' }, episodeConcepts.map(function (concept) {
            return h('button', {
              key: concept.term, type: 'button', className: 'rp-term', title: '去词卡页查看',
              onClick: function () { onOpenConcept(concept.term) },
            },
              h('span', { className: 'rp-term-name' }, concept.term),
              h('span', { className: 'rp-term-def' }, concept.definition))
          })),
          h('div', { className: 'rp-aside-note' }, '先扫一眼，遇到不懂的词再点开。'))
        : null)
    }

    function CalculusTable({ rows, onOpenCharacter }) {
      if (!rows || !rows.length) {
        return h('div', { className: 'rp-empty' }, h('p', null, '这一集还没有“人物算盘”表。'))
      }
      return h('div', { className: 'rp-calc-wrap' },
        h('div', { className: 'rp-calc', role: 'table', 'aria-label': '本集人物算盘' },
          h('div', { className: 'rp-calc-row rp-calc-head', role: 'row' },
            h('span', { role: 'columnheader' }, '人物'),
            h('span', { role: 'columnheader' }, '此刻要什么'),
            h('span', { role: 'columnheader' }, '做了什么'),
            h('span', { role: 'columnheader' }, '结果 / 代价')),
          rows.map(function (row, index) {
            return h('div', { className: 'rp-calc-row', role: 'row', key: index },
              h('span', { className: 'rp-calc-name', role: 'cell' },
                h('button', {
                  type: 'button', className: 'rp-linkbtn', title: '看这个人物在两集里的算盘',
                  onClick: function () { onOpenCharacter(row.name) },
                }, row.name)),
              h('span', { role: 'cell' }, row.want),
              h('span', { role: 'cell' }, row.did),
              h('span', { role: 'cell' }, row.cost))
          })))
    }

    function EpisodePage({
      snap, episode, episodeData, loading, error,
      onEpisodeChange, onSaveQuestion, onSaveEpisode, onOpenCharacter, onOpenConcept, notify,
    }) {
      const episodes = snap.guide.episodes || []
      const meta = episodes.find(function (item) { return item.number === episode })
      const number = episode ?? meta?.number ?? 1

      const header = h('div', { className: 'rp-page-head' },
        h('div', { className: 'rp-page-head-main' },
          h('div', { className: 'rp-eyebrow' }, '读这一集'),
          h('h1', { className: 'rp-title' }, '先搭骨架，再进场景'),
          h('p', { className: 'rp-lede' }, '一集信息太密时，不必从第一段硬啃。先看一句话和人物算盘，再挑一个场景，最后把还卡着的问题留下。')),
        h('div', { className: 'rp-actions' },
          h('span', { className: 'rp-pill' }, h('span', { className: 'rp-dot' }), '笔记 ' + snap.guide.progress.noteCount + ' 篇')))

      const nav = h(EpisodeNav, { episodes, value: number, onChange: onEpisodeChange })

      if (episode == null) {
        return h('div', { className: 'rp-page' }, header,
          h('div', { className: 'rp-empty' },
            h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'book', size: 32 })),
            h('strong', null, '还没有可读的单集'),
            h('p', null, snap.project?.configured
              ? '先在项目的解说笔记目录里放入一篇按当前模板写的 Obsidian 笔记，再点右上角刷新。读脉会只读地把它拆成分层导读。'
              : '还没有为这个工作区配置读脉项目。先运行 node dsh-reading-pulse/scripts/setup-project.mjs --root <工作区> --guide <笔记目录>，或调用 setupProject 指定解说笔记目录与原著，再刷新。')))
      }

      if (loading || (episode != null && !episodeData && !error)) {
        return h('div', { className: 'rp-page' }, header, nav,
          h('div', { className: 'rp-episode-grid' },
            h('div', { className: 'rp-reading-stack' },
              h('div', { className: 'rp-skeleton', style: { height: 170 } }),
              h('div', { className: 'rp-skeleton', style: { height: 90 } }),
              h('div', { className: 'rp-skeleton', style: { height: 220 } }),
              h('div', { className: 'rp-skeleton', style: { height: 180 } })),
            h('div', { className: 'rp-skeleton', style: { height: 250 } })))
      }

      if (error) {
        return h('div', { className: 'rp-page' }, header, nav,
          h('div', { className: 'rp-errorbar', role: 'alert' }, error),
          h('div', { className: 'rp-empty' }, h('strong', null, '这一集没有读出来'), h('p', null, '可以在顶部刷新，或检查 Obsidian 笔记是否还能打开。')))
      }

      if (!episodeData || !episodeData.hasNote) {
        const prompt = '继续做第' + pad2(number) + '集，按现有单集精讲模板写进当前解说笔记文件夹（' + (snap.project.guideDir || '指南目录') + '），写完更新 README 进度并告诉我。'
        return h('div', { className: 'rp-page' }, header, nav,
          h('div', { className: 'rp-empty' },
            h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'book', size: 32 })),
            h('strong', null, '这一集还没有精讲笔记'),
            h('p', null, '读脉只读你 Obsidian 里已经写好的笔记，不会偷偷替你续写。先让目标会话做完这一集，再回来刷新。'),
            h('div', { style: { maxWidth: 520, margin: '16px auto 0', textAlign: 'left' } },
              h('ol', { className: 'rp-steps' },
                h('li', null, '在目标会话里说：继续第 ' + pad2(number) + ' 集。'),
                h('li', null, 'AI 会先把笔记写进 Obsidian 的「' + (snap.project.guideDir || '指南目录') + '」文件夹。'),
                h('li', null, '回到这里点右上角刷新；它会自动拆成骨架、算盘、场景和词卡。'))),
            h('div', { className: 'rp-actions' },
              h('button', {
                type: 'button', className: 'rp-btn primary',
                onClick: async function () {
                  const copied = await copyText(prompt)
                  notify(copied ? '已复制提示，可以贴回会话里。' : '复制没有成功，可以手写“继续第 ' + pad2(number) + ' 集”。', copied ? 'success' : 'error')
                },
              }, h(Icon, { name: 'copy', size: 15 }), '复制“继续这一集”的提示'))))
      }

      const sections = groupSections(episodeData.blocks)
      // Keep the template-aware classification, but let any note with
      // several H3 subheadings become collapsible scenes too.
      const resolveLayer = function (section) {
        const kind = sectionLayer(section.title)
        if (kind === 'calculus') return (episodeData.calculus && episodeData.calculus.length) ? 'calculus' : 'deep'
        if (kind === 'skeleton' || kind === 'scenes') return kind
        const h3Count = section.blocks.filter(function (block) { return block.type === 'heading' && block.level === 3 }).length
        if (h3Count >= 2 && !/名词|术语|概念|制度|讨论|史实|差异|对比|改编/.test(section.title)) return 'scenes'
        return 'deep'
      }
      const skeletonSections = sections.filter(function (section) { return resolveLayer(section) === 'skeleton' })
      const sceneSections = sections.filter(function (section) { return resolveLayer(section) === 'scenes' })
      const deepSections = sections.filter(function (section) { return resolveLayer(section) === 'deep' })
      const questions = episodeData.questions || []
      const questionSection = skeletonSections.some(function (section) { return /要回答的问题|本集.*问题|读前问题/.test(section.title) })
      const questionStates = snap.reading.questions || {}
      const episodeState = snap.reading.episodeStates?.[String(episodeData.number)] || {}

      const skeletonNodes = []
      if (questions.length && !questionSection) {
        skeletonNodes.push(h(QuestionTracker, {
          key: 'questions', episode: episodeData.number, questions, states: questionStates, onSave: onSaveQuestion, notify,
        }))
      }
      skeletonSections.forEach(function (section, index) {
        if (/要回答的问题|本集.*问题|读前问题/.test(section.title) && questions.length) {
          skeletonNodes.push(h(QuestionTracker, {
            key: 'questions-' + index, episode: episodeData.number, questions, states: questionStates, onSave: onSaveQuestion, notify,
          }))
          const extraBlocks = section.blocks.filter(function (block) { return block.type !== 'list' })
          if (extraBlocks.length) {
            skeletonNodes.push(h('section', { className: 'rp-section', key: 'questions-extra-' + index },
              h(MarkdownBlocks, { blocks: extraBlocks })))
          }
          return
        }
        skeletonNodes.push(h('section', { className: 'rp-section', key: 'sk-' + index },
          h('div', { className: 'rp-section-title' }, section.title),
          h(MarkdownBlocks, { blocks: section.blocks })))
      })
      if (!skeletonNodes.length) {
        skeletonNodes.push(h('div', { className: 'rp-empty' }, h('p', null, '这份笔记还没有可以拆出的读前骨架。可以直接看下面的场景。')))
      }

      const sceneNodes = []
      sceneSections.forEach(function (section, sectionIndex) {
        const scenes = splitScenes(section.blocks)
        if (!scenes.length) return
        if (scenes.length === 1 && !scenes[0].title) {
          if (scenes[0].blocks.length) sceneNodes.push(h('section', { className: 'rp-section', key: 'sc-' + sectionIndex }, h(MarkdownBlocks, { blocks: scenes[0].blocks })))
          return
        }
        scenes.forEach(function (scene, index) {
          if (!scene.title && !scene.blocks.length) return
          const numberMatch = scene.title.match(/^(\d+(?:\.\d+)+)\s*/)
          const eyebrow = numberMatch ? numberMatch[1] : '场景 ' + (index + 1)
          const title = scene.title.replace(/^\d+(?:\.\d+)*\s*/, '') || scene.title || '未命名场景'
          sceneNodes.push(h(Fold, {
            key: 'scene-' + episodeData.number + '-' + sectionIndex + '-' + index,
            eyebrow, title, defaultOpen: index === 0 && sectionIndex === 0,
            resetKey: episodeData.number + ':' + sectionIndex + ':' + index,
          }, h(MarkdownBlocks, { blocks: scene.blocks })))
        })
      })

      const deepNodes = deepSections.map(function (section, index) {
        return h(Fold, {
          key: 'deep-' + episodeData.number + '-' + index,
          title: section.title, sub: section.blocks.length ? '辨析 / 补充' : '',
          resetKey: episodeData.number + ':deep:' + index,
        }, h(MarkdownBlocks, { blocks: section.blocks }))
      })

      const nextEpisode = episodes.find(function (item) { return item.number === episodeData.number + 1 })

      return h('div', { className: 'rp-page' }, header, nav,
        h('section', { className: 'rp-episode-hero' },
          h('div', { className: 'rp-episode-no' }, h('b', null, pad2(episodeData.number)), h('small', null, '集')),
          h('div', null,
            h('div', { className: 'rp-kicker' }, '第 ' + pad2(episodeData.number) + ' 集 · 单集精讲'),
            h('h1', { className: 'rp-hero-theme' }, episodeData.theme || episodeData.title),
            episodeData.oneLine ? h('div', { className: 'rp-hero-one' }, episodeData.oneLine) : null,
            h('div', { className: 'rp-hero-meta' },
              episodeData.status ? h('span', null, episodeData.status) : null,
              episodeData.sourceNote ? h('span', null, '解说：' + episodeData.sourceNote) : null,
              episodeData.updated ? h('span', null, '笔记更新于 ' + episodeData.updated) : null,
              episodeData.chars ? h('span', null, episodeData.chars.toLocaleString('zh-CN') + ' 字') : null,
              h('span', null, (questions.length || 0) + ' 个读前问题 · ' + (episodeData.calculus?.length || 0) + ' 个人物算盘')))),
        h('div', { className: 'rp-episode-grid' },
          h('div', { className: 'rp-reading-stack' },
            h('div', { className: 'rp-layer-head' },
              h('span', { className: 'rp-layer-no' }, '01'),
              h('h2', { className: 'rp-layer-title' }, '先搭骨架'),
              h('span', { className: 'rp-layer-hint' }, '读完能说出“这一集在争什么”就够了')),
            skeletonNodes,
            h('div', { className: 'rp-layer-head', style: { marginTop: 8 } },
              h('span', { className: 'rp-layer-no' }, '02'),
              h('h2', { className: 'rp-layer-title' }, '人物算盘'),
              h('span', { className: 'rp-layer-hint' }, '先看每个人此刻要什么，不急着分好坏')),
            h('section', { className: 'rp-section' },
              h(CalculusTable, { rows: episodeData.calculus || [], onOpenCharacter })),
            sceneNodes.length ? h('div', { className: 'rp-layer-head', style: { marginTop: 8 } },
              h('span', { className: 'rp-layer-no' }, '03'),
              h('h2', { className: 'rp-layer-title' }, '再进一个场景'),
              h('span', { className: 'rp-layer-hint' }, '一次只看一个，读完可以自己讲一遍')) : null,
            sceneNodes,
            deepNodes.length ? h('div', { className: 'rp-layer-head', style: { marginTop: 8 } },
              h('span', { className: 'rp-layer-no' }, '04'),
              h('h2', { className: 'rp-layer-title' }, '辨析与补充'),
              h('span', { className: 'rp-layer-hint' }, '术语、论证链、改编差异、讨论补记')) : null,
            deepNodes,
            nextEpisode ? h('div', { className: 'rp-actions', style: { marginTop: 4 } },
              h('button', {
                type: 'button', className: 'rp-btn',
                onClick: function () { onEpisodeChange(nextEpisode.number) },
              }, '下一集：' + nextEpisode.label + (nextEpisode.hasNote ? ' · ' + nextEpisode.theme : '（还没有笔记）'), h(Icon, { name: 'arrow', size: 15 }))) : null),
          h(EpisodeAside, {
            key: episodeData.number,
            episodeData,
            concepts: snap.guide.concepts,
            questions,
            states: questionStates,
            episodeState,
            onSaveEpisode,
            notify,
            onOpenConcept,
          })))
    }
