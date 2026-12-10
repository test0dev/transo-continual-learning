import { describe, expect, it, vi } from 'vitest'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import type { LearningAuditItem, LearningAuditPage, LearningRunId } from '../src/types.ts'
import { createAuditSource } from '../src/client/audit-source.ts'

const workspace = 'reading' as WorkspaceId
const item = (seq: number): LearningAuditItem => ({
  sessionId: 'chat' as SessionId, seq: seq as SessionSeq, time: seq, runId: 'run' as LearningRunId,
  type: 'user_preference', text: `preference ${seq}`, generatedBy: { provider: 'provider', model: 'model' },
})

function fixture() {
  const audit = vi.fn<(request: { workspaceId: WorkspaceId }) => Promise<LearningAuditPage>>(
    async () => ({ items: [item(3)], nextCursor: item(3) }),
  )
  const sources = vi.fn(async () => [{ available: true, title: 'Preferences', seq: 2 as SessionSeq, text: 'Use English terms' }])
  const source = createAuditSource({
    audit, auditSources: sources,
  })
  const dispose = source.source.subscribe(() => {})
  return { ...source, audit, sources, changed: source.invalidate, reset: source.invalidate, dispose }
}

describe('lazy audit histories', () => {
  it('reads only opened workspaces and selected sources, then pages without duplicates', async () => {
    const view = fixture()
    expect(view.audit).not.toHaveBeenCalled()
    expect(view.sources).not.toHaveBeenCalled()
    await view.actions.open(workspace)
    expect(view.audit).toHaveBeenCalledExactlyOnceWith({ workspaceId: workspace })
    view.audit.mockResolvedValueOnce({ items: [item(3), item(2)] })
    await view.actions.loadMore(workspace)
    expect(view.source.getSnapshot()[workspace]?.items.map(row => row.seq)).toEqual([3, 2])
    await view.actions.showSources(workspace, item(2))
    expect(view.sources).toHaveBeenCalledExactlyOnceWith({ workspaceId: workspace, sessionId: 'chat', seq: 2 })
    expect(view.source.getSnapshot()[workspace]?.sources['chat:2']?.items[0]?.text).toBe('Use English terms')
    view.dispose()
  })

  it('retires closed histories and source reads after host invalidation', async () => {
    const view = fixture()
    let complete!: (page: LearningAuditPage) => void
    view.audit.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve }))
    const pending = view.actions.open(workspace)
    view.actions.close(workspace)
    complete({ items: [item(1)] })
    await pending
    expect(view.source.getSnapshot()).toEqual({})
    await view.actions.open(workspace)
    let finishSource!: (value: Awaited<ReturnType<typeof view.sources>>) => void
    view.sources.mockImplementationOnce(() => new Promise((resolve) => { finishSource = resolve }))
    const sourcePending = view.actions.showSources(workspace, item(3))
    view.reset()
    finishSource([{ available: true, title: 'Old host', seq: 2 as SessionSeq, text: 'private old text' }])
    await sourcePending
    expect(view.source.getSnapshot()[workspace]?.sources).toEqual({})
    view.dispose()
  })

  it('keeps a pending source read valid when loading an older history page', async () => {
    const view = fixture()
    await view.actions.open(workspace)
    let finishSource!: (value: Awaited<ReturnType<typeof view.sources>>) => void
    view.sources.mockImplementationOnce(() => new Promise((resolve) => { finishSource = resolve }))
    const sourcePending = view.actions.showSources(workspace, item(3))
    view.audit.mockResolvedValueOnce({ items: [item(2)] })
    await view.actions.loadMore(workspace)
    finishSource([{ available: true, title: 'Preferences', seq: 2 as SessionSeq, text: 'Source while paging' }])
    await sourcePending
    expect(view.source.getSnapshot()[workspace]?.sources['chat:3']).toMatchObject({
      loading: false, items: [{ text: 'Source while paging' }],
    })
    view.dispose()
  })

  it('clears prior receipt content after the workspace becomes inaccessible', async () => {
    const view = fixture()
    await view.actions.open(workspace)
    let finishSource!: (value: Awaited<ReturnType<typeof view.sources>>) => void
    view.sources.mockImplementationOnce(() => new Promise((resolve) => { finishSource = resolve }))
    const pendingSource = view.actions.showSources(workspace, item(3))
    view.audit.mockRejectedValueOnce({ code: 'remote-access/denied' })
    await view.actions.loadMore(workspace)
    finishSource([{ available: true, title: 'Old workspace', seq: 2 as SessionSeq, text: 'Old source text' }])
    await pendingSource
    expect(view.source.getSnapshot()[workspace]).toMatchObject({ error: true, items: [], sources: {} })
    view.dispose()
  })

  it('keeps loaded pages retryable and refreshes only open histories on changes', async () => {
    const view = fixture()
    await view.actions.open(workspace)
    view.audit.mockRejectedValueOnce(new Error('offline'))
    await view.actions.loadMore(workspace)
    expect(view.source.getSnapshot()[workspace]).toMatchObject({ error: true, items: [item(3)] })
    view.audit.mockResolvedValueOnce({ items: [item(2)] })
    await view.actions.retry(workspace)
    expect(view.source.getSnapshot()[workspace]?.items).toEqual([item(3), item(2)])
    view.audit.mockResolvedValueOnce({ items: [item(4)] })
    view.changed()
    await Promise.resolve()
    expect(view.source.getSnapshot()[workspace]?.items).toEqual([item(4)])
    view.actions.close(workspace)
    const count = view.audit.mock.calls.length
    view.changed()
    expect(view.audit).toHaveBeenCalledTimes(count)
    view.dispose()
  })

  it('loads and refreshes workspace memory snapshots when requested', async () => {
    const audit = vi.fn(async (): Promise<LearningAuditPage> => ({ items: [item(1)], runs: [] }))
    const auditSources = vi.fn(async () => [])
    const memorySnapshot = vi.fn(async () => ({
      preferences: ['Use pnpm'],
      facts: ['Output in lib/index.js'],
      rawMarkdown: '<!-- continual-learning:begin -->\n<!-- continual-learning:end -->',
      exists: true,
    }))
    const view = createAuditSource({ audit, auditSources, memorySnapshot })
    const dispose = view.source.subscribe(() => {})
    await view.actions.loadMemory?.(workspace)
    expect(memorySnapshot).toHaveBeenCalledExactlyOnceWith({ workspaceId: workspace })
    expect(view.source.getSnapshot()[workspace]?.memory).toMatchObject({
      loading: false,
      error: false,
      data: { preferences: ['Use pnpm'], facts: ['Output in lib/index.js'], exists: true },
    })
    memorySnapshot.mockRejectedValueOnce(new Error('fs error'))
    await view.actions.loadMemory?.(workspace)
    expect(view.source.getSnapshot()[workspace]?.memory).toMatchObject({
      loading: false,
      error: true,
      data: { preferences: ['Use pnpm'] },
    })
    memorySnapshot.mockRejectedValueOnce({ code: 'remote-access/denied' })
    await view.actions.loadMemory?.(workspace)
    expect(view.source.getSnapshot()[workspace]?.memory).toEqual({
      loading: false,
      error: true,
    })
    dispose()
  })

  it('merges paginated runs across loadMore without duplicating run ids', async () => {
    const run = (id: string) => ({
      runId: id as LearningRunId, startedAt: 1, finishedAt: 2, outcome: 'unchanged' as const,
      turnsReviewed: 2, minTurns: 10, minMinutes: 120, addedPreferences: 0, addedFacts: 0, items: [],
    })
    const audit = vi.fn<(request: { workspaceId: WorkspaceId }) => Promise<LearningAuditPage>>()
      .mockResolvedValueOnce({ items: [], runs: [run('run-2')], nextCursor: item(2) })
      .mockResolvedValueOnce({ items: [], runs: [run('run-2'), run('run-1')] })
    const view = createAuditSource({ audit, auditSources: vi.fn(async () => []) })
    const dispose = view.source.subscribe(() => {})
    await view.actions.open(workspace)
    await view.actions.loadMore(workspace)
    expect(view.source.getSnapshot()[workspace]?.runs?.map(entry => entry.runId)).toEqual(['run-2', 'run-1'])
    dispose()
  })
})
