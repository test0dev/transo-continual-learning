/** Validation of plugin-owned JSON restored from a Session log. */
import { z } from 'zod'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId, SessionSeq, SessionEvent } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { LearningRunId } from './types.ts'

const natural = z.number().int().nonnegative()
const runId = z.string().min(1).transform(value => brandString<LearningRunId>(value))
const source = z.object({
  sessionId: z.string().min(1).transform(value => brandString<SessionId>(value)), seq: natural.transform(value => brandNumber<SessionSeq>(value)), start: natural, end: natural,
}).refine(value => value.end >= value.start)
const start = z.object({
  runId, turn: natural, triggerSeq: natural.transform(value => brandNumber<SessionSeq>(value)), startedAt: natural,
  minTurns: natural.positive(), minMinutes: natural.positive(), turnsAtStart: natural,
  triggerReason: z.enum(['turns', 'interval']).optional(),
})
const schemas = {
  'plugin:transo-continual-learning/start': start.transform(({ triggerReason, ...data }) => (
    triggerReason === undefined ? data : { ...data, triggerReason }
  )),
  'plugin:transo-continual-learning/end': start.extend({
    finishedAt: natural, outcome: z.enum(['updated', 'unchanged', 'failed', 'cancelled']),
    pendingTurns: natural, addedPreferences: natural, addedFacts: natural, errorCode: z.string().optional(),
  }).transform(({ errorCode, triggerReason, ...data }) => ({
    ...data,
    ...triggerReason === undefined ? {} : { triggerReason },
    ...errorCode === undefined ? {} : { errorCode },
  })),
  'plugin:transo-continual-learning/memory-change': z.object({
    workspaceId: z.string().min(1).transform(value => brandString<WorkspaceId>(value)), runId,
    type: z.enum(['user_preference', 'workspace_fact']), text: z.string().min(1),
    generatedBy: z.object({ provider: z.string().min(1), model: z.string().min(1) }), sources: z.array(source),
  }),
  'plugin:transo-continual-learning/request': z.object({
    runId: runId.optional(), inputFormat: z.union([z.literal(1), z.literal(2)]), system: z.string(),
    existing: z.object({ preferences: z.array(z.string()), facts: z.array(z.string()) }), sources: z.array(source),
    config: z.object({ provider: z.string(), model: z.string() }).passthrough(),
  }),
}
type RecordName = keyof typeof schemas
type LearningRecord = { [K in RecordName]: { readonly type: K; readonly seq: SessionSeq; readonly time: number; readonly ignorable: true; readonly data: z.output<(typeof schemas)[K]> } }[RecordName]

/**
 * Validate a durable plugin record before audit or trajectory consumers use it.
 * @param event - live or restored Session event.
 * @returns the validated record, or undefined for unknown or malformed data.
 */
export function readLearningRecord(event: SessionEvent): LearningRecord | undefined {
  if (event.ignorable !== true) return undefined
  const record: { readonly type: string; readonly seq: SessionSeq; readonly time: number; readonly data: unknown } = event
  switch (record.type) {
    case 'plugin:transo-continual-learning/start': {
      const data = schemas[record.type].safeParse(record.data)
      return data.success ? { ...record, type: record.type, ignorable: true, data: data.data } : undefined
    }
    case 'plugin:transo-continual-learning/end': {
      const data = schemas[record.type].safeParse(record.data)
      return data.success ? { ...record, type: record.type, ignorable: true, data: data.data } : undefined
    }
    case 'plugin:transo-continual-learning/memory-change': {
      const data = schemas[record.type].safeParse(record.data)
      return data.success ? { ...record, type: record.type, ignorable: true, data: data.data } : undefined
    }
    case 'plugin:transo-continual-learning/request': {
      const data = schemas[record.type].safeParse(record.data)
      return data.success ? { ...record, type: record.type, ignorable: true, data: data.data } : undefined
    }
    default: return undefined // Other plugin namespaces are independently extensible.
  }
}
