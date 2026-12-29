<div align="center">
  <img src="./docs/copar-icon.svg" alt="CoPar AI Logo" width="76" height="76" />
  <h1>CoPar AI</h1>
  <p><strong>同事聊过的，你的 AI 直接接着做</strong></p>
  <p>
    跨设备、跨客户端的团队 AI Agent 上下文与项目文件共享 MCP 服务<br />
    <em>Cross-Device &amp; Cross-Client Team AI Agent Context &amp; File Sharing MCP Server</em>
  </p>

  <p>
    <a href="https://dadadazhou.github.io/copar-ai/"><img src="https://img.shields.io/badge/Website-CoPar%20AI-06aef0?style=flat-square" alt="Website" /></a>
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 22+" />
    <img src="https://img.shields.io/badge/Protocol-MCP%20Streamable%20HTTP-2563eb?style=flat-square" alt="MCP Streamable HTTP" />
    <img src="https://img.shields.io/badge/Storage-Built--in%20SQLite-0f172a?style=flat-square" alt="SQLite" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748b?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="https://dadadazhou.github.io/copar-ai/">产品官网</a> ·
    <a href="#痛点场景">痛点场景</a> ·
    <a href="#产品架构">产品架构</a> ·
    <a href="#协作时序">协作时序</a> ·
    <a href="#3-步极简安装">3 步极简安装</a> ·
    <a href="#内置-mcp-工具">MCP 工具</a>
  </p>
</div>

---

**CoPar AI** 是一套轻量、自托管（Self-hosted）的 **MCP Server + 后台无感同步器 + 团队权限控制台**。它把分散在团队成员不同电脑、不同 AI 客户端里的**历史对话原文**与**最新项目文档/设计图**自动沉淀到受分组隔离的私有库中，让任何一位同组成员在自己的 AI 里按需检索、直读原话与设计图，无需手动复制粘贴，也不爆上下文窗口。

> 支持主流本地 AI 客户端：**Codex** · **Claude Code** · **Antigravity** · **WorkBuddy** · **豆包工作** · **DSH** · **Cursor**

---

## 痛点场景

团队全面使用 AI Agent 协作后，真正的效率瓶颈往往不是模型不够强，而是**上下文碎裂**：

| 真实痛点 | 传统做法 | 使用 CoPar AI 后 |
| :--- | :--- | :--- |
| **1. 跨设备 / 跨人记忆断层**<br/>同事昨天在另一台电脑和 AI 排过的坑、敲定的运营策略，今天你接手时你的 AI 一无所知 | 翻群聊、导出几百行记录手动粘贴，信息残缺还耗时 | 直接问你的 AI，自动定位同事的原始讨论并标注出处（成员 / 设备 / 时间） |
| **2. 6 大客户端各自为战**<br/>研发用 Codex / Claude Code / Cursor，运营用 Antigravity / WorkBuddy / 豆包工作，数据锁死在本机 | 换一台电脑或换一个工具，一切从零重新解释 | 统一通过标准 **Streamable HTTP MCP** 接入，跨工具无缝接力 |
| **3. 设计图与文档难同步，塞全文又爆窗**<br/>最新方案稿、PRD、设计图散落在同事电脑里；全量导入知识库又贵又失真 | 反复发文件、找「最终版_v3」，或依赖粗糙摘要导致细节失真 | **目录 → 搜索 → 原文与设计图**三步按需读取；图片本机自动压缩至 **≤ 200 KB** 且 AI 清晰可读 |
| **4. 团队数据不能裸奔**<br/>产研组与运营组不能互相串数据，个人草稿与公司项目需要边界 | 要么彻底不共享，要么全员裸奔在一个公共库里 | 个人密钥绑定分组，支持一人多组；组长在控制台一键控制「组内公开 / 仅组长可见 / 隐藏」 |

---

## 核心特性

