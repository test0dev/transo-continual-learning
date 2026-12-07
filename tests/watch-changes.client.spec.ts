/** Change observers stop the real reconnecting stream before accepting late frames. */
import { expect, it, onTestFinished, vi } from 'vitest'
import { RemoteStream } from '@deepseek-ai/dsh-api-gateway/client'
import { watchLearningChanges } from '../src/client/watch-changes.ts'

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

it('refreshes on readiness and cancels to quiescence without accepting late changes', async () => {
  const opened = deferred()
  const finished = deferred()
  const changed = vi.fn(opened.resolve)
  const report = vi.fn()
  const connection = {
    generation: {
      getSnapshot: () => ({ id: 1, host: { home: '/fixture' } }),
      subscribe: () => () => {},
    },
  }
  const remote: Parameters<typeof watchLearningChanges>[0] = {
    $stream: options => new RemoteStream(connection, options),
    continualLearning: {
      catalog: vi.fn(), update: vi.fn(),
      watchChanges: (signal: AbortSignal = new AbortController().signal) => ({
        [Symbol.asyncIterator]: async function* () {
          try {
            const aborted = new Promise<void>((resolve) => {
              signal.addEventListener('abort', () => { resolve() }, { once: true })
            })
            yield 'changed' as const
            await aborted
            yield 'changed' as const
          } finally { finished.resolve() }
        },
        send: () => undefined, end: () => undefined, dispose: () => undefined,
      }),
    },
  }
  const stop = watchLearningChanges(remote, changed, report)
  onTestFinished(async () => { stop(); await finished.promise })
  await opened.promise
  stop()
  await finished.promise
  expect(changed).toHaveBeenCalledOnce()
  expect(report).not.toHaveBeenCalled()
})
