import { readLearningRecord } from '../src/records.ts'
/** Cadence, user-only extraction, workspace isolation and durable recovery. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SessionStore, { SessionId, type Session, type SessionEvent } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import Storage from '@deepseek-ai/dsh-storage'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import { WorkspaceId, type WorkspaceRegistry, type Workspace } from '@deepseek-ai/dsh-workspace'
import type { SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import { MemoryMediaPool, MemoryStorageBackend } from '../../../storage/storage-domain/tests/helpers/memory-backend.ts'
import { installEngine } from '../src/engine.ts'
import type { LearningEngine } from '../src/engine.ts'
import type { LearnRequest, LearnResult } from '../src/learn.ts'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); vi.restoreAllMocks() })

async function harness(
  pool = new MemoryMediaPool(),
  learn = vi.fn(async (_request: LearnRequest) => ({ changed: true, addedPreferences: 1, addedFacts: 0 })),
  seeds: readonly SessionEvent[] = [],
) {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(Storage)
  ctx.storage.backend.register('memory', new MemoryStorageBackend(pool))
  ctx.provide('storageDomain', new DomainFacility(ctx, { backend: 'memory' }))
  const one = ctx.sessions.create(SessionId('one'), { seed: seeds })
  const two = ctx.sessions.create(SessionId('two'))
  const other = ctx.sessions.create(SessionId('other'))
  const workspaces: Workspace[] = [
    { id: WorkspaceId('first'), title: 'User workspace', path: '/user/project', createdAt: new Date(0).toISOString(), sessionIds: [one.id, two.id] },
    { id: WorkspaceId('second'), title: 'Other workspace', path: '/user/other', createdAt: new Date(0).toISOString(), sessionIds: [other.id] },
  ].map(record => ({
    ...record, updatedAt: record.createdAt,
    setTitle: async () => {}, attachSession: async () => {},
    insertSessionBefore: async () => {}, detachSession: async () => {},
    status: async () => 'ok' as const,
  }))
  const registry: Pick<WorkspaceRegistry, 'archivedSessionIds' | 'list' | 'get'> = {
    archivedSessionIds: [], list: () => workspaces,
    get: (id: WorkspaceId) => workspaces.find(workspace => workspace.id === id),
  }
  ctx.provide('workspaceRegistry', registry as WorkspaceRegistry)
  const query: Pick<SessionQueryEngine, 'readEvent' | 'listSessions' | 'readSession'> = { readEvent: async ({ sessionId, seq }: { sessionId: SessionId; seq: number }) => {
    const session = ctx.sessions.get(sessionId)!
    const target = session.snapshotEvents()[seq]!
    return {
      session: session.header, inheritedEventCount: session.inheritedEventCount,
      target, events: [target], startSeq: target.seq, endSeq: target.seq,
    }
  },
  listSessions: async () => [one, two, other].map(session => ({ header: session.header, live: true, persisted: false })),
  readSession: async (id: SessionId) => {
    const session = ctx.sessions.get(id)!
    return { session: session.header, inheritedEventCount: session.inheritedEventCount, events: [...session.snapshotEvents()] }
  } }
  ctx.provide('sessionQuery', query as SessionQueryEngine)
  const engine = await installEngine(ctx, { minTurns: 2, minMinutes: 1 }, learn, () => {})
  let closed = false
  const close = async () => { if (closed) return; closed = true; await engine.dispose(); await ctx.fiber.dispose() }
  cleanups.push(close)
  return { ctx, engine, learn, one, two, other, close }
}
function turn(session: Session, text: string, automatic = false) {
  const number = session.snapshotEvents().filter(event => event.type === 'turn/end').length + 1
  session.append('turn/start', { turn: number })
  session.append('user/message', createUserMessage({ content: [{ type: 'text', text }], source: automatic ? { kind: 'test-automatic' } as never : { kind: 'user' } }), { surfaceOp: 'append' })
  return session.append('turn/end', { turn: number, reason: { kind: 'completed' } })
}
async function idle(engine: LearningEngine) {
  await new Promise(resolve => setTimeout(resolve, 0))
  await engine.list()
  await new Promise(resolve => setTimeout(resolve, 0))
}

describe('workspace user-message learning', () => {
  it('combines human turns across chats and skips a disabled workspace and synthetic messages', async () => {
    const { engine, learn, one, two, other } = await harness()
    const second = (await engine.list())[1]!
    await engine.update({ workspaceId: second.workspaceId, expectedRevision: second.revision, enabled: false })
    turn(one, 'Keep English terms')
    turn(one, 'Synthetic context', true)
    turn(other, 'Do not learn this disabled input')
    turn(two, 'I prefer English terms')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(1) })
    await idle(engine)
    expect(learn.mock.calls[0]![0].texts).toEqual(['Keep English terms', 'I prefer English terms'])
    expect((await engine.list()).map(row => [row.turns, row.lastResult])).toEqual([[0, 'updated'], [0, undefined]])
  })
  it('keeps corrections in completed-turn order when conversations interleave', async () => {
    const { engine, learn, one, two } = await harness()
    const row = (await engine.list())[0]!
    await engine.update({ workspaceId: row.workspaceId, expectedRevision: row.revision, minTurns: 3 })
    turn(one, 'Use short titles')
    turn(two, 'Prefer descriptive titles')
    turn(one, 'Correction: keep titles under eight words')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledOnce() })
    const request = learn.mock.calls[0]![0]
    expect(request.texts).toEqual(['Use short titles', 'Prefer descriptive titles', 'Correction: keep titles under eight words'])
    expect(request.sources.map(source => source.sessionId)).toEqual([one.id, two.id, one.id])
  })
  it('triggers on either turns OR interval (with at least 1 human turn) and ignores synthetic events', async () => {
    const { engine, learn, one } = await harness()
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(1) }); await idle(engine)
    const firstEnd = one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/end')
    expect(firstEnd).toMatchObject({ data: { triggerReason: 'turns' } })

    // Reaches minTurns again immediately before minMinutes elapses (OR semantics).
    turn(one, 'Third'); turn(one, 'Fourth')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(2) }); await idle(engine)

    // After interval elapses, 0 pending turns or synthetic turns do not trigger.
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000)
    await idle(engine)
    expect(learn).toHaveBeenCalledTimes(2)
    turn(one, 'Timer event', true); await idle(engine)
    expect(learn).toHaveBeenCalledTimes(2)

    // A single human turn after interval elapses triggers with triggerReason: 'interval'.
    turn(one, 'Fifth')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(3) }); await idle(engine)
    const ends = one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/end')
    expect(ends.at(-1)).toMatchObject({ data: { triggerReason: 'interval', turnsAtStart: 1 } })
  })
  it('retains progress on configuration changes and rejects stale config revisions', async () => {
    const { engine, one } = await harness()
    const initial = (await engine.list())[0]!
    turn(one, 'Preference'); await idle(engine)
    const updated = await engine.update({ workspaceId: initial.workspaceId, expectedRevision: initial.revision, minTurns: 3 })
    expect(updated.turns).toBe(1)
    await expect(engine.update({ workspaceId: initial.workspaceId, expectedRevision: initial.revision, enabled: false })).rejects.toMatchObject({ code: 'conflict' })
    expect((await engine.list())[0]!.enabled).toBe(true)
  })
  it('retains failed input and resets collection when toggled off and on', async () => {
    const learn = vi.fn(async (_request: LearnRequest) => { throw Object.assign(new Error('invalid markers'), { code: 'invalid-markers' }) })
    const { engine, one } = await harness(undefined, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(async () => { expect((await engine.list())[0]).toMatchObject({ lastResult: 'failed', turns: 2, error: 'invalid-markers' }) })
    const first = (await engine.list())[0]!
    const off = await engine.update({ workspaceId: first.workspaceId, expectedRevision: first.revision, enabled: false })
    turn(one, 'While off'); await idle(engine)
    await engine.update({ workspaceId: off.workspaceId, expectedRevision: off.revision, enabled: true })
    turn(one, 'New collection'); await idle(engine)
    expect((await engine.list())[0]!.turns).toBe(1)
    expect(learn).toHaveBeenCalledTimes(1)
  })
  it('deduplicates replayed notifications and leaves new turns for the next batch', async () => {
    let finish!: (value: LearnResult) => void
    const learn = vi.fn((_request: LearnRequest) => new Promise<LearnResult>((resolve) => { finish = resolve }))
    const { ctx, engine, one } = await harness(undefined, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(1) })
    for (const event of one.snapshotEvents()) ctx.emit('session/event', one, event)
    turn(one, 'Third while learning')
    await idle(engine)
    expect((await engine.list())[0]!.turns).toBe(3)
    finish({ changed: true, addedPreferences: 1, addedFacts: 0 })
    await vi.waitFor(async () => { expect((await engine.list())[0]!.turns).toBe(1) })
    expect(learn).toHaveBeenCalledTimes(1)
  })
  it('recovers configuration and pending message references after restarting', async () => {
    const pool = new MemoryMediaPool()
    const first = await harness(pool)
    turn(first.one, 'Before restart'); await idle(first.engine)
    const row = (await first.engine.list())[0]!
    await first.engine.update({ workspaceId: row.workspaceId, expectedRevision: row.revision, minMinutes: 2 })
    const seed = first.one.snapshotEvents()
    await first.close()
    const next = await harness(pool, undefined, seed)
    expect((await next.engine.list())[0]).toMatchObject({ turns: 1, minMinutes: 2 })
    turn(next.one, 'After restart')
    await vi.waitFor(() => { expect(next.learn).toHaveBeenCalledTimes(1) })
    expect(next.learn.mock.calls[0]![0].texts).toEqual(['Before restart', 'After restart'])
  })
  it('aborts an active run on disable and rejects its later result', async () => {
    let finish!: (value: LearnResult) => void
    const learn = vi.fn((_request: LearnRequest) => new Promise<LearnResult>((resolve) => { finish = resolve }))
    const { engine, one } = await harness(undefined, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(1) })
    const row = (await engine.list())[0]!
    await engine.update({ workspaceId: row.workspaceId, expectedRevision: row.revision, enabled: false })
    expect(learn.mock.calls[0]![0].signal.aborted).toBe(true)
    finish({ changed: true, addedPreferences: 1, addedFacts: 0 }); await idle(engine)
    expect((await engine.list())[0]).toMatchObject({ enabled: false, turns: 0 })
    expect((await engine.list())[0]!.lastResult).toBeUndefined()
  })

  it('excludes visitor messages and attachments while using captured user text', async () => {
    const { ctx, engine, learn, one } = await harness()
    const readSession = vi.spyOn(ctx.sessionQuery, 'readSession')
    one.append('turn/start', { turn: 1 })
    one.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'Visitor preference' }],
      source: { kind: 'user', principal: { kind: 'test-visitor' } } as never,
    }), { surfaceOp: 'append' })
    one.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    one.append('turn/start', { turn: 2 })
    one.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'Owner preference' }, { type: 'file', attachment: { name: 'private-notes.txt' } } as never],
      source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    one.append('turn/end', { turn: 2, reason: { kind: 'completed' } })
    await idle(engine)
    expect((await engine.list())[0]!.turns).toBe(1)
    turn(one, 'Owner repeats preference')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledTimes(1) })
    expect(learn.mock.calls[0]![0].texts).toEqual(['Owner preference', 'Owner repeats preference'])
    expect(readSession).not.toHaveBeenCalled()
  })

  it('records the real trigger and a self-contained receipt after accounting for concurrent turns', async () => {
    let finish!: (value: LearnResult) => void
    const learn = vi.fn((_request: LearnRequest) => new Promise<LearnResult>((resolve) => { finish = resolve }))
    const { engine, one, two } = await harness(undefined, learn)
    turn(one, 'Private source one')
    const trigger = turn(two, 'Private source two')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledOnce() })
    const start = two.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/start')
    expect(start).toMatchObject({
      ignorable: true, data: { turn: 1, triggerSeq: trigger.seq, minTurns: 2, minMinutes: 1, turnsAtStart: 2 },
    })
    expect(start?.data).not.toHaveProperty('sessionId')
    expect(start?.data).not.toHaveProperty('sources')
    const row = (await engine.list())[0]!
    await engine.update({ workspaceId: row.workspaceId, expectedRevision: row.revision, minTurns: 7, minMinutes: 9 })
    turn(one, 'A later human turn')
    finish({ changed: true, addedPreferences: 2, addedFacts: 1 })
    await vi.waitFor(() => { expect(two.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).some(event => event.type === 'plugin:transo-continual-learning/end')).toBe(true) })
    const end = two.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/end')
    if (start?.type !== 'plugin:transo-continual-learning/start' || end?.type !== 'plugin:transo-continual-learning/end') throw new Error('Missing learning lifecycle')
    expect(end).toMatchObject({ ignorable: true, data: {
      ...start.data, outcome: 'updated', pendingTurns: 1, addedPreferences: 2, addedFacts: 1,
    } })
    expect(learn.mock.calls[0]![0].runId).toBe(start.data.runId)
    expect(end.data.finishedAt).toBeGreaterThanOrEqual(start.data.startedAt)
    expect(JSON.stringify(end.data)).not.toContain('Private source')
    expect(one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/start')).toHaveLength(0)
  })

  it('gives failed retries independent run identities and retains the pending turn count', async () => {
    const learn = vi.fn(async (_request: LearnRequest): Promise<LearnResult> => {
      throw Object.assign(new Error('Private diagnostic detail'), { code: 'FS_SANDBOX_DENIED' })
    })
    const { engine, one } = await harness(undefined, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/end')).toHaveLength(1) })
    turn(one, 'Third')
    await vi.waitFor(() => { expect(one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/end')).toHaveLength(2) })
    const ends = one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/end')
    expect(ends.map(event => event.data.pendingTurns)).toEqual([2, 3])
    expect(ends.map(event => event.data.outcome)).toEqual(['failed', 'failed'])
    expect(ends[0]?.data.runId).not.toBe(ends[1]?.data.runId)
    expect(ends[1]?.data).toMatchObject({ turn: 3, turnsAtStart: 3, errorCode: 'FS_SANDBOX_DENIED', addedPreferences: 0, addedFacts: 0 })
    expect(JSON.stringify(ends)).not.toContain('Private diagnostic detail')
    expect((await engine.list())[0]?.turns).toBe(3)
  })

  it('ends a cancelled attempt with the re-enabled workspace pending count', async () => {
    let finish!: () => void
    const learn = vi.fn(async (request: LearnRequest): Promise<LearnResult> => {
      await new Promise<void>((resolve) => { finish = resolve })
      request.signal.throwIfAborted()
      return { changed: false, addedPreferences: 0, addedFacts: 0 }
    })
    const { engine, one } = await harness(undefined, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledOnce() })
    const row = (await engine.list())[0]!
    const off = await engine.update({ workspaceId: row.workspaceId, expectedRevision: row.revision, enabled: false })
    await engine.update({ workspaceId: off.workspaceId, expectedRevision: off.revision, enabled: true })
    turn(one, 'New collection after re-enable')
    finish()
    await vi.waitFor(() => { expect(one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).some(event => event.type === 'plugin:transo-continual-learning/end')).toBe(true) })
    const end = one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/end')
    expect(end).toMatchObject({ data: { outcome: 'cancelled', pendingTurns: 1, addedPreferences: 0, addedFacts: 0 } })
  })
  it('records acknowledged publication counts even if saving the processing cursor fails', async () => {
    const pool = new MemoryMediaPool()
    const learn = vi.fn(async (_request: LearnRequest): Promise<LearnResult> => {
      pool.failNextWrites = 1
      return { changed: true, addedPreferences: 1, addedFacts: 2 }
    })
    const { engine, one } = await harness(pool, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).some(event => event.type === 'plugin:transo-continual-learning/end')).toBe(true) })
    const end = one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/end')
    expect(end).toMatchObject({ data: { outcome: 'failed', pendingTurns: 2, addedPreferences: 1, addedFacts: 2 } })
    expect((await engine.list())[0]).toMatchObject({ turns: 2, lastResult: 'failed' })
  })

  it('finishes a cancelled receipt before disposing its domain', async () => {
    const learn = vi.fn(async (request: LearnRequest): Promise<LearnResult> => {
      await new Promise<void>((_resolve, reject) => {
        request.signal.addEventListener('abort', () => { reject(request.signal.reason instanceof Error ? request.signal.reason : new Error('Cancelled')) }, { once: true })
      })
      throw new Error('Unreachable')
    })
    const { engine, one } = await harness(undefined, learn)
    turn(one, 'First'); turn(one, 'Second')
    await vi.waitFor(() => { expect(learn).toHaveBeenCalledOnce() })
    await engine.dispose()
    expect(one.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/end')).toMatchObject({ data: { outcome: 'cancelled', pendingTurns: 2 } })
  })

})
