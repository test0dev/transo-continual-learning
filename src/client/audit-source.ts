/** Lazy workspace audit queries with stale-response retirement and scoped invalidation. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { LearningAuditCursor, LearningAuditItem, LearningAuditPage, LearningAuditSource } from '../types.ts'

/** Loaded source fragments for a single persisted memory receipt. */
export interface AuditSourcesState {
  readonly loading: boolean
  readonly error: boolean
  readonly items: readonly LearningAuditSource[]
}

/** One expanded workspace's audit history and selected source fragments. */
export interface AuditWorkspaceState {
  readonly loading: boolean
  readonly error: boolean
  readonly items: readonly LearningAuditItem[]
  readonly nextCursor?: LearningAuditCursor
  readonly sources: Readonly<Record<string, AuditSourcesState>>
}

/** Open workspace histories, keyed by workspace identity. */
export type AuditSnapshot = Readonly<Record<string, AuditWorkspaceState>>

/** Queries and invalidations owned by the mounted plugin. */
export interface AuditDependencies {
  readonly audit: (request: { workspaceId: WorkspaceId; cursor?: LearningAuditCursor }) => Promise<LearningAuditPage>
  readonly auditSources: (request: { workspaceId: WorkspaceId; sessionId: LearningAuditItem['sessionId']; seq: LearningAuditItem['seq'] }) => Promise<LearningAuditSource[]>
}

/** UI actions on the currently open histories. */
export interface AuditActions {
  readonly open: (workspaceId: WorkspaceId) => Promise<void>
  readonly close: (workspaceId: WorkspaceId) => void
  readonly loadMore: (workspaceId: WorkspaceId) => Promise<void>
  readonly retry: (workspaceId: WorkspaceId) => Promise<void>
  readonly showSources: (workspaceId: WorkspaceId, item: LearningAuditItem) => Promise<void>
  readonly hideSources: (workspaceId: WorkspaceId, item: LearningAuditItem) => void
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
  const read = async (workspaceId: WorkspaceId, cursor?: LearningAuditCursor): Promise<void> => {
    const key = String(workspaceId)
    const current = version(key)
    if (cursor === undefined) version(`${workspaceId}:sources`)
    const before = snapshot[workspaceId] ?? { items: [], sources: {}, loading: false, error: false }
    publish(workspaceId, cursor === undefined
      ? { items: before.items, sources: {}, loading: true, error: false }
      : { ...before, loading: true, error: false })
    try {
      const page = await deps.audit({ workspaceId, ...cursor === undefined ? {} : { cursor } })
      const latest = snapshot[workspaceId]
      if (versions.get(key) !== current || latest === undefined) return
      const known = new Set(before.items.map(receiptKey))
      const items = cursor === undefined ? page.items : [...before.items, ...page.items.filter(item => !known.has(receiptKey(item)))]
      publish(workspaceId, {
        items, sources: latest.sources, loading: false, error: false,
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
      publish(workspaceId, { items: [], sources: {}, loading: false, error: false })
      void read(workspaceId)
    }
  }
  const actions: AuditActions = {
    open: workspaceId => read(workspaceId),
    close: (workspaceId) => {
      version(String(workspaceId))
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
