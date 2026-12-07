import { describe, expect, it, vi } from 'vitest'
import { createLearningSource } from '../src/client/source.ts'
import type { LearningWorkspace } from '../src/types.ts'

const response = (workspaces: LearningWorkspace[] = []) => ({ ok: true as const, value: { workspaces } })

describe('learning catalog lifecycle', () => {
  it('retires an earlier read after a change notification starts a new read', async () => {
    let completeFirst: (value: ReturnType<typeof response>) => void = () => {}
    let changed = () => {}
    const catalog = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { completeFirst = resolve }))
      .mockResolvedValue(response())
    const source = createLearningSource({
      catalog, update: vi.fn(),
      subscribeChanged: (listener) => { changed = listener; return () => {} },
      subscribeReset: () => () => {},
    })
    const dispose = source.source.subscribe(() => {})
    changed()
    await Promise.resolve()
    expect(source.source.getSnapshot().error).toBe(false)
    completeFirst({ ok: true, value: { workspaces: [{} as LearningWorkspace] } })
    await Promise.resolve()
    expect(source.source.getSnapshot().workspaces).toEqual([])
    dispose()
  })

  it('retains rows when a refreshed query fails', async () => {
    const row = { workspaceId: 'one' } as LearningWorkspace
    const catalog = vi.fn().mockResolvedValueOnce(response([row])).mockRejectedValueOnce(new Error('offline'))
    const source = createLearningSource({ catalog, update: vi.fn(), subscribeChanged: () => () => {}, subscribeReset: () => () => {} })
    await source.refresh()
    await source.refresh()
    expect(source.source.getSnapshot()).toMatchObject({ workspaces: [row], error: true, loading: false })
  })
})
