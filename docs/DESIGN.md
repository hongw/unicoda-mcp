# Unicoda MCP Server 设计文档

统一的 AI Coding Agent MCP Server，支持多种 SDK 后端（GitHub Copilot、OpenAI Codex、Claude Code 等）。

## 概述

### 背景

各大厂商的 AI Coding Agent 都提供了 SDK：
- **GitHub Copilot** → `@github/copilot-sdk`
- **OpenAI Codex** → `@openai/codex-sdk`
- **Claude Code** → 暂无官方 SDK

本项目将这些 SDK 统一封装为 MCP Server，提供一致的接口，让其他 AI 系统可以调用任意 coding agent。

### 核心概念

| 概念 | 说明 |
|------|------|
| **Provider** | 后端 SDK 提供者（copilot、codex、claude-code 等） |
| **Workspace** | 绑定到特定工作目录的 agent 实例。Agent 会读取该目录下的指令文件（如 `AGENTS.md`），理解项目上下文。 |
| **Session** | 一个对话会话，属于某个 Workspace。支持多轮对话，保持上下文。 |
| **Request** | 一次消息发送，有唯一 `requestId`，可追踪状态。 |

### 架构

```
┌─────────────────┐
│   MCP Client    │  (如 OpenClaw)
└────────┬────────┘
         │ MCP Protocol
         ▼
┌─────────────────────────────────────────┐
│            Unicoda MCP Server           │
│  ┌─────────────────────────────────┐    │
│  │      Unified Tool Interface     │    │
│  └─────────────┬───────────────────┘    │
│                │                        │
│  ┌─────────────┴───────────────────┐    │
│  │       Provider Abstraction      │    │
│  │  ┌─────────┐ ┌───────┐ ┌─────┐  │    │
│  │  │ Copilot │ │ Codex │ │ ... │  │    │
│  │  └────┬────┘ └───┬───┘ └──┬──┘  │    │
│  └───────│──────────│────────│─────┘    │
└──────────│──────────│────────│──────────┘
           │          │        │
           ▼          ▼        ▼
    ┌──────────┐ ┌─────────┐ ┌─────────┐
    │ Copilot  │ │  Codex  │ │ Claude  │
    │   CLI    │ │   CLI   │ │  Code   │
    └──────────┘ └─────────┘ └─────────┘
```

---

## 公共类型定义

### Message

表示对话中的一条消息或事件：

```typescript
interface Message {
  type: 'user' | 'assistant' | 'tool_call' | 'tool_result' | 'system' | 'error';
  content: string;
  timestamp: string;              // ISO8601
  metadata?: {
    toolName?: string;            // tool_call/tool_result 时的工具名
    toolArgs?: unknown;           // tool_call 时的参数
    toolResult?: unknown;         // tool_result 时的结果
    messageId?: string;           // SDK 返回的原始 messageId
    [key: string]: unknown;
  };
}
```

### SendResult

`send`、`sendAndWait`、`poll` 统一返回此类型：

```typescript
interface SendResult {
  requestId: string;
  status: RequestStatus;
  messages: Message[];            // 已收到的消息列表
}
```

### RequestState（内部状态）

MCP Server 内部维护的请求状态：

```typescript
interface RequestState {
  requestId: string;              // 我们生成的 ID
  messageId: string;              // SDK 返回的 messageId
  sessionId: string;
  workspaceId: string;
  status: RequestStatus;
  messages: Message[];            // 累积收到的消息
  createdAt: Date;
  completedAt?: Date;
}

const requests: Map<string, RequestState> = new Map();
```

---

## 状态定义

### RequestStatus（统一状态机）

所有涉及请求状态的返回值使用统一的状态枚举：

```typescript
type RequestStatus = 
  | 'queued'      // 已入队，等待处理
  | 'running'     // 正在处理中
  | 'completed'   // 成功完成
  | 'error'       // 执行出错
  | 'aborted'     // 被中止
  | 'timeout';    // 超时
```

**状态流转：**
```
queued → running → completed
                 → error
                 → timeout
         ↓
       aborted (任意时刻可中止)
```

### WorkspaceStatus

```typescript
type WorkspaceStatus = 'starting' | 'running' | 'stopped' | 'error';
```

---

## 代码架构

### Provider 抽象层

