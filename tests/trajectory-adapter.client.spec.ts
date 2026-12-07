/** Learning receipts rendered through the unchanged native trajectory target. */
import { describe, expect, it } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { ConversationNodeAssembler } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ContextMessageNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session/types'
import { trajectoryViewDefinition } from '@deepseek-ai/dsh-client-ui-trajectory/src/client/trajectory-snapshot-builder.ts'
import { deriveTrajectoryLayout } from '@deepseek-ai/dsh-client-ui-trajectory/src/client/layout.ts'
import { trajectoryRecordId } from '@deepseek-ai/dsh-client-ui-trajectory/src/client/trajectory-record.ts'
import { TrajectorySearchIndex } from '@deepseek-ai/dsh-client-ui-trajectory/src/client/trajectory-search-index.ts'
import { zh as trajectoryZh } from '@deepseek-ai/dsh-client-ui-trajectory/src/client/locales.ts'
import { createLearningTrajectoryDefinition } from '../src/client/trajectory-adapter.ts'
import { zh, en } from '../src/client/locales.ts'
import type { LearningRunStart, LearningRunEnd } from '../src/types.ts'

const start: LearningRunStart = {
  runId: 'learning-run-a' as LearningRunStart['runId'],
  turn: 1, triggerSeq: SessionSeq(2), startedAt: 3100,
  minTurns: 2, minMinutes: 1, turnsAtStart: 2,
}
const end: LearningRunEnd = {
  ...start, finishedAt: 7500, outcome: 'updated',
  pendingTurns: 0, addedPreferences: 1, addedFacts: 0,
}

type SessionLiveEventEntry = Parameters<ConversationNodeAssembler['replaceWindow']>[0][number]

function at(seq: number, type: string, data: object): SessionLiveEventEntry {
  return { type: 'event', event: { ignorable: true, type, seq: SessionSeq(seq), time: seq * 1000, data } as SessionEvent }
}

function assembler(events: readonly SessionLiveEventEntry[], hasMore = false, dictionary: typeof zh | typeof en = zh) {
  const definition = createLearningTrajectoryDefinition(makeTranslate(dictionary))
  const value = new ConversationNodeAssembler({
    entries: () => [definition], fallbackEntry: () => undefined,
  }, { entries: () => [trajectoryViewDefinition] })
  value.replaceWindow(events, hasMore)
  value.activateTarget('trajectory')
  return value
}

function snapshot(value: ConversationNodeAssembler) {
  const projected = value.get('trajectory')
  if (projected === undefined) throw new Error('Missing native trajectory target')
  return projected
}

function notice(value: ConversationNodeAssembler): ContextMessageNode {
  const nodes = snapshot(value).eventNodes
  expect(nodes).toHaveLength(1)
  const node = nodes[0]
  if (node?.kind !== 'context') throw new Error('Learning must use the native context record')
  return node
}

function text(value: ConversationNodeAssembler): string {
  return notice(value).content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n')
}

function layout(value: ConversationNodeAssembler) {
  const projected = snapshot(value)
  return deriveTrajectoryLayout({
    nodes: projected.eventNodes, eventLocations: projected.eventLocations,
    partial: projected.partial, runningCalls: projected.runningCalls,
  }, makeTranslate(trajectoryZh))
}

