/** Host service for workspace-scoped continual learning and its automation controls. */
import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-api-remote-access'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { installEngine, LearningConfigError, type LearningEngine } from './engine.ts'
import { learn, type LearnConfig } from './learn.ts'
import { readLearningAudit, readLearningAuditSources, readLearningMemorySnapshot } from './audit.ts'
import type {
  LearningAuditPage, LearningAuditRequest, LearningAuditSource, LearningAuditSourceRequest,
  LearningMemorySnapshot, LearningMemorySnapshotRequest, LearningUpdate, LearningWorkspace,
} from './types.ts'

export type { LearningUpdate, LearningWorkspace } from './types.ts'

/** Initial workspace cadence and limits for each auxiliary model call. */
export interface Config extends LearnConfig {
  /** Successful user turns required before learning can start. */
  minTurns: number
  /** Minimum minutes between successful learning runs within a workspace. */
  minMinutes: number
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    continualLearning: ContinualLearning
  }
}

/** Manages the learning worker and access to the automation page's workspace settings. */
export default class ContinualLearning extends TypertRemoteService {
  static inject = ['workspaceRegistry', 'sessions', 'sessionQuery', 'storageDomain', 'fs', 'sandboxPolicy', 'llm', 'remoteAccess']

  static Config: z<Config> = z.object({
    minTurns: z.natural().min(1).default(10),
    minMinutes: z.natural().min(1).default(120),
    maxInputBytes: z.natural().min(4096).default(65_536),
    maxOutputTokens: z.natural().min(1).default(2048),
    timeoutMs: z.natural().min(1).default(60_000),
  })

  private engine!: LearningEngine

  /**
   * @param ctx - host services.
   * @param config - validated cadence and model limits.
   */
  constructor(ctx: Context, private readonly config: Config) {
    super(ctx, 'continualLearning')
  }

  protected async [Service.init](): Promise<void> {
    const changed = (): void => { this.ctx.emit('continualLearning/changed') }
    this.engine = await installEngine(this.ctx, {
      minTurns: this.config.minTurns, minMinutes: this.config.minMinutes,
    }, request => learn(this.ctx, request, this.config), changed)
    this.ctx.effect(() => () => this.engine.dispose(), 'continualLearning: worker')
    this.ctx.on('domain/changed', (change) => {
      if (change.domain === 'workspace') changed()
    })
  }

  /**
   * List continual-learning settings and progress for the caller’s workspaces.
   * @returns settings and progress for workspaces visible to the caller.
   */
  @Remote('catalog')
  async catalog(): Promise<{ workspaces: LearningWorkspace[] }> {
    const rows = await this.engine.list()
    return { workspaces: rows.filter(row => this.ctx.remoteAccess.allows({ kind: 'workspace', id: row.workspaceId })) }
  }

  /**
   * Page through committed memory additions from readable chats in one workspace.
   * @param request - workspace and optional exclusive newest-first cursor.
   * @returns up to twenty audit receipts and an older-page cursor.
   */
  @Remote('audit')
  async audit(request: LearningAuditRequest): Promise<LearningAuditPage> {
    return readLearningAudit(this.ctx, request)
  }

  /**
   * Read the cited user messages of one visible memory addition.
   * @param request - workspace and the selected receipt's session/event address.
   * @returns bounded redacted excerpts, with unavailable sources carrying no identity.
   */
  @Remote('auditSources')
  async auditSources(request: LearningAuditSourceRequest): Promise<LearningAuditSource[]> {
    return readLearningAuditSources(this.ctx, request)
  }

  /**
   * Read the current managed continual-learning memory block from AGENTS.local.md.
   * @param request - workspace identity.
   * @returns active preferences, workspace facts, and raw managed Markdown block.
   */
  @Remote('memorySnapshot')
  async memorySnapshot(request: LearningMemorySnapshotRequest): Promise<LearningMemorySnapshot> {
    return readLearningMemorySnapshot(this.ctx, request, this.config.maxInputBytes)
  }

  /**
   * Notify an observer once attached and whenever workspace learning changes.
   * Coalesces unread notifications. Aborting releases the event subscription.
   * @param signal - caller-owned stream lifetime.
   * @returns initial readiness followed by catalog invalidations.
   */
  @Remote({ mode: 'stream' })
  async *watchChanges(signal: AbortSignal): AsyncIterable<'changed'> {
    let dirty = true
    let wake: (() => void) | undefined
    const stop = this.ctx.on('continualLearning/changed', () => { dirty = true; wake?.() })
    const abort = (): void => { wake?.() }
    signal.addEventListener('abort', abort, { once: true })
    try {
      while (!signal.aborted) {
        if (dirty) { dirty = false; yield 'changed'; continue }
        await new Promise<void>((resolve) => { wake = resolve })
      }
    } finally {
      stop()
      signal.removeEventListener('abort', abort)
    }
  }

  /**
   * Apply one switch or cadence change to its observed configuration revision.
   * @param request - workspace, last observed configuration revision, and fields to change.
   * @returns the saved workspace settings and current progress.
   */
  @Remote('update')
  async update(request: LearningUpdate): Promise<LearningWorkspace> {
    if (!this.ctx.remoteAccess.allows({ kind: 'workspace', id: request.workspaceId })) {
      throw new RemoteError('workspace/not-found', 'Unknown workspace', { workspaceId: request.workspaceId })
    }
    if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 0
      || [request.minTurns, request.minMinutes].some(n => n !== undefined && (!Number.isSafeInteger(n) || n < 1))
      || (request.enabled === undefined && request.minTurns === undefined && request.minMinutes === undefined)) {
      throw new RemoteError('gateway/bad-request', 'Expected a positive integer cadence or a switch change.', {})
    }
    try {
      return await this.engine.update(request)
    } catch (error) {
      if (!(error instanceof LearningConfigError)) throw error
      if (error.code === 'not-found') throw new RemoteError('workspace/not-found', 'Unknown workspace', { workspaceId: request.workspaceId })
      throw new RemoteError('continual-learning/conflict', 'The workspace configuration changed.', {})
    }
  }
}
