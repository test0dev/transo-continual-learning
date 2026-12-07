/** Observer-owned learning invalidations over the plugin's own Remote stream. */
import type { ClientRemote } from '@deepseek-ai/dsh-api-remotes/client'

/**
 * Observe catalog changes until the mounted panel releases its subscription.
 * @param remote - reconnecting Remote stream owner and generated learning methods.
 * @param changed - refresh the visible catalog after subscription and each change.
 * @param report - diagnostic sink for stream and disposal failures.
 * @returns synchronous cancellation that suppresses late notifications.
 */
export function watchLearningChanges(
  remote: Pick<ClientRemote, '$stream' | 'continualLearning'>,
  changed: () => void,
  report: (error: unknown) => void,
): () => void {
  const lifetime = { stopped: false }
  const stream = remote.$stream<'changed'>({
    name: 'continual-learning changes',
    open: signal => remote.continualLearning.watchChanges(signal),
    ended: () => new Error('continual-learning change stream ended'),
  })
  void (async () => {
    try {
      for await (const frame of stream) {
        if (lifetime.stopped) return
        frame.accept()
        changed()
      }
    } catch (error: unknown) {
      if (!lifetime.stopped) report(error)
    }
  })()
  return () => {
    lifetime.stopped = true
    void stream.dispose().catch(report)
  }
}
