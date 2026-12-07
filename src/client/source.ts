/** Observable learning catalog with authoritative refresh after writes. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import type { LearningWorkspace, LearningUpdate } from '../types.ts'

/** Query state shared by the mounted workspace panel. */
export interface LearningSnapshot {
  readonly workspaces: readonly LearningWorkspace[]
  readonly loading: boolean
  readonly error: boolean
}

/** Remote calls and lifecycle-scoped invalidations. */
export interface LearningDependencies {
  readonly catalog: () => Promise<RemoteResult<{ workspaces: LearningWorkspace[] }>>
  readonly update: (request: LearningUpdate) => Promise<RemoteResult<LearningWorkspace>>
  readonly subscribeChanged: (listener: () => void) => () => void
  readonly subscribeReset: (listener: () => void) => () => void
}

/**
 * Create a catalog that retires stale reads and subscribes only while mounted.
 * @param deps - remote reads, writes, and change notifications.
 * @returns framework observable and acknowledged-write callbacks.
 */
export function createLearningSource(deps: LearningDependencies): {
  source: HostObservable<LearningSnapshot>
  refresh: () => Promise<void>
  update: (request: LearningUpdate) => Promise<boolean>
} {
  let snapshot: LearningSnapshot = { workspaces: [], loading: true, error: false }
  const listeners = new Set<() => void>()
  let epoch = 0
  let disposers: (() => void)[] = []
  const publish = (next: LearningSnapshot): void => {
    snapshot = next
    for (const listener of listeners) listener()
  }
  const refresh = async (): Promise<void> => {
    const current = ++epoch
    publish({ ...snapshot, loading: true, error: false })
    try {
      const result = await deps.catalog()
      if (current !== epoch) return
      publish(result.ok
        ? { workspaces: result.value.workspaces, loading: false, error: false }
        : { ...snapshot, loading: false, error: true })
    } catch (_error: unknown) {
      // A disconnected transport retains the last successful catalog for retry.
      if (current === epoch) publish({ ...snapshot, loading: false, error: true })
    }
  }
  const invalidate = (): void => { void refresh() }
  return {
    source: {
      getSnapshot: () => snapshot,
      subscribe: (listener) => {
        listeners.add(listener)
        if (listeners.size === 1) {
          disposers = [deps.subscribeChanged(invalidate), deps.subscribeReset(invalidate)]
          invalidate()
        }
        return () => {
          listeners.delete(listener)
          if (listeners.size === 0) {
            epoch++
            for (const dispose of disposers) dispose()
            disposers = []
          }
        }
      },
    },
    refresh,
    update: async (request) => {
      let result: RemoteResult<LearningWorkspace>
      try {
        result = await deps.update(request)
      } catch (_error: unknown) {
        // A rejected write has no confirmed durable outcome; keep the draft.
        return false
      }
      if (!result.ok) {
        await refresh()
        return false
      }
      epoch++
      const workspaces = snapshot.workspaces.map(workspace => (
        workspace.workspaceId === result.value.workspaceId ? result.value : workspace
      ))
      publish({ ...snapshot, workspaces })
      await refresh()
      return true
    },
  }
}
