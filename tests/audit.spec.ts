import { appendPluginRecord } from '@deepseek-ai/dsh-session'
/** Workspace receipt pages and source excerpts enforce access independently across async reads. */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { Session, SessionId, SessionLogOffset, SessionSeq } from '@deepseek-ai/dsh-session'
import { SessionQueryError, type SessionObservation, type SessionQueryEngine } from '@deepseek-ai/dsh-session-query'
import { WorkspaceId, type WorkspaceRegistry, type Workspace } from '@deepseek-ai/dsh-workspace'
import ContinualLearning from '../src/index.ts'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import type { LearningInputSlice, LearningMemoryChange, LearningRunEnd, LearningRunId } from '../src/types.ts'

afterEach(() => { vi.restoreAllMocks() })

function harness() {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  const first = WorkspaceId('first')
  const second = WorkspaceId('second')
  const one = Session.create(SessionId('one'))
  const two = Session.create(SessionId('two'))
  const other = Session.create(SessionId('other'))
  const records = new Map([one, two, other].map(session => [session.id, session]))
  const archived: SessionId[] = []
  const memberships = new Map([[first, [one.id, two.id]], [second, [other.id]]])
  const workspace = (id: WorkspaceId): Workspace | undefined => {
    const sessionIds = memberships.get(id)
    return sessionIds === undefined ? undefined : {
      id, title: id, path: `/workspace/${id}`, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(), sessionIds,
      setTitle: async () => {}, attachSession: async () => {}, insertSessionBefore: async () => {}, detachSession: async () => {}, status: async () => 'ok',
    }
  }
  const registry: Pick<WorkspaceRegistry, 'archivedSessionIds' | 'get'> = { archivedSessionIds: archived, get: workspace }
  const denied = new Set<string>()
  const access: Pick<Context['remoteAccess'], 'allows'> = { allows: resource => !denied.has(`${resource.kind}:${'id' in resource ? resource.id : ''}`) }
  const disposeObservation = vi.fn()
  const afterRead = vi.fn<() => void>()
  const afterTitle = vi.fn<() => void>()
  const getSession = (sessionId: SessionId) => {
    const session = records.get(sessionId)
    if (session === undefined) throw new SessionQueryError('gone', 'SESSION_QUERY_SESSION_NOT_FOUND')
    return session
  }
  const query: Pick<SessionQueryEngine, 'observeSession' | 'readEvent' | 'readTitle'> = {
    observeSession: async (id) => {
      const session = getSession(id)
      afterRead()
      const observation: SessionObservation = {
        source: 'prepared', header: session.header, cursor: session.snapshotEvents().at(-1)?.seq ?? -1,
        inheritedEventCount: session.inheritedEventCount, events: session.snapshotEvents(),
        retain: () => observation, [Symbol.dispose]: disposeObservation,
      }
      return observation
    },
    readEvent: async ({ sessionId, seq }) => {
      const session = getSession(sessionId)
      const event = session.snapshotEvents()[seq]
      if (event === undefined) throw new SessionQueryError('gone', 'SESSION_QUERY_EVENT_NOT_FOUND')
      return {
        session: session.header, inheritedEventCount: session.inheritedEventCount,
        target: event, events: [event], startSeq: seq, endSeq: seq,
      }
    },
    readTitle: async (id) => {
      getSession(id)
      afterTitle()
      return { title: `Title ${id}`, eventSeq: SessionSeq(0), updatedAt: 1, messageSeqs: [], source: { kind: 'user' } }
    },
  }
  const files = new Map<string, string>()
  const resolvePath = (path: string, options?: { cwd?: string }) =>
    options?.cwd === undefined ? path : `${options.cwd.replace(/\/$/u, '')}/${path}`
  const afterMemoryRead = vi.fn<() => void>()
  const fsMock = {
    lstat: async (path: string, options?: { cwd?: string }) => {
      const full = resolvePath(path, options)
      return files.has(full) ? { type: 'file' as const } : undefined
    },
    resolve: async (path: string, options?: { cwd?: string }) => resolvePath(path, options),
    contains: (root: string, target: string) => target.startsWith(`${root.replace(/\/$/u, '')}/`),
    stat: async (target: string) => files.has(target) ? { type: 'file' as const, version: 'v1' } : undefined,
    readBytes: async (target: string) => {
      const bytes = new TextEncoder().encode(files.get(target) ?? '')
      afterMemoryRead()
      return bytes
    },
  }
  ctx.provide('fs', fsMock as unknown as FileSystem)
  // The query is persisted-only, so these assertions exercise the Host history path.
  ctx.provide('workspaceRegistry', registry as WorkspaceRegistry)
  ctx.provide('remoteAccess', access as Context['remoteAccess'])
  ctx.provide('sessionQuery', query as SessionQueryEngine)
  const service = new ContinualLearning(ctx, {
    minTurns: 2, minMinutes: 1, maxInputBytes: 65_536, maxOutputTokens: 2048, timeoutMs: 60_000,
  })
  const user = (session: Session, text: string): LearningInputSlice => {
    const event = session.append('user/message', createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }), { surfaceOp: 'append' })
    return { sessionId: session.id, seq: event.seq, start: 0, end: text.length }
  }
  const receipt = (session: Session, sources: readonly LearningInputSlice[] = [], override: Partial<LearningMemoryChange> = {}) => ({ seq: appendPluginRecord(session, 'plugin:transo-continual-learning/memory-change', {
    workspaceId: first, runId: 'run' as LearningRunId, type: 'user_preference', text: 'Keep English terms',
    generatedBy: { provider: 'test-provider', model: 'test-model' }, sources, ...override,
  }) })
  const runEnd = (session: Session, override: Partial<LearningRunEnd> = {}) => ({ seq: appendPluginRecord(session, 'plugin:transo-continual-learning/end', {
    runId: 'run' as LearningRunId, turn: 10, triggerSeq: SessionSeq(1), startedAt: 1000, finishedAt: 2000,
    minTurns: 10, minMinutes: 120, turnsAtStart: 10, triggerReason: 'turns',
    outcome: 'updated', pendingTurns: 0, addedPreferences: 1, addedFacts: 0, ...override,
  }) })
  return {
    service, one, two, other, first, second, records, denied, memberships, archived, afterRead, afterTitle, afterMemoryRead, user, receipt, runEnd, files, query,
    disposeObservation,
  }
}

