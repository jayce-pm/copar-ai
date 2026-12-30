<div align="center">
  <img src="./docs/copar-icon.svg" alt="CoPar AI Logo" width="72" height="72" />
  <h1>CoPar AI</h1>
  <p><strong>给全团队的 AI，装上同一个共享大脑</strong></p>
  <p>
    自动把团队成员各自在电脑里和 AI 聊过的过程、踩过的坑与产出文档沉淀为共享记忆。<br />
    换人、换电脑、换 AI 工具，不用重新解释背景，让你的 AI 直接接着做。
  </p>

  <p>
    <a href="https://jayce-pm.github.io/copar-ai/"><img src="https://img.shields.io/badge/Website-CoPar%20AI-06aef0?style=flat-square" alt="Website" /></a>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/Protocol-MCP-2563eb?style=flat-square" alt="MCP" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="https://jayce-pm.github.io/copar-ai/">产品官网</a> ·
    <a href="#一句话看懂它是干啥的">它是干啥的</a> ·
    <a href="#为什么必须用它">真实痛点</a> ·
    <a href="#产品架构与协作流程">架构与时序</a> ·
    <a href="#2-步极简安装">极简安装</a>
  </p>
</div>

---

## 一句话看懂它是干啥的

现在团队里每个人都在用自己的 AI 工具干活（**Codex、Claude Code、Antigravity、WorkBuddy、豆包工作、DSH、Cursor**），但每个人的 AI 都是**失忆且孤立的**——同事昨天花 2 小时和 AI 讨论出来的方案、踩过的坑、跑通的方法，全锁在他自己电脑的聊天记录里，你的 AI 一点都不知道。

**CoPar AI 就是把全团队的 AI 记忆打通的工具：**
1. **自动收集**：后台实时监听，每新增一轮完整问答对就自动把对话与相关项目文件同步到团队私有库（自动脱敏密钥、按部门分组隔离）。
2. **直接调用**：当你需要接手或查询时，不用翻聊天记录、不用打断同事，直接问你自己的 AI，它会自动去翻同组同事的原始记录和最新文件，**直接接着干活**。

---

## 为什么必须用它？

代码可以放 Git，正式文档可以放飞书/Notion，设计稿可以放 Figma——**但下面 3 件事，传统工具根本解决不了：**

### 1. AI 对话里的「试错过程和隐性经验」，没人会写成文档
同事为了解决一个线上怪问题或跑通一套投放打法，和 AI 来回聊了 50 轮、踩了 8 个坑才找到唯一正解。代码里只有最终那 5 行结果，文档里更不会记录那 8 个坑。下次你遇到类似问题，你的 AI 只能从零开始把 8 个坑再踩一遍。
> **用 CoPar AI**：后台无感记住全过程，你的 AI 自动读到同事的踩坑记录，直接绕坑走。

### 2. 同一件事换人 / 换电脑 / 换 AI 工具接手，上下文瞬间清零
产品或同事刚在 A 电脑用 Antigravity / 豆包工作和 AI 逐条敲定了 20 多条改版细节，轮到你在 B 电脑打开 Codex / Claude Code 接着做（或者你自己从公司 Mac 换回家里 Windows）。手动复制几十页对话既麻烦又容易漏细节，直接全塞给 AI 还会爆上下文窗口。
> **用 CoPar AI**：直接对你的 AI 说「按同事刚聊定的最新方案接着改」，AI 按需拉取原话与最新附件，无缝接力。

### 3. 新人上手 / 跨人查进展，不用到处打断同事对齐
「这个账号上次限流是怎么救回来的？」「XX 项目目前聊到哪一步了？」过去只能满群翻记录、或者发消息打断当事人等回复。
> **用 CoPar AI**：直接问自己的 AI，按同组权限实时查到原始记录并标注出处（谁、哪天、在哪聊的），零打扰复用全队经验。

---

## 产品架构与协作流程

### 产品架构图

