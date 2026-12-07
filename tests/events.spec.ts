import { appendPluginRecord } from '@deepseek-ai/dsh-session'
/** Learning audit requests preserve ordinary chat replay and Session history. */
import { describe, expect, it } from 'vitest'
import { KNOWN_SESSION_EVENT_TYPES, SESSION_FORMAT_VERSION, Session, SessionId, SessionLogOffset, SessionSeq } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type {} from '../src/learn.ts'
import type { LearningRunId, LearningRunStart } from '../src/types.ts'

describe('continual-learning request events', () => {
  it.each([false, true])('replays a chat with a learning request present=%s', (includeRequest) => {
    const original = Session.create(SessionId('learning-event-compatibility'))
    const message = createUserMessage({ content: [{ type: 'text', text: 'Keep English terms' }], source: { kind: 'user' } })
    const source = original.append('user/message', message, { surfaceOp: 'append' })
    if (includeRequest) {
      appendPluginRecord(original, 'plugin:transo-continual-learning/request', {
        inputFormat: 1,
        system: 'Extract stable memory.',
        existing: { preferences: [], facts: [] },
        sources: [{ sessionId: original.id, seq: source.seq, start: 0, end: 18 }],
        config: { provider: 'test', model: 'test-model' },
      })
    }
    const restored = Session.fromRestore(original.id, original.snapshotEvents(), {
      id: original.id, version: SESSION_FORMAT_VERSION, createdAt: 1, isSeeded: false,
    }, SessionLogOffset(0), 'shared-frozen')
    expect(KNOWN_SESSION_EVENT_TYPES.has('plugin:transo-continual-learning/request')).toBe(false)
    expect(restored.snapshotEvents().slice(0, original.snapshotEvents().length)).toEqual(original.snapshotEvents())
    expect(restored.deriveMessages()).toEqual([message])
    expect(original.deriveMessages()).toEqual([message])
  })

  it.each(['updated', 'unchanged', 'failed', 'cancelled'] as const)('restores an ignorable %s learning lifecycle without model messages', (outcome) => {
    const original = Session.create(SessionId('learning-lifecycle-compatibility'))
    const start: LearningRunStart = {
      runId: 'learning-run' as LearningRunId, turn: 1, triggerSeq: SessionSeq(0), startedAt: 1,
      minTurns: 2, minMinutes: 1, turnsAtStart: 2,
    }
    appendPluginRecord(original, 'plugin:transo-continual-learning/start', start)
    appendPluginRecord(original, 'plugin:transo-continual-learning/request', {
      inputFormat: 1, runId: start.runId, system: 'Extract stable memory.',
      existing: { preferences: [], facts: [] }, sources: [], config: { provider: 'test', model: 'test-model' },
    })
    appendPluginRecord(original, 'plugin:transo-continual-learning/end', {
      ...start, finishedAt: 2, outcome, pendingTurns: 0,
      addedPreferences: outcome === 'updated' ? 1 : 0, addedFacts: 0,
      ...outcome === 'failed' ? { errorCode: 'learning-failed' } : {},
    })
    const restored = Session.fromRestore(original.id, original.snapshotEvents(), {
      id: original.id, version: SESSION_FORMAT_VERSION, createdAt: 1, isSeeded: false,
    }, SessionLogOffset(0), 'shared-frozen')
    expect(KNOWN_SESSION_EVENT_TYPES.has('plugin:transo-continual-learning/start')).toBe(false)
    expect(KNOWN_SESSION_EVENT_TYPES.has('plugin:transo-continual-learning/end')).toBe(false)
    expect(restored.snapshotEvents().slice(0, original.snapshotEvents().length)).toEqual(original.snapshotEvents())
    expect(restored.deriveMessages()).toEqual([])
    expect(original.deriveMessages()).toEqual([])
  })

})