describe('plugin-owned learning trajectory adapter', () => {
  it('replaces one started row with its observed outcome in the native target', () => {
    const value = assembler([at(3, 'plugin:transo-continual-learning/start', start)])
    const identity = trajectoryRecordId(layout(value)[0]!.groups[0]!.cells[0]!)
    expect(text(value)).toContain('Hook')
    expect(text(value)).toContain('continual-learning')
    expect(text(value)).toContain('已触发')
    expect(text(value)).not.toContain('已完成')
    value.append(at(4, 'plugin:transo-continual-learning/end', end))
    value.flush()
    expect(text(value)).toContain('已完成')
    expect(text(value)).toContain('新增 1 条偏好')
    expect(trajectoryRecordId(layout(value)[0]!.groups[0]!.cells[0]!)).toBe(identity)
    expect(snapshot(value).runningCalls).toEqual([])
    expect(snapshot(value).requests).toEqual([])
  })

  it('keeps a late completion attached to the actual trigger turn', () => {
    const value = assembler([
      at(0, 'turn/start', { turn: 1 }),
      at(2, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
      at(3, 'plugin:transo-continual-learning/start', start),
      at(4, 'turn/start', { turn: 2 }),
      at(5, 'turn/end', { turn: 2, reason: { kind: 'completed' } }),
      at(6, 'plugin:transo-continual-learning/end', end),
    ])
    expect(layout(value)).toHaveLength(1)
    expect(layout(value)[0]?.turn).toBe(1)
    expect(notice(value).seq).toBe(start.triggerSeq)
    expect(text(value)).toContain('turn/end')
    expect(text(value)).toContain('2 回合')
    expect(text(value)).toContain('1 分钟')
  })

  it('renders an independent completion and retains its identity when older history is loaded', () => {
    const value = assembler([at(20, 'plugin:transo-continual-learning/end', end)], true)
    expect(text(value)).toContain('新增 1 条偏好')
    expect(layout(value)[0]?.turn).toBe(1)
    const identity = trajectoryRecordId(layout(value)[0]!.groups[0]!.cells[0]!)
    value.replaceWindow([at(3, 'plugin:transo-continual-learning/start', start), at(20, 'plugin:transo-continual-learning/end', end)], false)
    value.flush()
    expect(text(value)).toContain('新增 1 条偏好')
    expect(trajectoryRecordId(layout(value)[0]!.groups[0]!.cells[0]!)).toBe(identity)
    expect(snapshot(value).eventNodes).toHaveLength(1)
  })

  it('keeps a failed run singular on replay and exposes the retained turns and error for native search', () => {
    const failed = at(20, 'plugin:transo-continual-learning/end', {
      ...end, outcome: 'failed', errorCode: 'FS_SANDBOX_DENIED',
      pendingTurns: 2, addedPreferences: 0,
    })
    const value = assembler([at(3, 'plugin:transo-continual-learning/start', start), failed])
    expect(text(value)).toContain('写入失败')
    expect(text(value)).toContain('待处理 2 回合')
    expect(text(value)).toContain('文件权限不允许写入 AGENTS.local.md')
    expect(text(value)).toContain('FS_SANDBOX_DENIED')
    const identity = trajectoryRecordId(layout(value)[0]!.groups[0]!.cells[0]!)
    value.replaceWindow([at(3, 'plugin:transo-continual-learning/start', start), failed], false)
    value.flush()
    expect(trajectoryRecordId(layout(value)[0]!.groups[0]!.cells[0]!)).toBe(identity)
    const index = new TrajectorySearchIndex()
    index.update([layout(value)])
    for (const term of ['continual-learning', 'turn/end', 'FS_SANDBOX_DENIED']) {
      expect(index.search(term)?.size).toBe(1)
    }
  })

  it.each([
    ['unchanged', '没有新增记忆'],
    ['cancelled', '已取消'],
  ] as const)('preserves the actual %s outcome', (outcome, expected) => {
    const value = assembler([at(20, 'plugin:transo-continual-learning/end', {
      ...end, outcome, addedPreferences: 0,
    })])
    expect(text(value)).toContain(expected)
    expect(text(value)).not.toContain('新增 1 条偏好')
  })

  it('targets only trajectory and ignores ordinary messages and historical request audits', () => {
    const definition = createLearningTrajectoryDefinition(makeTranslate(zh))
    expect(definition.target).toBe('trajectory')
    const events = [
      at(0, 'turn/start', { turn: 1 }),
      at(1, 'user/message', { content: [{ type: 'text', text: 'PRIVATE_USER_TEXT' }] }),
      at(2, 'plugin:transo-continual-learning/request', { inputFormat: 1, sources: [], existing: { preferences: [], facts: [] } }),
      at(3, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
    ]
    for (const entry of events) expect(definition.match(entry.event)).toBeNull()
    const value = assembler(events)
    expect(snapshot(value).eventNodes).toEqual([])
    value.append(at(4, 'plugin:transo-continual-learning/end', end))
    value.flush()
    expect(text(value)).not.toContain('PRIVATE_USER_TEXT')
  })
})