it('pages cross-chat persisted receipts in deterministic newest-first order with exclusive cursors', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(100)
  const { service, one, two, other, first, second, receipt, disposeObservation } = harness()
  for (let index = 0; index < 15; index++) { receipt(one); receipt(two) }
  receipt(other, [], { workspaceId: second })
  const page = await service.audit({ workspaceId: first })
  expect(page.items).toHaveLength(20)
  expect(page.items.slice(0, 15).every(item => item.sessionId === two.id)).toBe(true)
  expect(page.items[0]).toMatchObject({ seq: 14, generatedBy: { provider: 'test-provider', model: 'test-model' } })
  const next = await service.audit({ workspaceId: first, cursor: page.nextCursor! })
  expect(next.items).toHaveLength(10)
  expect(next.nextCursor).toBeUndefined()
  const identities = [...page.items, ...next.items].map(item => `${item.sessionId}:${item.seq}`)
  expect(new Set(identities).size).toBe(30)
  expect((await service.audit({ workspaceId: second })).items).toHaveLength(1)
  expect(disposeObservation).toHaveBeenCalledTimes(5)
})

it('does not read denied trigger chats and rechecks membership and grants after asynchronous history reads', async () => {
  const { service, one, two, first, denied, afterRead, receipt, memberships } = harness()
  receipt(one); receipt(two)
  denied.add(`session:${two.id}`)
  expect((await service.audit({ workspaceId: first })).items.map(item => item.sessionId)).toEqual([one.id])
  denied.clear()
  afterRead.mockImplementationOnce(() => {}).mockImplementationOnce(() => { denied.add(`session:${one.id}`); memberships.set(first, [one.id]) })
  expect((await service.audit({ workspaceId: first })).items).toEqual([])
  denied.add(`workspace:${first}`)
  await expect(service.audit({ workspaceId: first })).rejects.toMatchObject({ code: 'workspace/not-found' })
})

