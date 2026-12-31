# 读脉 · Reading Pulse

把密集的解说笔记和原著，排成一条能跟上的阅读脉络。

读脉是一个 **DeepSeek Harness（DSH）会话视图插件**。它不是写作工具，也不替读者下结论：先给骨架，再看人物算盘、术语与场景，把还卡着的问题和跨集线索留在手边，需要时再把复述交回会话里的 AI 检查。

- 只读你的 Markdown 解说笔记（Obsidian 文件夹可直接用），不改写、不迁移
- 原生解析 EPUB / TXT / Markdown / HTML / DOCX 原著；本机有可选转换器时也支持 PDF / AZW3 / MOBI 等
- 读者自己的理解状态、线索、摘记只存在工作区的 `.dsh-reading-pulse/` 里
- 六个 `reading_*` 工具与会话视图共用同一份数据，AI 可以陪你查笔记、查原著，但不冒充当读者
- 无第三方 npm 运行时依赖；Node 内置模块完成构建、解析与测试

当前版本：`0.1.0`。要求 DSH `^0.4.0-rc.1`、Node.js 20 或更新。

## 界面预览

以下截图来自真实运行的 DSH 桌面窗口，使用仓库自带的虚构示例项目《雾港来信》，并填写了少量演示问题、线索与摘记；界面配色跟随 DSH 当前主题（截图时为深色）。

| 本集：先搭骨架，再进场景 | 原著：对照原文、查词卡 |
| --- | --- |
| ![读脉本集页：示例第02集、读前问题与理解状态](docs/screenshots/01-episode.png) | ![读脉原著页：雾港来信第一章与右侧词卡](docs/screenshots/02-source.png) |
| **脉络**：读前地图与跨集线索 | **人物**：每一集的算盘纵向排开 |
| ![读脉脉络页：信、雾、灯三条线与演示线索](docs/screenshots/03-threads.png) | ![读脉人物页：沈岚在第01、02集的算盘](docs/screenshots/04-characters.png) |
| **回顾**：问题回答、复述与卡点 | **词卡**：总览和单集术语自动汇总 |
| ![读脉回顾页：半懂、懂了的问题与未解线索](docs/screenshots/05-recap.png) | ![读脉词卡页：雾钟、守灯人、潮位表等术语](docs/screenshots/06-concepts.png) |

## 它适合谁

- 在读**一集一集、一章一章的密集解说**，想边读边分清“剧情事实 / 解读者判断 / 核查补充”；
- 同时有**原著**，需要回头核对原句，却不想在几个 App 之间来回切换；
- 读长书时容易忘记**前面埋下的问题和人物动机**；
- 有自己的 Obsidian / Markdown 笔记习惯，希望工具适配笔记，而不是把笔记搬进另一个系统。

## 六页工作台

| 页面 | 你可以做什么 |
| --- | --- |
| **本集** | 把一篇单集解说的精讲拆成“先搭骨架 / 人物算盘 / 再进一个场景 / 辨析与补充”；在问题下标记懂了、半懂、还卡着，写下自己的回答与复述 |
| **原著** | 按导入时拆出的自然节阅读原著，全文检索、切换字号、选中一句记为线索依据或摘记；可切换多本已导入的书 |
| **脉络** | 从总览里自动提取读前地图，追踪跨集线索：未解 / 部分明白 / 已回收 / 先搁置 |
| **人物** | 把不同单集里的“人物算盘”按人物排在一起，看同一个人每一集要什么、做了什么、付出什么代价 |
| **词卡** | 自动汇总“名词卡 / 术语 / 制度小卡 / 概念卡”，可搜索、按本集筛选 |
| **回顾** | 汇总本集问题与回答、所有卡点、未解线索、自己的摘记；复制一段“复述检查提示”回会话，让 AI 只查混淆处 |

## 快速开始

### 1. 安装插件

从 GitHub 获取仓库（或下载 ZIP 后解压）：

```bash
git clone https://github.com/feng-gugu/dsh-reading-pulse.git
```

在 DSH 里打开 **Plugins → Add plugin**，选择解压/克隆出来的 `dsh-reading-pulse` 文件夹（包含 `package.json` 的目录）。或者在终端按你的 profile 执行 `dsh plugin --profile desktop add /绝对路径/dsh-reading-pulse`（如果你的 DSH 版本提供该命令）。