- **原汁原味，按需召回**：不依赖有损二次改写，提问端自己的 AI 作为检索大脑，按需拉取原始对话上下文与前后邻近轮次。
- **项目文件 & 设计图直读**：仅同步上下文白名单内的文档、代码、表格与设计图（自动拦截视频、音频、压缩包与大二进制）；单文件上限 20 MB，**光栅图片上传前在本机自动压缩至 ≤ 200 KB**，既省存储又不影响多模态 AI 读图细节。
- **无感自动增量同步**：安装后自动同步近 7 天活跃项目并提取真实会话标题与摘要；后台每 **5 分钟**静默增量同步，也支持在对话中随时触发手动同步。
- **零外部依赖部署**：服务端仅需 **Node.js ≥ 22**，直接使用原生 HTTP 与内置 `node:sqlite`，无需部署 PostgreSQL、Redis 或向量数据库。
- **全链路隐私与安全**：同步与读取双重自动脱敏（API Key / Token / 私钥自动替换为 `[REDACTED]`），所有检索与访问记录在控制台可追溯。

---

## 产品架构

```mermaid
flowchart LR
    subgraph ClientA["成员端（任意电脑 · 多客户端）"]
        A1["Codex / Claude Code / Antigravity<br/>WorkBuddy / 豆包工作 / DSH / Cursor"]
        A2["本地无感同步器<br/>提取标题摘要 · 密钥脱敏<br/>白名单文件 · 图片本地压至 ≤200KB"]
        A1 --> A2
    end

    subgraph Server["CoPar AI 服务端（单进程 Node 22+）"]
        S1["Streamable HTTP MCP 网关<br/>个人密钥鉴权 · 多分组隔离"]
        S2[("SQLite 对话与目录索引<br/>FTS 全文检索 · 会话元数据")]
        S3[("内容寻址文件仓<br/>SHA-256 去重 · 版本保留")]
        S4["HeroUI 组长控制台<br/>成员密钥 · 公开/隐藏开关 · 审计日志"]
        S1 --- S2
        S1 --- S3
        S4 --- S2
    end

    subgraph ClientB["协作同事端（跨设备 · 跨客户端）"]
        B1["任意 AI 客户端"]
        B2["3 步按需接力<br/>1. 浏览项目目录<br/>2. 搜索关键词定位<br/>3. 直读原文与设计图"]
        B1 --- B2
    end

    A2 -- "每 5 分钟静默增量推送<br/>HTTPS + Bearer Key" --> S1
    S1 -- "按组权限实时返回<br/>原话文本 + 原生 MCP Image" --> B1
```

---

## 协作时序

```mermaid
sequenceDiagram
    autonumber
    actor MemberA as 同事 A（本地 AI 客户端）
    participant Sync as 本地同步器（每 5 分钟）
    participant Server as CoPar AI 服务端
    actor Leader as 组长（Web 控制台）
    actor MemberB as 同事 B（另一台电脑的 AI）

    Note over MemberA,Server: 阶段一：无感沉淀（对话 + 上下文文件）
    MemberA->>Sync: 日常对话并产出方案文档 / 设计图
    Sync->>Sync: 提取真实标题与摘要、密钥脱敏、图片压至 ≤200KB
    Sync->>Server: 增量上传新增轮次与白名单文件（SHA-256 去重）

    Note over Leader,Server: 阶段二：分组隔离与权限治理
    Leader->>Server: 分配成员个人密钥与分组，一键设置项目「公开 / 仅组长 / 隐藏」

    Note over Server,MemberB: 阶段三：跨设备自然提问，直接接着做
    MemberB->>Server: 1. copar_sessions / copar_search（定位同组项目与轮次）
    Server-->>MemberB: 返回权限内的项目目录与命中预览
    MemberB->>Server: 2. copar_read / copar_files / copar_read_file
    Server-->>MemberB: 返回原始对话全文 & 原生多模态设计图（附成员/设备/时间出处）
    MemberB->>MemberB: 3. 基于准确上下文直接继续编码或产出方案
```

---

## 3 步极简安装

> 唯一环境要求：**Node.js ≥ 22**。核心服务端与客户端同步脚本均**零第三方依赖**。

### 第 1 步：启动服务端

```bash
git clone https://github.com/dadadazhou/copar-ai.git
cd copar-ai

# 生产模式（自动创建本地 SQLite 与管理员密钥）
PUBLIC_URL="https://your-domain.com" PORT=4318 node server.mjs
```

