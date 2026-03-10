# Unicoda MCP Server — Copilot Instructions

## Project Overview

Unicoda MCP is a unified AI coding agent abstraction layer. It wraps multiple coding agent SDKs (GitHub Copilot, OpenAI Codex, Claude Code) behind a consistent Model Context Protocol (MCP) interface. Core abstractions: Workspace → Session → Request → Provider.

## Language & Runtime

- TypeScript 5.x with **strict mode** fully enabled
- Node.js ≥18, ESM-only (`"type": "module"`)
- Use `.js` extensions in all relative imports (Node16 module resolution)
- Use `type` keyword for type-only imports (`import type { Foo } from './bar.js'`)

## Code Style

- **Formatting**: Prettier — single quotes, trailing commas, semicolons, 100 char width, 2-space indent
- **Naming**: PascalCase (classes/interfaces), camelCase (functions/variables), UPPER_SNAKE_CASE (constants)
- **Unused params**: Prefix with `_` (e.g., `_ctx`) — ESLint allows `^_` pattern
- **`any`**: Avoid; prefer `unknown` and narrow with type guards. ESLint warns on `no-explicit-any`

## Types & Validation

- All shared types live in `src/types.ts` — don't scatter type definitions across files
- Use **Zod schemas** for runtime validation (tool inputs, config parsing)
- Derive TypeScript types from Zod: `type X = z.infer<typeof XSchema>`
- Separate internal state types from public API types

## Error Handling

- Use `UnicodaError` class with structured fields (`code`, `retryable`, `details`, `provider`, `requestId`)
- Create errors via factory functions in `src/errors.ts` (e.g., `workspaceNotFound()`, `cliStartFailed()`)
- In MCP tool handlers: catch errors and return `toMcpErrorContent(err)` — never throw from tool handlers

## Provider Pattern

- All providers implement the `IProvider` interface from `src/providers/base.ts`
- Provider logic goes in `src/providers/<name>.ts`
- Event transformation goes in `src/providers/<name>-event-mapper.ts`
- Re-export public API through `src/providers/index.ts` barrel

## MCP Tools

- Tool implementations live in `src/tools/` grouped by domain (workspace, session, chat, models)
- Tool input validation uses Zod schemas
- Response format: MCP text content wrapping JSON payloads
- Workspace parameters support both directory paths and workspace IDs

## ID Conventions

- Workspace IDs: `ws-{12-char-sha256-hash}` — deterministic from canonicalized path
- Session IDs: `sess-{8-char-uuid}` — random
- Request IDs: `req-{8-char-uuid}` — random
- ID generation utilities live in `src/utils/id.ts`

## Testing

- Framework: **Vitest** with global test APIs (`describe`, `it`, `expect`)
- Test location: colocated `__tests__/` directories next to source files
- File naming: `<module>.test.ts`
- Use helper factories for test data (e.g., `makeEvent()`)
- Cover happy path, edge cases, and error conditions

## Build & Tooling

- Package manager: **pnpm**
- Bundler: **tsup** (single entry `src/index.ts` → `dist/index.js`, ESM, node18 target)
- Lint: `pnpm lint` / Fix: `pnpm lint:fix`
- Test: `pnpm test` / Watch: `pnpm test:watch`
- Typecheck: `pnpm typecheck`
