import fs from 'node:fs';
import path from 'node:path';
import {
  directoryNotAbsolute,
  directoryNotFound,
  providerNotSupported,
  workspaceLimitExceeded,
  workspaceNotFound,
} from './errors.js';
import type { IProvider } from './providers/base.js';
import { CopilotProvider } from './providers/copilot.js';
import type { ServerConfig, WorkspaceState } from './types.js';
import { generateWorkspaceId } from './utils/id.js';
import { canonicalizePath, isDirectoryPath } from './utils/path.js';

/**
 * Central state manager for the Unicoda MCP Server.
 * Owns workspace lifecycle, provider instantiation, and workspace resolution.
 */
export class StateManager {
  private workspaces = new Map<string, WorkspaceState>();
  private directoryIndex = new Map<string, string>(); // canonicalPath → workspaceId
  private providers = new Map<string, IProvider>();
  private ttlInterval: ReturnType<typeof setInterval> | undefined;

  constructor(private config: ServerConfig) {
    // Register known providers
    this.providers.set('copilot', new CopilotProvider(config.portRangeStart));

    // Start TTL cleanup
    this.ttlInterval = setInterval(() => this.cleanupExpired(), 60_000);
    // Do not keep Node process alive solely for periodic cleanup timer.
    this.ttlInterval.unref();
  }

  // -----------------------------------------------------------------------
  // Provider access
  // -----------------------------------------------------------------------

  getProvider(name?: string): IProvider {
    const providerName = name ?? this.config.provider;
    const provider = this.providers.get(providerName);
    if (!provider) throw providerNotSupported(providerName);
    return provider;
  }

  // -----------------------------------------------------------------------
  // Workspace resolution: "workspace" param → workspaceId
  // -----------------------------------------------------------------------

  /**
   * Resolve a `workspace` parameter value to a `WorkspaceState`.
   * If it's a directory path, look up by canonical path.
   * If it's an ID, look up directly.
   */
  resolveWorkspace(value: string): WorkspaceState | undefined {
    if (isDirectoryPath(value)) {
      const canonical = canonicalizePath(value);
      const wsId = this.directoryIndex.get(canonical);
      if (!wsId) return undefined;
      return this.workspaces.get(wsId);
    }
    return this.workspaces.get(value);
  }

  /**
   * Resolve workspace, throwing if not found.
   */
  requireWorkspace(value: string): WorkspaceState {
    const ws = this.resolveWorkspace(value);
    if (!ws) throw workspaceNotFound(value);
    ws.lastAccessedAt = new Date();
    return ws;
  }

  // -----------------------------------------------------------------------
  // Workspace lifecycle
  // -----------------------------------------------------------------------

  async startWorkspace(
    directory: string,
    providerName?: string,
  ): Promise<{ workspace: WorkspaceState; provider: IProvider; autoStarted: boolean }> {
    // Validate directory
    if (!path.isAbsolute(directory)) throw directoryNotAbsolute(directory);
    if (!fs.existsSync(directory)) throw directoryNotFound(directory);

    const canonical = canonicalizePath(directory);

    // Return existing if already running
    const existingId = this.directoryIndex.get(canonical);
    if (existingId) {
      const existing = this.workspaces.get(existingId);
      if (existing && existing.status === 'running') {
        existing.lastAccessedAt = new Date();
        return {
          workspace: existing,
          provider: this.getProvider(existing.providerName),
          autoStarted: false,
        };
      }
    }

    // Check limit
    if (this.workspaces.size >= this.config.maxWorkspaces) {
      // Try evicting the least recently accessed
      this.evictLRU();
      if (this.workspaces.size >= this.config.maxWorkspaces) {
        throw workspaceLimitExceeded(this.config.maxWorkspaces);
      }
    }

    const provider = this.getProvider(providerName);
    const workspaceId = generateWorkspaceId(directory);

    const iwk = await provider.startWorkspace(directory, workspaceId);

    const state: WorkspaceState = {
      workspaceId: iwk.workspaceId,
      directory: canonical,
      originalDirectory: directory,
      providerName: provider.name,
      status: iwk.status,
      createdAt: new Date(),
      lastAccessedAt: new Date(),
    };

    this.workspaces.set(workspaceId, state);
    this.directoryIndex.set(canonical, workspaceId);

    return { workspace: state, provider, autoStarted: true };
  }

  async stopWorkspace(value: string): Promise<void> {
    const ws = this.requireWorkspace(value);
    const provider = this.getProvider(ws.providerName);

    await provider.stopWorkspace(ws.workspaceId);

    this.workspaces.delete(ws.workspaceId);
    this.directoryIndex.delete(ws.directory);
  }

  listWorkspaces(): WorkspaceState[] {
    return Array.from(this.workspaces.values());
  }

  /**
   * Resolve workspace with optional auto-start.
   * Used by session/chat tools that accept a `workspace` parameter.
   */
  async ensureWorkspace(
    workspace: string,
    providerName?: string,
  ): Promise<{ workspace: WorkspaceState; provider: IProvider; autoStarted: boolean }> {
    const existing = this.resolveWorkspace(workspace);
    if (existing && existing.status === 'running') {
      existing.lastAccessedAt = new Date();
      return {
        workspace: existing,
        provider: this.getProvider(existing.providerName),
        autoStarted: false,
      };
    }

    // Auto-start if it's a directory path and config allows
    if (isDirectoryPath(workspace) && this.config.autoStartWorkspace) {
      return this.startWorkspace(workspace, providerName);
    }

    throw workspaceNotFound(workspace);
  }

  // -----------------------------------------------------------------------
  // Cleanup
  // -----------------------------------------------------------------------

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, ws] of this.workspaces) {
      if (now - ws.lastAccessedAt.getTime() > this.config.workspaceTTL) {
        const provider = this.providers.get(ws.providerName);
        if (provider) {
          provider.stopWorkspace(id).catch(() => {
            // best-effort cleanup
          });
        }
        this.workspaces.delete(id);
        this.directoryIndex.delete(ws.directory);
      }
    }
  }

  private evictLRU(): void {
    let oldest: { id: string; time: number } | undefined;
    for (const [id, ws] of this.workspaces) {
      const time = ws.lastAccessedAt.getTime();
      if (!oldest || time < oldest.time) {
        oldest = { id, time };
      }
    }
    if (oldest) {
      const ws = this.workspaces.get(oldest.id);
      if (ws) {
        const provider = this.providers.get(ws.providerName);
        provider?.stopWorkspace(oldest.id).catch(() => {});
        this.workspaces.delete(oldest.id);
        this.directoryIndex.delete(ws.directory);
      }
    }
  }

  /**
   * Graceful shutdown — stop all workspaces and clear timers.
   */
  async shutdown(): Promise<void> {
    if (this.ttlInterval) {
      clearInterval(this.ttlInterval);
      this.ttlInterval = undefined;
    }
    const stops: Promise<void>[] = [];
    for (const [id, ws] of this.workspaces) {
      const provider = this.providers.get(ws.providerName);
      if (provider) {
        stops.push(provider.stopWorkspace(id).catch(() => {}));
      }
    }
    await Promise.all(stops);
    this.workspaces.clear();
    this.directoryIndex.clear();
  }
}