安装后打开任意已加载的会话，在顶部视图标签里点 **读脉**；分屏时可在“更多会话视图”里找到。空白会话的标签栏可能暂时不显示。

读脉只作用于插件自身的数据；不会修改 Obsidian、同人工作室、小说工作台或其他插件的文件。

### 2. 先用示例试一次

```bash
cd dsh-reading-pulse
node scripts/setup-sample.mjs --root /path/to/your/dsh-workspace
# 或：npm run setup:sample -- --root /path/to/your/dsh-workspace
```

`--root` 必须是**你的 DSH 会话实际使用的工作区**，不是插件仓库目录。脚本会用自带的虚构示例 `examples/sample-guide/` 和 `examples/雾港来信.txt`，在那个工作区的 `.dsh-reading-pulse/` 里建一个项目。再次打开会话里的「读脉」就能看到两集示例。没有写 `--root` 时脚本会提示用法，不会悄悄写进插件目录。

### 3. 换成你自己的材料

```bash
node scripts/setup-project.mjs \
  --root /path/to/your/dsh-workspace \
  --title "我在读的书" \
  --guide "path/to/your-markdown-notes" \
  --book "path/to/your-book.epub"
```

- `--root` 是 DSH 会话使用的工作区（项目数据写到 `<root>/.dsh-reading-pulse/`）。
- `--guide` 是你的 Markdown 解说笔记文件夹（相对工作区或绝对路径）；**只读**。笔记格式见 [docs/GUIDE-FORMAT.md](docs/GUIDE-FORMAT.md)。
- `--book` 可选；不导入原著也能用本集、人物、词卡、脉络和回顾。
- 如果没写 `--title`，默认取笔记目录名。

示例项目同样可以直接用这套参数。也可以用 `npm run setup -- --root ... --guide ...` 传入同样选项；不带参数时会显示用法帮助。

## 支持哪些阅读材料

### 原著

| 格式 | 支持方式 |
| --- | --- |
| EPUB | **原生**：零依赖解析 ZIP/OPF/spine，按自然节拆分，过长的节按自然段再分成小节；不支持 ZIP64 / DRM |
| TXT | **原生**：UTF-8、UTF-16（带 BOM）、GB18030；识别“第 N 章/回/卷/节”等标题，否则按约 1.2 万字分节 |
| Markdown | **原生**：按 `#` 标题或中文章节标题拆分 |
| HTML / XHTML | **原生**：提取 `<body>` 的块级文本，按章节标题拆分 |
| DOCX | **原生**：读取 `word/document.xml` 的段落，按章节标题拆分；支持常规未加密文档 |
| EPUB 之外的电子书容器（AZW3 / AZW / MOBI / FB2 / LIT / RTF / ODT） | **可选转换**：本机安装 Calibre 的 `ebook-convert` 时先转换为 EPUB；否则会提示先转换 |
| PDF | **可选转换**：优先用本机 `pdftotext`（Poppler）直接抽文本，找不到再尝试 Calibre `ebook-convert`；都没有时会提示先转为 EPUB / TXT |

限制：单文件最大 60 MB、正文最多 600 万字；自动转换效果取决于原文件排版和本机工具，扫描版 PDF 没有 OCR。读脉不会自动安装转换器，也不会把原始文件上传。

### 解说笔记

- 一个只读的 Markdown 文件夹，最好有 `第NN集_标题.md` 之类的单集文件；支持 `第N集/章/回/节/讲/篇`、`Chapter N`、`chNN`、`epNN`、`01.md` 等命名。
- 可选 `00_总览.md`、`README.md` 进度清单。读脉按约定识别问题列表、四列人物算盘表、场景折叠、术语卡与读前地图。
- 不按模板写的 Markdown 仍然会显示为“本集笔记”或“辨析与补充”，只是自动分层可能不完整。
- 完整格式与示例见 [docs/GUIDE-FORMAT.md](docs/GUIDE-FORMAT.md) 和 [examples/sample-guide](examples/sample-guide)。

## 三种典型使用方式

1. **解说 + 原著对照**：适合历史、文学、影视解说或课程导读。读一集笔记，在问题下答题；遇到“小说里写了……”便切到原著找原句。
2. **只有原著**：不配置笔记目录也可以导入书。首次打开会落到原著页；选句记线索或摘记，在脉络页追踪问题，在回顾页看摘记与未解线索。
3. **只有解说笔记**：只配置 `--guide`。本集、人物、词卡、脉络和回顾照常工作；原著页会留一个可选的导入入口。