```mermaid
flowchart LR
    subgraph Team["团队成员的电脑（各自用顺手的 AI）"]
        M1["同事 A · Codex / Claude Code"]
        M2["同事 B · Antigravity / WorkBuddy"]
        M3["同事 C · 豆包工作 / DSH / Cursor"]
    end

    subgraph Cloud["CoPar AI 团队共享记忆（私有部署）"]
        direction TB
        Sync["自动沉淀<br/>每新增一轮完整问答实时同步 · 密钥脱敏<br/>仅同步上下文文件 · 图片压至 ≤200KB"]
        ACL["分组权限隔离<br/>个人密钥绑定部门 · 组长控制公开/隐藏"]
        Store[("共享记忆库<br/>原始对话 + 项目文档与设计图")]
        Sync --> Store
        ACL --- Store
    end

    subgraph Ask["需要接手的你（任意电脑 · 任意 AI）"]
        You["像平时一样自然提问<br/>AI 按需直读原话与设计图，直接接着做"]
    end

    M1 & M2 & M3 -- "后台自动同步" --> Sync
    Store -- "按组权限实时召回" --> You
```

### 产品协作时序图

```mermaid
sequenceDiagram
    autonumber
    actor A as 同事 A 的 AI
    participant C as CoPar AI 共享记忆库
    actor L as 组长（Web 控制台）
    actor B as 同事 B 的 AI

    A->>C: 1. 日常干活，每新增一轮完整问答自动同步对话与相关文档/图片
    L->>C: 2. 分配分组密钥，按需控制哪些项目「组内公开 / 仅组长可见 / 隐藏」
    B->>C: 3. 同事 B 自然提问，AI 自动检索同组记忆目录与关键词
    C-->>B: 4. 返回未经失真改写的原始对话与高清图片（标注成员与时间出处）
    B->>B: 5. 无需反复解释背景，直接基于准确上下文继续执行
```

---

## 2 步极简安装

> 唯一依赖：**Node.js ≥ 22**。服务端内置 SQLite，无需安装数据库，2 分钟即可私有部署。

### 第 1 步：启动团队服务端

```bash
git clone https://github.com/jayce-pm/copar-ai.git
cd copar-ai
PUBLIC_URL="https://your-domain.com" node server.mjs
```

> 想先本地体验控制台？运行 `node demo.mjs`，打开 `http://127.0.0.1:4317` 即可预览。

### 第 2 步：成员一行命令接入（自动配好所有 AI 客户端）

组长打开控制台网页 → 添加成员 → 复制专属密钥，成员在终端执行**一行命令**即可完成全部配置（自动识别本机已装的 Codex / Claude Code / Antigravity / WorkBuddy / DSH / Cursor，并开启每轮完整问答实时自动同步）：

```bash
# macOS / Linux
curl -fsSL "https://your-domain.com/setup.sh?key=<个人密钥>" | bash
```

```powershell
# Windows (PowerShell)
irm "https://your-domain.com/setup.ps1?key=<个人密钥>" | iex
```

> **豆包工作**：打开「工作」模式 →「技能·连接器」→「新建自定义连接器」，类型选 `HTTP`，填入 `https://your-domain.com/mcp?key=<个人密钥>`。

完成后重启客户端，像平时一样直接问你的 AI 即可，不需要记任何特殊指令。

---

## 核心保障

| 维度 | 做法 |
| :--- | :--- |
| **不失真、不爆窗** | 不靠二手压缩总结；AI 先查目录与关键词，再按需直读原话，精准省 Token |
| **只存有用上下文** | 自动拦截视频、音频与无用大包；项目图片本机自动压缩至 **≤ 200 KB** 且 AI 清晰可读 |
| **安全与权限边界** | 产研/运营等分组天然隔离（支持一人多组），组长一键控制公开或隐藏，API Key 全链路自动脱敏 |
| **私有自托管** | 单进程 Node 22 + 本地 SQLite，数据 100% 留在团队自己的服务器 |

---

## 开源协议

[MIT License](./LICENSE)

<sub>SEO: CoPar AI, AI Agent 共享记忆, 团队 AI 上下文共享, 跨设备 AI 协作, MCP Server, Codex MCP, Claude Code MCP, Antigravity, WorkBuddy, 豆包工作, Cursor MCP, Self-Hosted Team AI Memory.</sub>