it('omits inherited receipts and receipts whose stored workspace does not match', async () => {
  const { service, one, two, first, second, query, receipt } = harness()
  receipt(one)
  receipt(two, [], { workspaceId: second })
  const original = query.observeSession
  query.observeSession = async (id) => {
    const snapshot = await original(id)
    return {
      ...snapshot,
      inheritedEventCount: id === one.id ? SessionLogOffset(snapshot.events.length) : snapshot.inheritedEventCount,
    }
  }
  expect((await service.audit({ workspaceId: first })).items).toEqual([])
})

it('lazily resolves cited exact user messages, redacts before slicing and bounds excerpts', async () => {
  const { service, one, two, first, user, receipt } = harness()
  const source = user(one, 'Keep English terms\npassword=secret\n' + '界'.repeat(1100))
  const event = receipt(two, [{ ...source, start: 19, end: 2000 }])
  const result = await service.auditSources({ workspaceId: first, sessionId: two.id, seq: event.seq })
  expect(result).toHaveLength(1)
  expect(result[0]).toMatchObject({ available: true, title: 'Title one', sessionId: one.id, seq: source.seq })
  expect(result[0]!.text).toContain('[redacted]')
  expect(result[0]!.text).not.toContain('secret')
  expect(result[0]!.text!.length).toBe(1001)
})

it('returns identity-free unavailable markers for denied, deleted, archived or moved sources', async () => {
  const { service, one, two, first, records, denied, archived, memberships, user, receipt } = harness()
  const source = user(one, 'User preference')
  const event = receipt(two, [source])
  const request = { workspaceId: first, sessionId: two.id, seq: event.seq }
  denied.add(`session:${one.id}`)
  expect(await service.auditSources(request)).toEqual([{ available: false }])
  denied.clear(); archived.push(one.id)
  expect(await service.auditSources(request)).toEqual([{ available: false }])
  archived.pop(); memberships.set(first, [two.id])
  expect(await service.auditSources(request)).toEqual([{ available: false }])
  memberships.set(first, [one.id, two.id]); records.delete(one.id)
  expect(await service.auditSources(request)).toEqual([{ available: false }])
})

it('rechecks source and trigger access after title reads and keeps unconfirmed sources empty', async () => {
  const { service, one, two, first, denied, afterTitle, user, receipt } = harness()
  const source = user(one, 'User preference')
  const event = receipt(two, [source])
  afterTitle.mockImplementationOnce(() => { denied.add(`session:${one.id}`) })
  expect(await service.auditSources({ workspaceId: first, sessionId: two.id, seq: event.seq })).toEqual([{ available: false }])
  denied.clear()
  afterTitle.mockImplementationOnce(() => { denied.add(`session:${two.id}`) })
  await expect(service.auditSources({ workspaceId: first, sessionId: two.id, seq: event.seq })).rejects.toMatchObject({ code: 'session/not-found' })
  denied.clear()
  const unconfirmed = receipt(two)
  expect(await service.auditSources({ workspaceId: first, sessionId: two.id, seq: unconfirmed.seq })).toEqual([])
})

it('rejects foreign receipts and malformed page cursors', async () => {
  const { service, other, first, second, receipt } = harness()
  const event = receipt(other, [], { workspaceId: second })
  await expect(service.auditSources({ workspaceId: first, sessionId: other.id, seq: event.seq })).rejects.toMatchObject({ code: 'session/not-found' })
  await expect(service.audit({ workspaceId: first, cursor: { time: -1, sessionId: other.id, seq: event.seq } })).rejects.toMatchObject({ code: 'gateway/bad-request' })
})