```typescript
// src/providers/base.ts

interface IWorkspace {
  workspaceId: string;
  directory: string;
  provider: string;
  status: WorkspaceStatus;
}

interface ISession {
  sessionId: string;
  workspaceId: string;
  createdAt: Date;
  modifiedTime: Date;
}

interface SendOptions {
  prompt: string;
  attachments?: Attachment[];
  timeout?: number;
}

interface IProvider {
  readonly name: string;
  
  // Workspace 管理
  startWorkspace(directory: string): Promise<IWorkspace>;
  stopWorkspace(workspaceId: string): Promise<void>;
  listWorkspaces(): IWorkspace[];
  
  // Session 管理
  createSession(workspaceId: string, options?: SessionOptions): Promise<ISession>;
  listSessions(workspaceId: string): Promise<ISession[]>;
  deleteSession(workspaceId: string, sessionId: string): Promise<void>;
  getSessionHistory(workspaceId: string, sessionId: string): Promise<Message[]>;
  
  // 对话（统一返回 SendResult）
  send(workspaceId: string, sessionId: string, options: SendOptions): Promise<SendResult>;
  sendAndWait(workspaceId: string, sessionId: string, options: SendOptions): Promise<SendResult>;
  poll(workspaceId: string, sessionId: string, requestId: string): Promise<SendResult>;
  abort(workspaceId: string, sessionId: string, requestId: string): Promise<SendResult>;
  
  // 辅助
  listModels(): Promise<Model[]>;
}
```

### 目录结构

```
src/
├── providers/
│   ├── base.ts           # IProvider 接口定义
│   ├── copilot.ts        # GitHub Copilot SDK 实现
│   ├── codex.ts          # OpenAI Codex SDK 实现（待实现）
│   └── claude-code.ts    # Claude Code 实现（待实现）
├── server.ts             # MCP Server 主逻辑
├── tools/
│   ├── workspace.ts      # workspace_* tools
│   ├── session.ts        # session_* tools
│   └── chat.ts           # send/poll/abort tools
├── utils/
│   ├── path.ts           # 路径规范化
│   └── id.ts             # ID 生成
├── types.ts              # 公共类型定义
└── index.ts              # 入口
```

---

## MCP Server 配置

### 启动方式

```bash
# 直接运行
npx unicoda-mcp

# 指定配置
npx unicoda-mcp --provider copilot --auto-start-workspace

# 通过环境变量
UNICODA_PROVIDER=copilot UNICODA_AUTO_START_WORKSPACE=true npx unicoda-mcp
```

### 配置参数

| 参数 | 环境变量 | 默认值 | 说明 |
|------|---------|--------|------|
| `--provider` | `UNICODA_PROVIDER` | `copilot` | 默认 provider |
| `--auto-start-workspace` | `UNICODA_AUTO_START_WORKSPACE` | `true` | 自动启动 workspace |
| `--max-workspaces` | `UNICODA_MAX_WORKSPACES` | `10` | 最大 workspace 数量 |
| `--workspace-ttl` | `UNICODA_WORKSPACE_TTL` | `1800000` | workspace 空闲超时（ms），默认 30 分钟 |
| `--port-range-start` | `UNICODA_PORT_RANGE_START` | `40000` | CLI 端口分配起始 |

### MCP 配置示例

```json
{
  "mcpServers": {
    "unicoda": {
      "command": "npx",
      "args": ["-y", "unicoda-mcp"],
      "env": {
        "UNICODA_PROVIDER": "copilot",
        "UNICODA_AUTO_START_WORKSPACE": "true"
      }
    }
  }
}
```

---

## Tools

### 参数约定

