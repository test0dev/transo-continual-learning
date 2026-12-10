/** Lazy workspace audit queries and memory snapshots with stale-response retirement and scoped invalidation. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type {
  LearningAuditCursor, LearningAuditItem, LearningAuditPage, LearningAuditRun,
  LearningAuditSource, LearningMemorySnapshot, LearningMemorySnapshotRequest,
} from '../types.ts'

/** Loaded source fragments for a single persisted memory receipt. */
export interface AuditSourcesState {
  readonly loading: boolean
  readonly error: boolean
  readonly items: readonly LearningAuditSource[]
}

/** Loaded AGENTS.local.md managed memory snapshot for one workspace. */
export interface MemorySnapshotState {
  readonly loading: boolean
  readonly error: boolean
  readonly data?: LearningMemorySnapshot
}

/** One workspace's audit history, grouped runs, memory snapshot, and selected source fragments. */
export interface AuditWorkspaceState {
  readonly loading: boolean
  readonly error: boolean
  readonly items: readonly LearningAuditItem[]
  readonly runs?: readonly LearningAuditRun[]
  readonly nextCursor?: LearningAuditCursor
  readonly sources: Readonly<Record<string, AuditSourcesState>>
  readonly memory?: MemorySnapshotState
}

/** Open workspace histories, keyed by workspace identity. */
export type AuditSnapshot = Readonly<Record<string, AuditWorkspaceState>>

/** Queries and invalidations owned by the mounted plugin. */
export interface AuditDependencies {
  readonly audit: (request: { workspaceId: WorkspaceId; cursor?: LearningAuditCursor }) => Promise<LearningAuditPage>
  readonly auditSources: (request: { workspaceId: WorkspaceId; sessionId: LearningAuditItem['sessionId']; seq: LearningAuditItem['seq'] }) => Promise<LearningAuditSource[]>
  readonly memorySnapshot?: (request: LearningMemorySnapshotRequest) => Promise<LearningMemorySnapshot>
}

/** UI actions on workspace audit logs and memory snapshots. */
export interface AuditActions {
  readonly open: (workspaceId: WorkspaceId) => Promise<void>
  readonly close: (workspaceId: WorkspaceId) => void
  readonly loadMore: (workspaceId: WorkspaceId) => Promise<void>
  readonly retry: (workspaceId: WorkspaceId) => Promise<void>
  readonly showSources: (workspaceId: WorkspaceId, item: LearningAuditItem) => Promise<void>
  readonly hideSources: (workspaceId: WorkspaceId, item: LearningAuditItem) => void
  readonly loadMemory?: (workspaceId: WorkspaceId) => Promise<void>
}

/**
 * Create one lazy audit source for this mounted plugin lifetime.
 * @param deps - authoritative reads and host change notifications.
 * @returns observable histories and user actions.
 */
