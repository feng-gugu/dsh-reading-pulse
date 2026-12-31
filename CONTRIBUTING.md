# 参与贡献

感谢愿意改进读脉。这个项目希望保持**无第三方 npm 运行时依赖**、**本地优先**和**不替读者下结论**。

## 开始开发

```bash
git clone https://github.com/feng-gugu/dsh-reading-pulse.git
cd dsh-reading-pulse
npm run check
npm test
```

不需要安装依赖；构建脚本只使用 Node 内置模块。

## 最有帮助的改动

- **阅读格式**：给 `lib/importer.js` 增加可自包含的解析，或改进可选转换器的错误提示。
- **笔记结构**：在 `lib/guide.js` 里扩展问题、人物算盘、术语卡的识别规则，并补测试。
- **阅读场景**：新语言、新阅读单位命名、无障碍或键盘操作改进。
- **界面细节**：保持 `--dsw-alias-*` 主题 token，不引入第三方 UI 框架，不在插件里读取其他插件 DOM。

## 提交前检查

```bash
npm run build:client
npm run check
npm test
npm pack --dry-run   # 确认发布包只带预期文件
```

如果改动了 `src/client/*.js` 或 `src/client/styles.css`，请把重新生成的 `client.js` 一起提交。

## 提交约定

- 一个提交只做一件事；标题用中文或英文均可，但请说明“为什么”。
- 行为变化请加测试；格式支持请说明是否需要外部工具。
- 不要提交个人笔记、受版权保护的原著、个人会话 ID、API Key 或用户路径。
- 新增示例必须是你自己有权发布的原创内容。

## 许可证

提交贡献即表示你同意以 [MIT License](LICENSE) 发布你的改动。
