# 知栈 · 本地知识问答

在浏览器内完成文档解析、切片、向量化、混合检索与引用问答的本地知识库工作台。文档、索引与会话全部保存在浏览器的 IndexedDB 中，不经过任何自有服务器；只有当你在设置中配置了大模型 API 后，命中的资料片段才会发送给该模型接口用于生成回答。

## 功能特性

- **本地文档入库**：支持 PDF、DOCX、Markdown、TXT，拖拽上传，自动解析页码与标题层级
- **结构化切片**：约 420 字/片、63 字重叠，表格与代码块单独成片并保留上下文来源
- **双向量引擎**：
  - 语义向量：内置 `bge-small-zh-v1.5`（量化 ONNX，约 23 MB），优先 WebGPU 推理，自动回退 WASM
  - 轻量兜底：模型不可用时自动降级为本地哈希向量（Lite 引擎），保证功能可用
- **混合检索**：BM25 关键词检索 + 向量余弦相似度，经 RRF 融合排序，中文采用 bigram 分词
- **引用问答（RAG 模式）**：围绕检索结果流式生成回答，句末标注 `[1] [2]` 引用，侧栏可查看来源原文并高亮命中位置
- **Agent 模式**：模型自主调用工具进行多步分析，内置 7 个工具——知识库检索、读取相邻切片、计算器（含单位换算）、时间查询、图表渲染、网页访问、本地文件读取
- **无 Key 也能用**：未配置 API Key 时退化为本地检索摘录，直接展示相关资料原文
- **增量索引**：基于内容哈希（SHA-256）复用未变化切片的向量，文档更新只重算差异部分
- **数据本地化**：文档、切片、向量、会话、设置均存于 IndexedDB；API Key 默认仅驻留内存，勾选「记住」后才写入 localStorage
- **安全加固**：生产构建注入 CSP，部署配置附带 `X-Frame-Options`、`Permissions-Policy` 等安全响应头；Agent 访问外部网页与本地文件前必须经用户确认
- **体验细节**：深浅色主题、流式输出、停止/重试、会话管理、空答案兜底、死循环与步数上限保护

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | React 19 + TypeScript 5.9 |
| 构建 | Vite 8 + Tailwind CSS 4 |
| 状态 | Zustand |
| UI | HeroUI 3 + lucide-react |
| 本地存储 | IndexedDB（idb） |
| 向量推理 | @huggingface/transformers（ONNX Runtime Web） |
| 文档解析 | pdfjs-dist（PDF）、mammoth（DOCX） |
| 渲染 | markdown-it + DOMPurify |
| 测试 | Vitest |

## 工作原理

```text
                   ┌──────────────────────────── 浏览器（本地） ────────────────────────────┐
上传文件 → 解析结构 → 结构化切片 → Web Worker 向量化 → IndexedDB（文档/切片/向量）
                                                              │
用户提问 → 混合检索（BM25 + 向量，RRF 融合） ──────────────────┘
                │
                ├─ RAG 模式：检索片段 + 问题 → 组装提示词 → 流式生成 → 带引用回答
                └─ Agent 模式：模型循环调用工具（检索 / 计算 / 图表 / 网页…）→ 多步分析 → 回答
```

- 检索与向量化都在 Web Worker（`src/workers/rag.worker.ts`）中执行，不阻塞界面
- 向量模型优先从 `public/models/` 本地加载，可完全离线；也支持指向远程 Hugging Face 仓库
- Agent 单步超时 30 秒，最多 8 步工具调用，自动检测重复调用并中断

## 快速开始

环境要求：Node.js `^20.19` 或 `>=22.12`，npm。

```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 类型检查 + 生产构建（输出 dist/）
npm run build

# 预览生产构建
npm run preview

# 运行单元测试
npm test
```

打开页面后：

1. 进入「知识库」上传 PDF / DOCX / Markdown / TXT，等待解析与向量化完成
2. 进入「问答」，选择 RAG 或 Agent 模式提问；未配置模型时会直接返回检索到的资料摘录
3. 在「设置」中选择服务商、填写 API Key 与模型名，即可获得综合生成的回答

## 模型配置