export function createAuditSource(deps: AuditDependencies): {
  source: HostObservable<AuditSnapshot>
  actions: AuditActions
  invalidate: () => void
} {
  let snapshot: AuditSnapshot = {}
  const listeners = new Set<() => void>()
  const versions = new Map<string, number>()
  let generation = 0
  const version = (key: string): number => { const next = ++generation; versions.set(key, next); return next }
  const publish = (workspaceId: WorkspaceId, row: AuditWorkspaceState): void => {
    snapshot = { ...snapshot, [workspaceId]: row }
    for (const listener of listeners) listener()
  }
  const receiptKey = (item: LearningAuditItem): string => `${item.sessionId}:${item.seq}`

  const readMemory = async (workspaceId: WorkspaceId): Promise<void> => {
    if (deps.memorySnapshot === undefined) return
    const key = `${workspaceId}:memory`
    const current = version(key)
    const before = snapshot[workspaceId] ?? { items: [], sources: {}, loading: false, error: false }
    publish(workspaceId, {
      ...before,
      memory: { loading: true, error: false, ...before.memory?.data === undefined ? {} : { data: before.memory.data } },
    })
    try {
      const data = await deps.memorySnapshot({ workspaceId })
      const latest = snapshot[workspaceId]
      if (versions.get(key) !== current || latest === undefined) return
      publish(workspaceId, { ...latest, memory: { loading: false, error: false, data } })
    } catch (error: unknown) {
      const latest = snapshot[workspaceId]
      if (versions.get(key) !== current || latest === undefined) return
      const denied = typeof error === 'object' && error !== null && 'code' in error
        && ['remote-access/denied', 'workspace/not-found', 'session/not-found'].includes(String(error.code))
      publish(workspaceId, {
        ...latest,
        memory: denied
          ? { loading: false, error: true }
          : { loading: false, error: true, ...latest.memory?.data === undefined ? {} : { data: latest.memory.data } },
      })
    }
  }

  const read = async (workspaceId: WorkspaceId, cursor?: LearningAuditCursor): Promise<void> => {
    const key = String(workspaceId)
    const current = version(key)
    if (cursor === undefined) version(`${workspaceId}:sources`)
    const before = snapshot[workspaceId] ?? { items: [], sources: {}, loading: false, error: false }
    publish(workspaceId, cursor === undefined
      ? {
          items: before.items,
          ...before.runs === undefined ? {} : { runs: before.runs },
          ...before.memory === undefined ? {} : { memory: before.memory },
          sources: {},
          loading: true,
          error: false,
        }
      : { ...before, loading: true, error: false })
    try {
      const page = await deps.audit({ workspaceId, ...cursor === undefined ? {} : { cursor } })
      const latest = snapshot[workspaceId]
      if (versions.get(key) !== current || latest === undefined) return
      const known = new Set(before.items.map(receiptKey))
      const items = cursor === undefined ? page.items : [...before.items, ...page.items.filter(item => !known.has(receiptKey(item)))]
      const runs = cursor === undefined
        ? page.runs
        : page.runs === undefined
          ? latest.runs
          : (() => {
              const previous = latest.runs ?? []
              const knownRuns = new Set(previous.map(run => String(run.runId)))
              return [...previous, ...page.runs.filter(run => !knownRuns.has(String(run.runId)))]
            })()
      publish(workspaceId, {
        items,
        ...runs === undefined ? {} : { runs },
        ...latest.memory === undefined ? {} : { memory: latest.memory },
        sources: latest.sources,
        loading: false,
        error: false,
        ...page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor },
      })
    } catch (error: unknown) {
      // A failed page keeps its already loaded entries available for retry.
      const latest = snapshot[workspaceId]
      if (versions.get(key) === current && latest !== undefined) {
        const denied = typeof error === 'object' && error !== null && 'code' in error
          && ['remote-access/denied', 'workspace/not-found', 'session/not-found'].includes(String(error.code))
        if (denied) version(`${workspaceId}:sources`)
        publish(workspaceId, denied
          ? { items: [], sources: {}, loading: false, error: true }
          : { ...latest, loading: false, error: true })
      }
    }
  }

  const invalidate = (): void => {
    for (const identity of Object.keys(snapshot)) {
      const workspaceId = identity as WorkspaceId
      const hadMemory = snapshot[workspaceId]?.memory !== undefined
      publish(workspaceId, { items: [], sources: {}, loading: false, error: false })
      void read(workspaceId)
      if (hadMemory) void readMemory(workspaceId)
    }
  }

  const actions: AuditActions = {
    open: workspaceId => read(workspaceId),
    close: (workspaceId) => {
      version(String(workspaceId))
      version(`${workspaceId}:memory`)
      const { [workspaceId]: _removed, ...next } = snapshot
      snapshot = next
      for (const listener of listeners) listener()
    },
    loadMore: async (workspaceId) => {
      const row = snapshot[workspaceId]
      if (row === undefined || row.loading || row.nextCursor === undefined) return
      await read(workspaceId, row.nextCursor)
    },
    retry: async (workspaceId) => {
      const row = snapshot[workspaceId]
      if (row === undefined || row.loading) return
      await read(workspaceId, row.nextCursor)
    },
    loadMemory: workspaceId => readMemory(workspaceId),
    showSources: async (workspaceId, item) => {
      const row = snapshot[workspaceId]
      if (row === undefined) return
      const key = receiptKey(item)
      const queryKey = `${workspaceId}:${key}`
      const current = version(queryKey)
      const workspaceVersion = versions.get(`${workspaceId}:sources`)
      publish(workspaceId, { ...row, sources: { ...row.sources, [key]: { items: [], loading: true, error: false } } })
      try {
        const items = await deps.auditSources({ workspaceId, sessionId: item.sessionId, seq: item.seq })
        const latest = snapshot[workspaceId]
        if (versions.get(queryKey) !== current || versions.get(`${workspaceId}:sources`) !== workspaceVersion || latest === undefined) return
        publish(workspaceId, { ...latest, sources: { ...latest.sources, [key]: { items, loading: false, error: false } } })
      } catch (_error: unknown) {
        // Source failures are local to the expanded receipt and remain retryable.
        const latest = snapshot[workspaceId]
        if (versions.get(queryKey) !== current || versions.get(`${workspaceId}:sources`) !== workspaceVersion || latest === undefined) return
        publish(workspaceId, { ...latest, sources: { ...latest.sources, [key]: { items: [], loading: false, error: true } } })
      }
    },
    hideSources: (workspaceId, item) => {
      const row = snapshot[workspaceId]
      if (row === undefined) return
      const key = receiptKey(item)
      version(`${workspaceId}:${key}`)
      const { [key]: _removed, ...sources } = row.sources
      publish(workspaceId, { ...row, sources })
    },
  }

  return {
    actions,
    invalidate,
    source: {
      getSnapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
          if (listeners.size === 0) {
            snapshot = {}
            versions.clear()
          }
        }
      },
    },
  }
}
