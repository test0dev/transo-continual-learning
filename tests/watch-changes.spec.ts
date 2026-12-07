/** Plugin-owned catalog notifications attach before readiness and release on abort. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished } from 'vitest'
import ContinualLearning from '../src/index.ts'

it('coalesces unread changes and releases its listener when the stream is aborted', async () => {
  const ctx = new Context()
  const service = new ContinualLearning(ctx, {
    minTurns: 10, minMinutes: 120, maxInputBytes: 65_536, maxOutputTokens: 2048, timeoutMs: 60_000,
  })
  const lifetime = new AbortController()
  const stream = service.watchChanges(lifetime.signal)[Symbol.asyncIterator]()
  onTestFinished(async () => { lifetime.abort(); await stream.return?.(); await ctx.fiber.dispose() })
  expect(await stream.next()).toEqual({ done: false, value: 'changed' })
  ctx.emit('continualLearning/changed')
  ctx.emit('continualLearning/changed')
  expect(await stream.next()).toEqual({ done: false, value: 'changed' })
  const pending = stream.next()
  lifetime.abort()
  expect(await pending).toEqual({ done: true, value: undefined })
  ctx.emit('continualLearning/changed')
  expect(await stream.next()).toEqual({ done: true, value: undefined })
})
