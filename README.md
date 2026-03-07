# Unicoda MCP Server

Unified AI Coding Agent MCP Server — wraps multiple coding agent SDKs behind a consistent MCP interface.

## Supported Providers

| Provider | SDK | Status |
|----------|-----|--------|
| **GitHub Copilot** | `@github/copilot-sdk` | ✅ Implemented |
| **OpenAI Codex** | `@openai/codex-sdk` | 🔜 Planned |
| **Claude Code** | TBD | 🔜 Planned |

## Installation

```bash
npm install -g unicoda-mcp
# or
npx unicoda-mcp
```

## MCP Configuration

Add to your MCP client configuration:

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

## Configuration

| Parameter | Environment Variable | Default | Description |
|-----------|---------------------|---------|-------------|
| `--provider` | `UNICODA_PROVIDER` | `copilot` | Default provider |
| `--auto-start-workspace` | `UNICODA_AUTO_START_WORKSPACE` | `true` | Auto-start workspace when needed |
| `--max-workspaces` | `UNICODA_MAX_WORKSPACES` | `10` | Maximum workspace count |
| `--workspace-ttl` | `UNICODA_WORKSPACE_TTL` | `1800000` | Workspace idle timeout (ms) |
| `--port-range-start` | `UNICODA_PORT_RANGE_START` | `40000` | CLI port allocation start |

## Available Tools

### Workspace Management
- **`workspace_start`** — Start a workspace for a project directory
- **`workspace_stop`** — Stop a workspace
- **`workspace_list`** — List all running workspaces

### Session Management
- **`session_create`** — Create a new conversation session
- **`session_list`** — List sessions in a workspace
- **`session_delete`** — Delete a session
- **`session_history`** — Get chat history

### Chat
- **`send`** — Send a message (returns immediately with requestId)
- **`send_and_wait`** — Send a message and wait for completion
- **`poll`** — Check request status and get accumulated messages (supports long-polling via `timeout` and detail filtering via `detail`)
- **`abort`** — Abort an in-progress request

### Utility
- **`models_list`** — List available models

## Quick Start

```
1. session_create({ workspace: "/path/to/project" })
   → { sessionId: "sess-xyz", workspaceId: "ws-abc", autoStarted: true }

2. send_and_wait({ workspace: "ws-abc", sessionId: "sess-xyz", prompt: "Review src/main.ts" })
   → { requestId: "req-123", status: "completed", messages: [...] }
```

## Development

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
```

## License

MIT