一个项目对应一个指南目录和当前原著；原著可以有多本并在原著页切换，指南目录是项目级的。

## 在会话里让 AI 帮你读

插件注册了六个模型工具，和界面共用一份数据：

| 工具 | 作用 |
| --- | --- |
| `reading_state` | 读当前项目状态、你标记的理解卡点、未解线索与摘记 |
| `reading_guide` | 只读查询解说笔记：列集、读某集全文、搜索、读总览 |
| `reading_source` | 列目录 / 读取某一节 / 搜索已导入的原著 |
| `reading_thread` | 列出、新建、更新、删除跨集线索 |
| `reading_mark` | 记录你对某题或整集的理解状态与复述 |
| `reading_note` | 列出、新建、删除摘记 |

推荐提示：

```text
先调用 reading_state 看看我这一集哪里还卡着，再只讲卡住的那一处，不要重述全集。
把“……”记成一条线索，附上这一集笔记里的依据。
我在回顾页复制了“复述检查提示”，你按那段提示检查我的理解。
```

也可以输入命令查看状态：

```text
/read status
/read status 2
```

工具的写入只应发生在你明确要求记录时；AI 记录的内容会带“AI 记”标识，可编辑或删除。调用模型时内容按当前 DSH 会话的模型配置发送，读脉不做额外联网或遥测。

## 数据与隐私

```text
<工作区>/.dsh-reading-pulse/
  project.json            # 项目标题、只读指南目录、当前原著
  reading.json            # 理解状态、问题回答、跨集线索、摘记
  books/<书 id>/book.json
  books/<书 id>/chapters/ch0001.txt ...
```

- 解说笔记目录只读；读脉不会写回 Obsidian。
- 导入后的原著副本保存在工作区，原件不动；可以自行备份、删除 `.dsh-reading-pulse/`。
- 没有后台轮询；笔记或原著更新后点右上角刷新。
- 不要把 API Key、个人笔记或受版权保护的书稿提交进这个仓库。详见 [SECURITY.md](SECURITY.md)。

## 开发

```bash
npm run build:client     # src/client/*.js + styles.css -> client.js
npm run check            # 构建校验 + JS/JSON 语法检查
npm test                 # 自包含测试
npm pack --dry-run       # 检查发布包内容
```

目录结构：

```text
index.js                 Host 入口：注册六个 reading_* 工具与 /read 命令
lib/importer.js          文本/EPUB/HTML/DOCX 解析与可选本机转换
lib/guide.js             只读 Markdown 指南解析
lib/markdown.js          轻量 Markdown → JSON blocks
lib/store.js             工作区存储与状态摘要
lib/tools.js             六个模型工具（与界面共用 store）
lib/remote.js            Typert Remote 服务
lib/remote-contract.js   Remote 方法契约
src/client/*.js          六个页面的 React 源码（仅使用宿主模块表里的 React）
src/client/styles.css    仅使用 --dsw-alias-* 等 DSH 主题 token
scripts/build-client.mjs 把源码拼成 client.js
scripts/setup-project.mjs 通用项目初始化
examples/sample-guide/   虚构示例指南
docs/                    使用手册与指南格式说明
```

测试与贡献方式见 [CONTRIBUTING.md](CONTRIBUTING.md)；版本变化见 [CHANGELOG.md](CHANGELOG.md)。界面文案目前以中文为主，欢迎改进多语言与无障碍支持。

## 已知边界

- 需要打开一个已加载的 DSH 会话；会话恢复瞬间可能显示“会话尚未加载”，稍后重试即可。
- 自动分层依赖 `docs/GUIDE-FORMAT.md` 的约定；非约定格式的原文仍可读，但读前问题/人物表/词卡不会自动抽出。
- 原著节数与指南集数不一定一一对应；提示词与界面都要求区分，不把推断当原文事实。
- 使用可选转换器（`pdftotext` / Calibre）读取 PDF / AZW3 / MOBI 时，转换质量由本机工具和原文件决定。
- 界面以中文为主；暂无导出 Markdown 成册功能。
- 截图使用深色主题；读脉的配色与字体回退会跟随 DSH 主题设置。

## License

[MIT](LICENSE) © 2026 feng-gugu. 你可以自由使用、修改、分发，包括商业用途，只需保留版权与许可声明。
