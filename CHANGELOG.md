# 变更记录

本项目采用 [语义化版本](https://semver.org/lang/zh-CN/)，变更按「新增 / 变更 / 修复 / 安全」记录。

## [0.1.0] - 2026-12-31

首个公开版本。

### 新增

- DSH 会话视图「读脉」：本集、原著、脉络、人物、词卡、回顾六页。
- 只读解析 Markdown 解说笔记：按关键词与结构整理分层导读、读前问题、人物算盘、术语卡、读前地图。
- 原著导入：原生支持 EPUB、TXT、Markdown、HTML、DOCX；本机存在 `pdftotext` 或 Calibre `ebook-convert` 时支持 PDF、AZW3、MOBI、FB2、LIT、RTF、ODT。
- 读者自己的理解状态：逐题标记懂了 / 半懂 / 还卡着，写自己的回答与整集复述。
- 跨集线索：未解 / 部分明白 / 已回收 / 先搁置，可在原著中选中一句作为依据。
- 六个共用同一数据层的模型工具：`reading_state`、`reading_guide`、`reading_source`、`reading_thread`、`reading_mark`、`reading_note`。
- `/read status [集数]` 命令。
- 通用初始化脚本 `scripts/setup-project.mjs` 与可运行的虚构示例项目。
- README 增加六页工作台的真实截图（来自示例项目《雾港来信》）。

### 已知边界

- 界面文案目前以中文为主。
- 笔记自动分层以 `docs/GUIDE-FORMAT.md` 的通用约定为基础；非约定格式仍可阅读，但结构识别可能不完整。
- 界面需要打开 DSH 的已加载会话；没有自动轮询，Obsidian 笔记更新后需点刷新。
- 作者未在本版本中附带真实截图；状态以安装后的实际页面为准。