it('groups run end records with extracted receipts including unchanged and failed runs', async () => {
  const { service, one, two, first, receipt, runEnd } = harness()
  receipt(one, [], { runId: 'run-updated' as LearningRunId, text: 'Prefer pnpm build' })
  runEnd(one, { runId: 'run-updated' as LearningRunId, finishedAt: 3000, outcome: 'updated', triggerReason: 'turns', addedPreferences: 1, addedFacts: 0 })
  runEnd(two, { runId: 'run-unchanged' as LearningRunId, finishedAt: 2000, outcome: 'unchanged', triggerReason: 'interval', turnsAtStart: 3, addedPreferences: 0, addedFacts: 0 })
  runEnd(two, { runId: 'run-failed' as LearningRunId, finishedAt: 1000, outcome: 'failed', errorCode: 'FS_SANDBOX_DENIED', turnsAtStart: 4, addedPreferences: 0, addedFacts: 0 })
  const page = await service.audit({ workspaceId: first })
  expect(page.runs?.map(run => [run.runId, run.outcome, run.triggerReason, run.items.length])).toEqual([
    ['run-updated', 'updated', 'turns', 1],
    ['run-unchanged', 'unchanged', 'interval', 0],
    ['run-failed', 'failed', 'turns', 0],
  ])
  expect(page.runs?.[2]?.errorCode).toBe('FS_SANDBOX_DENIED')
})

it('reads managed AGENTS.local.md snapshot and enforces workspace access before and after async read', async () => {
  const { service, first, denied, files, afterMemoryRead } = harness()
  files.set('/workspace/first/AGENTS.local.md', [
    '# Custom hand-written note',
    '',
    '<!-- continual-learning:begin -->',
    '## Learned User Preferences',
    '- Use pnpm for package management',
    '',
    '## Learned Workspace Facts',
    '- Build output lives in lib/index.js',
    '<!-- continual-learning:end -->',
  ].join('\n'))
  const snapshot = await service.memorySnapshot({ workspaceId: first })
  expect(snapshot.exists).toBe(true)
  expect(snapshot.preferences).toEqual(['Use pnpm for package management'])
  expect(snapshot.facts).toEqual(['Build output lives in lib/index.js'])
  expect(snapshot.rawMarkdown).toContain('<!-- continual-learning:begin -->')
  expect(snapshot.rawMarkdown).not.toContain('Custom hand-written note')
  // Revoking access during the async file read must prevent returning cached bytes.
  afterMemoryRead.mockImplementationOnce(() => { denied.add(`workspace:${first}`) })
  await expect(service.memorySnapshot({ workspaceId: first })).rejects.toMatchObject({ code: 'workspace/not-found' })
  // Already-revoked access is rejected before reading.
  await expect(service.memorySnapshot({ workspaceId: first })).rejects.toMatchObject({ code: 'workspace/not-found' })
})

it('paginates more than 50 failed or unchanged runs using exclusive cursors', async () => {
  const { service, one, first, runEnd } = harness()
  for (let index = 1; index <= 51; index++) {
    runEnd(one, {
      runId: `run-${index}` as LearningRunId,
      startedAt: index * 100,
      finishedAt: index * 100 + 10,
      outcome: index % 2 === 0 ? 'failed' : 'unchanged',
      addedPreferences: 0,
      addedFacts: 0,
    })
  }
  const seen: string[] = []
  let cursor = undefined
  for (let pages = 0; pages < 5; pages++) {
    const page = await service.audit({ workspaceId: first, ...cursor === undefined ? {} : { cursor } })
    seen.push(...(page.runs ?? []).map(run => String(run.runId)))
    cursor = page.nextCursor
    if (cursor === undefined) break
  }
  expect(seen).toHaveLength(51)
  expect(new Set(seen).size).toBe(51)
  expect(seen[0]).toBe('run-51')
  expect(seen.at(-1)).toBe('run-1')
})