> 想先本地快速预览控制台？运行 `node demo.mjs`，浏览器打开 `http://127.0.0.1:4317` 即可体验内置演示数据。

### 第 2 步：在控制台复制密钥，成员一行安装

1. 浏览器打开你的服务地址，用管理员密钥登录 **CoPar AI 控制台**，创建分组并添加成员。
2. 点击成员右侧的 **「复制安装指令」**，直接发给同事的 AI 客户端（或在终端执行一行命令）：

```bash
# macOS / Linux
curl -fsSL "https://your-domain.com/setup.sh?key=<个人密钥>" | bash
```

```powershell
# Windows (PowerShell)
irm "https://your-domain.com/setup.ps1?key=<个人密钥>" | iex
```

这一行命令会自动完成所有配置：
- 自动检测并写入本机已安装的 **Codex / Claude Code / Antigravity / WorkBuddy / DSH / Cursor** MCP 配置（存在旧配置时安全覆盖，不破坏其他 MCP）
- 立即同步近 7 天活跃项目与上下文文件
- 注册每 **5 分钟**静默后台增量同步（macOS `launchd` / Linux `crontab` / Windows `schtasks`）

> **豆包工作（桌面端）**：在「工作」模式 →「技能·连接器」→「新建自定义连接器」中，传输类型选 `HTTP`，填入 `https://your-domain.com/mcp?key=<个人密钥>` 即可。

### 第 3 步：像平时一样直接提问

重启或刷新客户端后，不需要记任何特殊命令，直接对你的 AI 说：

> *“帮我查一下同事昨天关于首页改版的讨论和最新设计图，按那个方案接着改。”*

---

## 内置 MCP 工具

CoPar AI 通过标准 Streamable HTTP（`/mcp`）向客户端暴露 5 个高内聚工具：

| 工具名 | 作用 | 典型触发时机 |
| :--- | :--- | :--- |
| `copar_sessions` | 浏览当前权限下全队同步的项目与会话目录 | 想了解团队做过哪些项目、某成员最近在忙什么 |
| `copar_search` | 按关键词、成员、项目或动作对象全文检索 | 精确查找某个功能、接口、账号、报错或方案 |
| `copar_read` | 按 `sessionId` 或 `id` 拉取原始未改写对话全文 | 定位目标后精读完整上下文，不依赖二手摘要 |
| `copar_files` | 列出项目已同步的上下文文件列表（含历史版本） | 查找最新 PRD、配置、代码片段或设计图 |
| `copar_read_file` | 读取完整文本文件，或以原生 MCP `image` 返回设计图 | 让多模态 AI 直接看同事的设计图或文档全文 |

---

## 常用配置（环境变量）

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `4318` | 服务监听端口 |
| `HOST` | `0.0.0.0` | 服务监听地址 |
| `PUBLIC_URL` | *(空)* | 对外访问根地址（用于生成一键安装链接与 `/install.md`） |
| `RELAY_DB` | `copar.sqlite` | SQLite 数据文件路径（同目录 `files/` 存储去重文件） |
| `ADMIN_NAME` | `Admin` | 初始超级管理员显示名 |
| `ADMIN_KEY` | *(自动生成)* | 指定初始管理员密钥（`cpk_...`） |
| `MAX_FILE_MB` | `20` | 单文件上传大小上限（MB） |

---

## 开发与测试

```bash
# 安装测试与控制台构建依赖（仅开发/跑测试需要）
npm install

# 运行核心单元测试（鉴权、分组隔离、脱敏、文件白名单与 MCP 协议）
npm test

# 重新构建 HeroUI v3 控制台前端
npm --prefix console install && npm run build:console
```

---

## 开源协议

基于 [MIT License](./LICENSE) 开源。

---

<sub>Keywords: CoPar AI, MCP Server, Model Context Protocol, Streamable HTTP MCP, AI Agent Context Sharing, Team Knowledge Base, Cross-Device Memory, Codex MCP, Claude Code MCP, Antigravity MCP, WorkBuddy, Cursor MCP, Self-Hosted SQLite.</sub>
