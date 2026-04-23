这是一份可以直接喂给研发团队（或 Cursor / Claude 3.5 Sonnet 等 AI 编程辅助工具）的**技术开发说明书（Technical Specification Document, TSD）**。

它将 PRD 的业务需求转化为了具体的系统架构、技术栈选型、数据结构和接口设计，逻辑严密，适合你这种对系统架构有极高要求的专业视角。

---

# 个人 AI 知识库助手 (BYOK Clipper) - 技术开发说明书 V1.0

## 1. 项目概述与架构全景
本项目是一个基于 **Chrome Extension (Manifest V3)** 架构的浏览器插件。采用纯前端无后端的端到端架构，直接由浏览器客户端负责网页解析、调用大模型 API 以及飞书 OpenAPI。主打“数据零中转、密钥全本地”的极客安全模式。

### 1.1 核心层级架构
系统分为三大运行环境，严格遵循 Manifest V3 的安全隔离机制：
* **Popup / Options (UI 层)**：基于 React 渲染，负责用户交互、快捷配置存储、状态展示（如 Loading、进度）。
* **Content Scripts (DOM 提取层)**：注入目标网页，负责执行 `Readability.js` 提取正文，或加载特定 AI 平台的 DOM 解析适配器，最终将数据转化为 Markdown。
* **Background / Service Worker (调度与 API 层)**：全局常驻的无头脚本，负责跨域网络请求（大模型 API、飞书 API），承载核心的“意图路由”与“文档生成”业务流。

---

## 2. 技术栈选型
* **工程化脚手架**: `Plasmo` (强烈推荐，内置对 Manifest V3 的完美支持与 HMR 热更新)。
* **前端框架**: `React 18` + `TypeScript` + `Tailwind CSS` + `Shadcn UI`。
* **解析底座**: 
    * `@mozilla/readability` (剥离非核心 DOM)
    * `turndown` (HTML 转 Markdown，需配置 gfm 插件支持表格和代码块)
* **状态与存储**: `@plasmohq/storage` (封装 `chrome.storage.local`)。

---

## 3. 核心模块技术设计

### 3.1 DOM 解析适配器工厂 (Adapter Factory)
针对“通用网页”与“AI 对话流”，采用工厂模式进行解耦。在 Content Script 中，根据 `window.location.hostname` 动态挂载对应的解析器：

```typescript
// 解析器接口规范
interface IScraperAdapter {
  match(url: string): boolean;
  extract(): Promise<string>; // 返回 Markdown 字符串
}

// 示例：DeepSeek 解析器核心逻辑
class DeepSeekAdapter implements IScraperAdapter {
  match(url) { return url.includes('deepseek.com'); }
  async extract() {
    let md = '';
    const blocks = document.querySelectorAll('.ds-markdown--block');
    blocks.forEach(block => {
      // 区分思考过程与正式回答
      const reasoning = block.querySelector('.ds-reasoning');
      if (reasoning) md += `> **思考过程**\n> ${reasoning.innerText}\n\n`;
      // 提取正文内容 (略过具体的 DOM 细节)
      md += `${TurndownService.turndown(block.innerHTML)}\n\n`;
    });
    return md;
  }
}
```

### 3.2 大模型意图路由引擎 (LLM Routing Engine)
在 Service Worker 中执行，这部分是你之前提到的“意图识别架构”的落地。

* **入参构造**：截取提取好的 Markdown 的前 1000 个 Token，配合用户配置的 `Folder JSON`。
* **Prompt 设计规范 (System Prompt)**：
    ```text
    你是一个文档路由助手。请阅读以下网页摘要，并从给定的 [候选文件夹清单] 中，选出最符合逻辑的一个文件夹名称。
    除了文件夹名称外，绝对不要输出任何其他字符。如果无法确定，请严格输出 "Inbox"。
    ```
* **网络封装**：统一封装为适配 OpenAI Chat Completions API 的 HTTP 格式，以便兼容所有主流/开源大模型。