**workspace 参数**：
- 统一使用 `workspace` 参数，自动判断是 workspaceId 还是目录路径
- 判断逻辑：包含 `/`、`\`、以盘符开头、或以 `~` 开头 → 当作目录路径；否则 → 当作 workspaceId

**autoStartWorkspace**（MCP Server 启动参数）：
- 通过环境变量或命令行参数配置：`UNICODA_AUTO_START_WORKSPACE=true`
- 默认 `true`：如果 workspace 不存在，自动创建
- 设为 `false`：workspace 不存在时返回错误
- 返回值中包含 `autoStarted: true` 标记，便于调用方感知

### 1. Workspace 管理

#### `workspace_start`

启动一个 workspace。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `directory` | string | ✓ | 工作目录的绝对路径 |
| `provider` | string | - | 后端 provider，默认 `copilot`，可选 `codex`、`claude-code` |

**返回：**
```json
{
  "workspaceId": "ws-a1b2c3d4e5f6",
  "directory": "/path/to/project",
  "provider": "copilot",
  "status": "running"
}
```

---

#### `workspace_stop`

停止一个 workspace。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |

**返回：**
```json
{
  "success": true
}
```

---

#### `workspace_list`

列出所有已启动的 workspace。

**参数：** 无

**返回：**
```json
{
  "workspaces": [
    {
      "workspaceId": "ws-a1b2c3d4e5f6",
      "directory": "/path/to/project",
      "provider": "copilot",
      "status": "running"
    }
  ]
}
```

---

### 2. Session 管理

#### `session_create`

创建新 session。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `provider` | string | - | 后端 provider（仅当 workspace 为目录路径时生效） |
| `model` | string | - | 模型名称，如 `claude-opus-4.5`、`gpt-5` |
| `sessionId` | string | - | 自定义 session ID |
| `autoStartWorkspace` | boolean | - | 自动启动 workspace（可被 server 启动参数覆盖） |

**返回：**
```json
{
  "sessionId": "sess-xyz",
  "workspaceId": "ws-a1b2c3d4e5f6",
  "autoStarted": false
}
```

---

#### `session_list`

列出 workspace 下的所有 session。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |

**返回：**
```json
{
  "sessions": [
    {
      "sessionId": "sess-xyz",
      "startTime": "2026-03-06T12:00:00Z",
      "modifiedTime": "2026-03-06T12:30:00Z",
      "summary": "..."
    }
  ]
}
```

---

#### `session_delete`

删除 session。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `sessionId` | string | ✓ | session ID |

**返回：**
```json
{
  "success": true
}
```

---

#### `session_history`

获取聊天记录。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `sessionId` | string | ✓ | session ID |

**返回：**
```json
{
  "messages": [
    {
      "role": "user",
      "content": "...",
      "timestamp": "2026-03-06T12:00:00Z"
    },
    {
      "role": "assistant", 
      "content": "...",
      "timestamp": "2026-03-06T12:00:05Z"
    }
  ]
}
```

---

### 3. 对话

#### `send`

发送消息，立即返回 requestId。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `sessionId` | string | ✓ | session ID |
| `prompt` | string | ✓ | 消息内容 |
| `attachments` | array | - | 文件附件 |

**返回：**
```json
{
  "requestId": "req-abc123",
  "status": "queued",
  "messages": []
}
```

---

#### `send_and_wait`

发送消息并等待结果。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `sessionId` | string | ✓ | session ID |
| `prompt` | string | ✓ | 消息内容 |
| `timeout` | number | - | 超时时间（毫秒），默认 300000 |
| `attachments` | array | - | 文件附件 |

**返回：**
```json
{
  "requestId": "req-abc123",
  "status": "completed",
  "messages": [
    {
      "type": "assistant",
      "content": "这是回复内容...",
      "timestamp": "2026-03-07T00:45:00Z"
    }
  ]
}
```

---

#### `poll`

查询请求状态。**requestId 必填**，避免并发歧义。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `sessionId` | string | ✓ | session ID |
| `requestId` | string | ✓ | 请求 ID |
| `timeout` | number | - | 长轮询超时时间（毫秒）。若提供，将等待至多该时长直到请求完成后返回当前状态 |
| `detail` | enum | - | 响应详细程度，默认 `"full"`。可选值：`"status"` / `"message"` / `"brief"` / `"full"` |

**`detail` 取值说明：**
- `"status"` — 仅返回 `requestId` 和 `status`
- `"message"` — 返回状态 + 助手文本消息
- `"brief"` — 返回状态 + 消息 + 工具调用摘要（参数截断，无结果）
- `"full"` — 返回所有内容（默认）

**返回（detail="full"，默认）：**
```json
{
  "requestId": "req-abc123",
  "status": "running",
  "messages": [
    {
      "type": "tool_call",
      "content": "正在调用 read_file...",
      "timestamp": "2026-03-07T00:44:30Z",
      "metadata": { "toolName": "read_file", "toolArgs": { "path": "src/main.ts" } }
    }
  ]
}
```

**返回（detail="status"）：**
```json
{
  "requestId": "req-abc123",
  "status": "running"
}
```

---

#### `abort`

中止指定请求。**requestId 必填**，避免误杀。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspace` | string | ✓ | workspace ID 或目录路径 |
| `sessionId` | string | ✓ | session ID |
| `requestId` | string | ✓ | 请求 ID |