设置面板内置常见服务商预设，也可手动填写任意 OpenAI 兼容接口：

- 阿里云百炼、智谱（国内/国际）、Kimi、MiniMax（国内/国际）、DeepSeek、小米 MIMO、OpenAI、Google
- 接口按 `{baseUrl}/chat/completions`（OpenAI 兼容格式）调用，支持 SSE 流式输出与工具调用
- 可调参数：Temperature、检索片段数 `topK`（默认 5）、嵌入模型、主题
- 嵌入模型默认 `Xenova/bge-small-zh-v1.5`，对应的量化模型已内置于 `public/models/`，首次使用无需联网下载

> 注意：所配置的大模型网关需允许浏览器跨域访问（CORS），否则连接测试会提示无法连接。

## 目录结构

```text
├─ public/
│  ├─ models/Xenova/bge-small-zh-v1.5/   # 内置量化嵌入模型（MIT）
│  ├─ _headers                           # 静态部署安全头（Cloudflare Pages）
│  └─ favicon.svg
├─ src/
│  ├─ pages/            # 问答 / 知识库 / 切片三个页面
│  ├─ components/       # chat、layout、settings、ui 组件
│  ├─ lib/
│  │  ├─ parser.ts          # PDF / DOCX / Markdown / TXT 解析
│  │  ├─ chunker.ts         # 结构化切片与重叠合并
│  │  ├─ rag.worker / rag-client / rag-protocol   # 向量化与检索 Worker
│  │  ├─ retrieval.ts       # 检索、引用与 RAG 提示词
│  │  ├─ index-sync.ts      # IndexedDB → Worker 索引同步
│  │  ├─ agent.ts           # Agent 多步循环
│  │  ├─ tools.ts           # Agent 工具定义与执行
│  │  ├─ llm.ts             # OpenAI 兼容流式客户端
│  │  ├─ db.ts              # IndexedDB 数据层
│  │  └─ calculator.ts / tokenize.ts / utils.ts / settings.ts / providers.ts
│  ├─ stores/           # Zustand 状态（chat / library / settings / ui）
│  ├─ styles/           # 设计令牌与各页面样式
│  └─ types/            # 全局类型定义
├─ vercel.json          # Vercel 部署安全头与缓存策略
└─ vite.config.ts       # 别名、Worker、CSP 注入等构建配置
```

## 测试

```bash
npm test          # 单次运行
npm run test:watch
```

现有测试覆盖切片（`chunker`）、中文分词（`tokenize`）与计算器（`calculator`）。

## 部署

项目是纯静态 SPA，`npm run build` 后将 `dist/` 部署到任意静态托管即可：

- **Vercel**：仓库自带 `vercel.json`，自动应用 CSP、安全头与缓存策略
- **Cloudflare Pages 等**：`public/_headers` 会在构建时复制到 `dist/` 并生效
- 生产构建会把 CSP 以 `<meta>` 形式注入 `index.html`（见 `vite.config.ts`）

## 隐私与安全

- 文档、切片、向量与会话只存储在本地浏览器，不向任何服务器上传
- 检索与向量推理完全在本地 Web Worker 中完成
- 仅在配置 API Key 后，问题与命中的片段才会发送到你所指定的模型接口；首次使用云端模型时会弹出确认
- Agent 访问外部网页、读取本地文件前必须由你逐次确认；读取本地文件大小限制为 2 MB
- API Key 默认仅存于内存，选择「记住」后才持久化到 localStorage，可随时清除

## 已知限制

- 扫描版 PDF（无文本层）无法提取文字，会提示未提取到可用文本
- 语义模型加载失败时会自动降级为轻量哈希向量，检索更依赖关键词匹配，语义召回质量下降
- 网页访问工具受目标站点 CORS 策略与 30 秒超时限制
- 单份文档过大时，首次向量化耗时较长（进度条可见），这是浏览器端本地推理的固有开销

## 第三方许可

内置嵌入模型 `bge-small-zh-v1.5`（量化 ONNX 转换）遵循 MIT 协议，来源与归属信息见 `public/models/Xenova/bge-small-zh-v1.5/ATTRIBUTION.txt`。
