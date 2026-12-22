# Operit LittlePress 插件

在 Operit 聊天消息里用 **原生 Compose DSL** 渲染 [LittlePress](https://github.com/BinaryTape/LittlePress) 的 LP-MDX 回答。
LP-MDX → A2UI `SurfaceArtifact` 的编译在插件内本地完成（Rust 编译器编成 WebAssembly，经 `ToolPkg.wasm` 标量 ABI 调用），**不需要 LittlePress 服务，也不使用 WebView**。

## 用法

启用插件后，在消息里写：

```text
<littlepress>
# 三种还款方式怎么选

正文段落……
</littlepress>
```

未闭合的 `<littlepress>` 块按流式处理（每帧重编译出新 revision），闭合后才是最终界面。

## 结构

```text
manifest.json               ToolPkg 清单（api_version 2.0.1，声明 wasm_modules）
src/main.ts                 注册 <littlepress> XML 渲染钩子
src/protocol.ts             解析 <littlepress> 信封，判定是否仍在流式
src/compiler/bridge.ts      ToolPkg.wasm 标量 ABI 桥（utf8 编解码 + 内存读写）
src/compiler/index.ts       构造 AnswerCompileRequest 并编译
src/ui/index.ui.ts          Compose DSL 屏幕：开 wasm → 编译 → 原生渲染
src/ui/render.ts            SurfaceArtifact → ComposeNode 映射
src/ui/binding.ts           A2UI 数据绑定（path / literal）与富文本 span
crates/lp-answer-wasm/      cdylib：lp_alloc / lp_free / lp_compile / lp_guide / lp_extract_scripts
scripts/build.mjs           esbuild 打包 + fflate 生成 .toolpkg
.github/workflows/build.yml CI：拉 LittlePress 1.2.0 → 编 wasm → 打包 → 上传成品
```

## 构建

wasm 需要 Rust 1.97.1 + `wasm32-unknown-unknown`，由 GitHub Actions 完成：

1. 检出 `BinaryTape/LittlePress@1.2.0` 的 `generation/answer-core`；
2. 把 `crates/lp-answer-wasm` 加进该 workspace 并编译（复用其 `wasm` profile）；
3. 产物放到 `modules/lp_answer.wasm`；
4. Node 24 下 `npm install` → `npm run typecheck` → `npm run build`，得到 `dist/littlepress.toolpkg`。

在 Actions 的 `operit-littlepress-toolpkg` artifact 里下载成品，再 `package import` 安装。

## 当前覆盖（0.1.0）

原生渲染：`LPStack`、`LPRichText`（含 heading/role）、`LPText`、`LPKicker`、`LPMetaRow`、`LPDivider`、
`LPBlockquote`、`LPCard`、`LPActionRow`、`LPList`/`LPListItem`（含勾选）、`LPTable`、`LPCodeBlock`、
`LPMath`（TeX 源码）、`LPButton`、`LPChip`、`LPStat`、`LPProgress`、`LPAsyncState`、
`LPInputField`、`LPCheckbox`、`LPSlider`。

降级：`InsightChart_*` 只显示标题/摘要；`LPAegisBlock` 显示 `fallback.text`；`LPImage`/`LPIcon`/`LPAvatar`/`LPSelect` 暂不渲染。

## 尚未完成

- 按钮动作尚未接回对话/工具（现在只 toast）；
- 流式每帧全量重编译，未做节流；
- 未注入 LP-MDX 写作指南（`lp_guide` 已导出但未接到 prompt 钩子）；
- 未在 Operit 里安装实测（本仓库只在 CI 里编译）。