**返回：**
```json
{
  "requestId": "req-abc123",
  "status": "aborted",
  "messages": []
}
```

---

### 4. 辅助

#### `models_list`

列出可用模型。

**参数：**
| 名称 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `provider` | string | - | 指定 provider，不传则返回所有 |

**返回：**
```json
{
  "models": [
    { "id": "claude-opus-4.5", "provider": "copilot" },
    { "id": "gpt-5.2-codex", "provider": "codex" }
  ]
}
```

---

## 实现细节

### 路径规范化

在生成 workspaceId 之前，先做路径规范化，避免同目录产生不同 ID：

```typescript
// src/utils/path.ts
import path from 'path';
import fs from 'fs';

function canonicalizePath(inputPath: string): string {
  // 1. 解析为绝对路径
  let normalized = path.resolve(inputPath);
  
  // 2. 解析符号链接（如果存在）
  try {
    normalized = fs.realpathSync(normalized);
  } catch {
    // 路径不存在时忽略
  }
  
  // 3. 统一为 POSIX 风格斜杠
  normalized = normalized.replace(/\\/g, '/');
  
  // 4. 统一大小写（Windows）
  if (process.platform === 'win32') {
    normalized = normalized.toLowerCase();
  }
  
  // 5. 移除尾部斜杠
  normalized = normalized.replace(/\/+$/, '');
  
  return normalized;
}
```

### workspaceId 生成

使用更长的 hash 避免碰撞：

```typescript
// src/utils/id.ts
import crypto from 'crypto';

function generateWorkspaceId(directory: string): string {
  const canonical = canonicalizePath(directory);
  const hash = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 12);
  return `ws-${hash}`;
}

function generateRequestId(): string {
  return `req-${crypto.randomUUID().slice(0, 8)}`;
}
```

### 内部状态管理

```typescript
interface WorkspaceState {
  workspaceId: string;
  directory: string;           // 规范化后的路径
  originalDirectory: string;   // 原始输入路径
  provider: IProvider;
  providerName: string;
  port?: number;
  process?: ChildProcess;
  status: WorkspaceStatus;
  createdAt: Date;
  lastAccessedAt: Date;
}

interface RequestState {
  requestId: string;
  sessionId: string;
  workspaceId: string;
  status: RequestStatus;
  content: string;
  createdAt: Date;
  completedAt?: Date;
}

// 全局状态
const workspaces: Map<string, WorkspaceState> = new Map();
const directoryIndex: Map<string, string> = new Map();  // canonicalPath -> workspaceId
const requests: Map<string, RequestState> = new Map();
```

### 生命周期与资源管理

**进程级临时会话**（v1.0 实现）：
- Workspace/Session 状态存储在内存中
- MCP Server 重启后状态丢失
- 适合短期任务场景

**配置项**（可选，后续实现）：
```typescript
interface ServerConfig {
  maxWorkspaces: number;        // 最大 workspace 数量，默认 10
  maxSessionsPerWorkspace: number;  // 每个 workspace 最大 session，默认 5
  workspaceTTL: number;         // workspace 空闲超时（ms），默认 30 分钟
  sessionTTL: number;           // session 空闲超时（ms），默认 1 小时
  requestTTL: number;           // 已完成 request 保留时间（ms），默认 5 分钟
}
```

**LRU 清理策略**：
- 当达到 maxWorkspaces 时，停止最久未访问的 workspace
- 每次访问更新 `lastAccessedAt`
- 后台定时检查 TTL 过期

---

## 错误处理

### 错误响应格式

```typescript
interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    provider?: string;
    requestId?: string;
    retryable: boolean;
  }
}
```

### 错误码