### 3.3 飞书 OpenAPI 交互协议 (重点难点)
这是整个工程的**最大深水区**。飞书的 `docx/v1` 接口不支持直接传递 Markdown 文本，必须转化为飞书特有的 Block Node Tree。

**鉴权与请求链路：**
1.  **Get Tenant Token**: `POST /open-apis/auth/v3/tenant_access_token/internal`
    * *缓存策略*：Token 有效期 2 小时，需在 `chrome.storage` 中缓存，避免重复请求限流。
2.  **Create Document**: `POST /open-apis/docx/v1/documents` (在目标 Folder Token 下新建文档，获取 `document_id`)
3.  **Insert Blocks**: `POST /open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/children`

**Markdown to Feishu Blocks 转换策略：**
由于在浏览器端完整实现一个 AST 解释器成本过高，一期建议采用**降级分块策略**：
* **方案 A（推荐一期使用）**：使用正则将 Markdown 按空行分割为数组。识别代码块（包裹为 Code Block）、图片标记（触发飞书图片上传接口换取 `file_token`，包裹为 Image Block），其余内容统一作为 Text Block 写入。
* **方案 B（极简兜底）**：将通篇 Markdown 放在一个完整的 Code Block 中，或直接以纯文本 Block 写入（牺牲一定的阅读体验，但确保 100% 成功率）。

---

## 4. 数据结构与本地存储 (Storage Schema)
数据仅保存在 `chrome.storage.local`，杜绝任何云端同步。

```typescript
type AppConfig = {
  // 模型配置 (BYOK)
  llm: {
    provider: 'openai' | 'custom';
    apiKey: string;
    baseUrl: string;
    model: string;
    temperature: number; // 建议固定在 0.1-0.3，保证分类稳定性
  };
  // 飞书配置
  feishu: {
    appId: string;
    appSecret: string;
    targetFolders: Array<{ name: string; folderToken: string }>;
    defaultInboxToken: string;
    tenantAccessToken?: string;
    tokenExpireAt?: number;
  };
  // 解析配置
  scraper: {
    saveChatReasoning: boolean; // 是否保存 DeepSeek 等模型的思考过程
    fallbackToImage: boolean;   // 解析失败时是否截长图
  }
}
```

---

## 5. 异常处理与容灾机制

系统架构中必须内置“优雅降级”机制，保证用户点击“保存”后，最终一定能在飞书中找到内容：

| 异常场景 | 错误捕获 | 降级容灾策略 |
| :--- | :--- | :--- |
| **反爬虫/复杂的动态 SPA 网页** | Readability 返回 null | 自动调用 Chrome API 截取当前视口长图，以图片形式上传至飞书。 |
| **大模型 API 超时或网络不可达** | Fetch 抛出 timeout 异常 | 跳过 AI 命名和意图路由环节。标题使用 `<title>`，路径强制使用 Default Inbox。 |
| **飞书 API 限频 (Rate Limit)** | HTTP Status `429` | 内存队列进行指数退避（Exponential Backoff）重试，最大重试 3 次，失败则前端弹窗阻断。 |

---

## 6. 开发环境启动指南 (给 AI 助手的 Prompt)

如果要直接让 AI 开始写代码，你可以直接附上这段指令：

> "请基于以上技术说明书，使用 Plasmo 框架初始化一个 Manifest V3 的浏览器扩展项目。
> 
> **第一阶段任务：**
> 1. 配置 `package.json` 并安装 `react`, `tailwindcss`, `@mozilla/readability`, `turndown`。
> 2. 建立 `popup.tsx` 和 `options.tsx` 的基础 UI（包含 API Key 和飞书 App ID/Secret 的输入框），并将数据双向绑定到 `@plasmohq/storage`。
> 3. 在 `background.ts` 中写一个测试函数，能够读取本地存储的飞书凭证，并尝试发起获取 `tenant_access_token` 的 HTTP 请求，将结果打印在控制台。"

这套架构规避了重度后端的运维成本，同时利用 Adapter 模式保证了对各种 AI 对话平台的强扩展性。对于飞书 Block 的转换逻辑，如果后期需要优化，可以再单独抽离成一个模块深入迭代。