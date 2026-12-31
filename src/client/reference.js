    function CharactersPage({ snap, focusName, onOpenEpisode }) {
      const characters = snap.guide.characters || []
      const [query, setQuery] = useState('')
      const findFocus = function (name) {
        if (!name) return null
        return characters.find(function (character) {
          return character.name === name || String(name).split(/[\/、]/).map(function (part) { return part.trim() }).includes(character.name)
        }) || null
      }
      const [selected, setSelected] = useState(function () {
        return findFocus(focusName)?.name || characters[0]?.name || ''
      })

      useEffect(function () {
        if (!focusName) return
        const exact = findFocus(focusName)
        if (exact) setSelected(exact.name)
      }, [focusName])

      useEffect(function () {
        if (characters.length && !characters.some(function (character) { return character.name === selected })) {
          setSelected(characters[0].name)
        }
      }, [characters.length, selected])

      const filtered = useMemo(function () {
        const needle = query.trim().toLowerCase()
        if (!needle) return characters
        return characters.filter(function (character) {
          return [character.name, character.role, character.line].join(' ').toLowerCase().includes(needle)
        })
      }, [characters, query])

      const current = filtered.find(function (character) { return character.name === selected }) || filtered[0] || characters.find(function (character) { return character.name === selected }) || null

      return h('div', { className: 'rp-page' },
        h('div', { className: 'rp-page-head' },
          h('div', { className: 'rp-page-head-main' },
            h('div', { className: 'rp-eyebrow' }, '人物位置'),
            h('h1', { className: 'rp-title' }, '先看他在算什么'),
            h('p', { className: 'rp-lede' }, '这里不讲“谁是好人坏人”。同一个人在每一集要的东西会变，把他每一集的算盘排在一起，动机就清楚了。')),
          h('div', { className: 'rp-actions' },
            h('span', { className: 'rp-pill' }, h(Icon, { name: 'characters', size: 14 }), characters.length + ' 位人物'))),
        !characters.length
          ? h('div', { className: 'rp-empty' },
            h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'characters', size: 32 })),
            h('strong', null, '还没有人物资料'),
            h('p', null, '读前总览的“主要人物”表和单集笔记里的“人物算盘”会自动汇到这里。先在 Obsidian 里补上总览或一集精讲，再刷新。'))
          : h('div', { className: 'rp-character-layout' },
            h('aside', { className: 'rp-card rp-char-list', 'aria-label': '人物列表' },
              h('div', { style: { padding: '4px 4px 9px' } },
                h('div', { className: 'rp-searchbox' },
                  h('input', {
                    className: 'rp-input', value: query, placeholder: '找人物…', 'aria-label': '搜索人物',
                    onChange: function (event) { setQuery(event.target.value) },
                  }),
                  h(Icon, { name: 'search', size: 15 }))),
              filtered.length ? filtered.map(function (character) {
                return h('button', {
                  key: character.name, type: 'button', className: 'rp-char-item', 'aria-current': current?.name === character.name ? 'true' : undefined,
                  onClick: function () { setSelected(character.name) },
                },
                  h('span', { className: 'rp-char-monogram' }, Array.from(character.name)[0]),
                  h('span', { style: { minWidth: 0 } },
                    h('span', { className: 'rp-char-name', style: { display: 'block' } }, character.name),
                    h('span', { className: 'rp-char-role', style: { display: 'block' } }, character.role || (character.episodes.length ? '单集笔记里出现' : '读前总览'))))
              }) : h('div', { className: 'rp-tiny', style: { padding: '10px 6px' } }, '没有找到这个名字。')),
            current ? h('section', { className: 'rp-card' },
              h('div', { className: 'rp-char-detail-head' },
                h('div', { className: 'rp-char-detail-name' }, current.name),
                current.role ? h('div', { className: 'rp-char-detail-role' }, current.role) : null,
                current.line ? h('p', { className: 'rp-char-detail-line' }, current.line) : null),
              h('div', { className: 'rp-kicker', style: { marginBottom: 9 } }, '每一集里的算盘'),
              current.episodes && current.episodes.length
                ? h('div', { className: 'rp-calculus-timeline' }, current.episodes.map(function (entry) {
                  return h('div', { key: entry.number + ':' + entry.rowLabel, className: 'rp-calc-card' },
                    h('div', { className: 'rp-calc-card-head' },
                      h('span', { className: 'rp-calc-episode' }, '第 ' + pad2(entry.number) + ' 集'),
                      h('span', { className: 'rp-tiny' }, entry.episodeTitle),
                      h('button', {
                        type: 'button', className: 'rp-linkbtn', style: { marginLeft: 'auto', fontSize: 12 },
                        onClick: function () { onOpenEpisode(entry.number) },
                      }, '读这一集 →')),
                    h('div', { className: 'rp-calc-grid' },
                      [['此刻要什么', entry.want], ['做了什么', entry.did], ['结果 / 代价', entry.cost]].map(function (pair) {
                        return h('div', { key: pair[0], className: 'rp-calc-block' },
                          h('div', { className: 'rp-calc-block-label' }, pair[0]),
                          h('div', { className: 'rp-calc-block-text' }, pair[1] || '—'))
                      })))
                }))
                : h('div', { className: 'rp-empty' },
                  h('p', null, '这位人物目前只在读前总览里出现，还没有单集“人物算盘”记录。')),
              h('div', { className: 'rp-tiny', style: { marginTop: 14 } }, '算盘来自各集 Obsidian 笔记的“人物算盘”表；只读展示，不会改写你的笔记。'))
            : h('div', { className: 'rp-empty' }, h('p', null, '换一个关键词试试。'))))
    }

    function ConceptsPage({ snap, episode, focusTerm }) {
      const concepts = snap.guide.concepts || []
      const [query, setQuery] = useState('')
      const [filter, setFilter] = useState('all')

      useEffect(function () {
        if (focusTerm) {
          setQuery(focusTerm)
          setFilter('all')
        }
      }, [focusTerm])

      const filtered = useMemo(function () {
        const needle = query.trim().toLowerCase()
        return concepts.filter(function (concept) {
          if (filter === 'current' && !(concept.episodes || []).includes(episode)) return false
          if (filter === 'overview' && (concept.episodes || []).length > 0) return false
          if (!needle) return true
          const haystack = concept.term + ' ' + concept.definition + ' ' + (concept.sources || []).join(' ')
          return haystack.toLowerCase().includes(needle)
        })
      }, [concepts, filter, query, episode])

      return h('div', { className: 'rp-page' },
        h('div', { className: 'rp-page-head' },
          h('div', { className: 'rp-page-head-main' },
            h('div', { className: 'rp-eyebrow' }, '词卡与制度'),
            h('h1', { className: 'rp-title' }, '先把词看懂'),
            h('p', { className: 'rp-lede' }, '官职、制度、专有名词和行业术语……这些词不懂，后面的论证就接不上。词卡从总览和每集笔记的“名词卡 / 术语 / 概念卡”自动汇总。')),
          h('div', { className: 'rp-actions' },
            h('span', { className: 'rp-pill' }, h(Icon, { name: 'concepts', size: 14 }), concepts.length + ' 张词卡'))),
        !concepts.length
          ? h('div', { className: 'rp-empty' },
            h('span', { className: 'rp-empty-icon' }, h(Icon, { name: 'concepts', size: 32 })),
            h('strong', null, '还没有抽到词卡'),
            h('p', null, '在总览里写“制度小卡”，或在单集笔记里写“名词卡 / 术语/背景”的列表项，格式为“- **词**：解释”，刷新后就会出现。'))
          : h('div', null,
            h('div', { className: 'rp-toolbar' },
              [['all', '全部'], ['current', '本集出现'], ['overview', '只在总览']].map(function (option) {
                return h('button', {
                  key: option[0], type: 'button', className: 'rp-chip', 'aria-pressed': filter === option[0],
                  onClick: function () { setFilter(option[0]) },
                }, option[1])
              }),
              h('input', {
                className: 'rp-input', value: query, placeholder: '搜术语、制度、解释…', 'aria-label': '搜索词卡',
                onChange: function (event) { setQuery(event.target.value) },
              })),
            filtered.length
              ? h('div', { className: 'rp-concept-grid' }, filtered.map(function (concept) {
                return h('article', {
                  key: concept.term, className: 'rp-card rp-concept' + (focusTerm && concept.term === focusTerm ? ' rp-concept-running' : ''),
                },
                  h('h3', { className: 'rp-concept-term' }, ...renderInline(concept.term)),
                  h('p', { className: 'rp-concept-def' }, concept.definition),
                  h('div', { className: 'rp-concept-foot' },
                    (concept.episodes || []).slice(0, 4).map(function (number) {
                      return h('span', { key: 'ep' + number, className: 'rp-chip muted' }, '第 ' + pad2(number) + ' 集')
                    }),
                    (concept.episodes || []).length === 0 ? h('span', { className: 'rp-chip muted' }, '总览') : null,
                    (concept.episodes || []).length > 4 ? h('span', { className: 'rp-chip muted' }, '+' + ((concept.episodes || []).length - 4)) : null))
              }))
              : h('div', { className: 'rp-empty' }, h('p', null, filter === 'current' && !concepts.some(function (concept) { return (concept.episodes || []).includes(episode) }) ? '这一集还没有单独的术语卡，可以先看全部。' : '没有符合筛选条件的词卡。'))))
    }