| 错误码 | 说明 | 可重试 |
|--------|------|--------|
| `WORKSPACE_NOT_FOUND` | workspace 不存在 | ✗ |
| `SESSION_NOT_FOUND` | session 不存在 | ✗ |
| `REQUEST_NOT_FOUND` | request 不存在 | ✗ |
| `DIRECTORY_NOT_FOUND` | 目录不存在 | ✗ |
| `DIRECTORY_NOT_ABSOLUTE` | 目录路径不是绝对路径 | ✗ |
| `PROVIDER_NOT_AVAILABLE` | provider 不可用 | ✗ |
| `PROVIDER_NOT_SUPPORTED` | 不支持的 provider | ✗ |
| `CLI_START_FAILED` | CLI 启动失败 | ✓ |
| `CLI_CONNECTION_LOST` | CLI 连接断开 | ✓ |
| `TIMEOUT` | 操作超时 | ✓ |
| `INVALID_PARAMETER` | 参数无效 | ✗ |
| `WORKSPACE_LIMIT_EXCEEDED` | 超过最大 workspace 数量 | ✗ |
| `SESSION_LIMIT_EXCEEDED` | 超过最大 session 数量 | ✗ |
| `REQUEST_ALREADY_COMPLETED` | 请求已完成，无法中止 | ✗ |

---

## 使用示例

### 简化流程（自动 workspace）

```
1. session_create({ 
     directory: "Q:\\Git\\my-project",
     provider: "copilot",
     model: "claude-opus-4.5"
   })
   → { sessionId: "sess-xyz", workspaceId: "ws-a1b2c3d4e5f6", autoStarted: true }

2. send_and_wait({
     workspaceId: "ws-a1b2c3d4e5f6",
     sessionId: "sess-xyz",
     prompt: "帮我 review src/main.ts"
   })
   → { requestId: "req-abc123", status: "completed", content: "..." }
```

### 异步流程

```
1. send({
     workspaceId: "ws-a1b2c3d4e5f6",
     sessionId: "sess-xyz",
     prompt: "分析整个代码库架构"
   })
   → { requestId: "req-def456", status: "queued" }

2. poll({
     workspaceId: "ws-a1b2c3d4e5f6",
     sessionId: "sess-xyz",
     requestId: "req-def456"
   })
   → { requestId: "req-def456", status: "running", content: "正在分析..." }

3. poll({ ... })
   → { requestId: "req-def456", status: "completed", content: "完整分析报告..." }
```

### 中止请求

```
1. abort({
     workspaceId: "ws-a1b2c3d4e5f6",
     sessionId: "sess-xyz",
     requestId: "req-def456"
   })
   → { requestId: "req-def456", status: "aborted", success: true }
```

---

## 依赖

- `@modelcontextprotocol/sdk` — MCP SDK
- `@github/copilot-sdk` — GitHub Copilot（首个实现）
- `@openai/codex-sdk` — OpenAI Codex（待实现）
- Node.js >= 18

## 待办

- [ ] Copilot provider 实现
- [ ] Codex provider 实现  
- [ ] Claude Code provider（等官方 SDK）
- [ ] 资源管理（TTL、LRU 清理）
- [ ] MCP Progress Notifications 支持
- [ ] 可选的持久化存储（跨重启恢复 session）

### Low Priority / Future

- [ ] `poll` 增加 `includeToolCalls` 参数 — 控制是否返回 tool_call/tool_result 类型的消息
- [ ] `poll` 增加 `includeDeltas` 参数 — 控制是否返回流式 delta 消息
- [ ] `poll` 增加 `since` 参数 — 只返回指定时间戳之后的消息（增量获取）
- [ ] `session_history` 增加过滤参数 — 按 message type 过滤

---

## 待验证

### 同一 Workspace 多 CLI 实例

**问题**：同一个目录能否被多个 Copilot CLI 实例打开？

**测试结果**：✅ **可以**

测试步骤：
1. 启动 `copilot --headless --port 14321` 在目录 `Q:\Git\Wormhole`
2. 启动 `copilot --headless --port 14322` 在同一目录
3. 两个进程都成功启动，无冲突

**结论**：
- 同一目录可以被多个 CLI 实例打开
- 每个实例有独立的 session 管理
- 可以实现 attach 模式，连接到现有 CLI 进程

**后续设计**：
- 考虑添加 `unicoda_workspace_attach({ port })` 支持连接现有进程
- MCP Server 启动时可扫描现有 CLI 进程并恢复状态
- 需要端口管理机制，避免冲突
