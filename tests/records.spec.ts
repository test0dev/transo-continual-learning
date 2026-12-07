/** Restored plugin records are validated independently of the released Session map. */
import { expect, it } from 'vitest'
import { SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session/types'
import { readLearningRecord } from '../src/records.ts'

function event(type: string, data: object, ignorable = true): SessionEvent {
  return { type, seq: SessionSeq(0), time: 1, data, ...ignorable ? { ignorable: true } : {} } as SessionEvent
}

it('ignores unknown record owners and malformed persisted lifecycle data', () => {
  expect(readLearningRecord(event('plugin:other/start', {}))).toBeUndefined()
  expect(readLearningRecord(event('plugin:transo-continual-learning/start', {}))).toBeUndefined()
  expect(readLearningRecord(event('plugin:transo-continual-learning/memory-change', {
    workspaceId: 'w', runId: 'r', type: 'user_preference', text: 'Preference',
    generatedBy: { provider: 'test', model: 'test' }, sources: [{ sessionId: 's', seq: 0, start: 3, end: 1 }],
  }))).toBeUndefined()
  expect(readLearningRecord(event('plugin:transo-continual-learning/start', {
    runId: 'r', turn: 1, triggerSeq: 0, startedAt: 1, minTurns: 1, minMinutes: 1, turnsAtStart: 1,
  }, false))).toBeUndefined()
})
