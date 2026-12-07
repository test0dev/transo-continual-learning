/** Continual-learning receipts presented through the native Trajectory context contribution. */
import { assertNever } from '@deepseek-ai/dsh-util-values'
import { readLearningRecord } from '../records.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { ConversationMatch, ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { TrajectoryConversationViewNode } from '@deepseek-ai/dsh-client-ui-trajectory/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { LearningRunStart, LearningRunEnd } from '../types.ts'
import type {} from './locales.ts'

type Translate = TranslateNS<'continualLearning'>
interface RunState {
  readonly start?: LearningRunStart
  readonly end?: LearningRunEnd
}

function accept(state: RunState, match: ConversationMatch): RunState {
  const event = match.event.type === 'assistant/live-chunk' ? undefined : readLearningRecord(match.event)
  if (event?.type === 'plugin:transo-continual-learning/start') return { ...state, start: state.start ?? event.data }
  if (event?.type === 'plugin:transo-continual-learning/end') return { ...state, end: event.data }
  return state
}

function outcome(end: LearningRunEnd | undefined, t: Translate): string {
  if (end === undefined) return t('trace.awaiting')
  switch (end.outcome) {
    case 'updated': return [
      t('trace.updated'),
      ...end.addedPreferences > 0 ? [t('trace.addedPreferences', { count: end.addedPreferences })] : [],
      ...end.addedFacts > 0 ? [t('trace.addedFacts', { count: end.addedFacts })] : [],
    ].join(' · ')
    case 'unchanged': return t('trace.unchanged')
    case 'failed': return [
      t(end.errorCode === 'FS_SANDBOX_DENIED' ? 'trace.writeFailed' : 'trace.failed'),
      ...end.pendingTurns > 0 ? [t('trace.retained', { turns: end.pendingTurns })] : [],
    ].join(' · ')
    case 'cancelled': return t('trace.cancelled')
    default: return assertNever(end.outcome)
  }
}

function body(base: LearningRunStart, end: LearningRunEnd | undefined, t: Translate): string {
  const unknown = t('trace.noEnd')
  const details = [
    t('trace.trigger'),
    t('trace.turn', { turn: base.turn }),
    t('trace.conditions', { turns: base.turnsAtStart, minimum: base.minTurns, minutes: base.minMinutes }),
    `${t('trace.started')} · ${new Date(base.startedAt).toLocaleString()}`,
    `${t('trace.finished')} · ${end === undefined ? unknown : new Date(end.finishedAt).toLocaleString()}`,
    `${t('trace.duration')} · ${end === undefined ? unknown : t('trace.milliseconds', {
      milliseconds: Math.max(0, end.finishedAt - base.startedAt),
    })}`,
    ...end === undefined ? [] : [
      t('trace.pending', { turns: end.pendingTurns }),
      t('trace.counts', { preferences: end.addedPreferences, facts: end.addedFacts }),
    ],
    ...end?.errorCode === undefined ? [] : [
      t('trace.error', { code: end.errorCode }),
      ...end.errorCode === 'FS_SANDBOX_DENIED' ? [t('permissionDenied')] : [],
    ],
    t('trace.run', { id: base.runId }),
  ]
  return [`${t('trace.title')} · ${outcome(end, t)}`, '', ...details.map(line => `- ${line}`)].join('\n')
}

/**
 * Assemble one native context row per durable run without adding conversation messages.
 * @param t - current locale translator used when the target rebuilds.
 * @returns a target-only Definition joining lifecycle boundaries by run id.
 */
export function createLearningTrajectoryDefinition(t: Translate): ConversationNodeDefinition<RunState> {
  return {
    kind: 'continual-learning-trajectory',
    target: 'trajectory',
    match: raw => {
      const event = raw.type === 'assistant/live-chunk' ? undefined : readLearningRecord(raw)
      return event?.type === 'plugin:transo-continual-learning/start' || event?.type === 'plugin:transo-continual-learning/end'
      ? { id: event.data.runId, role: 'start', exclusive: true }
      : null
    },
    start: (_context, match) => accept({}, match),
    update: (context, match) => accept(context.state, match),
    buildViewNode: (context): TrajectoryConversationViewNode | null => {
      const base = context.state?.start ?? context.state?.end
      if (base === undefined || context.start === undefined) return null
      const end = context.state?.end
      // triggerSeq is the triggering turn/end, which the native target does not render as a visible row.
      // It also survives an end-only window being expanded to include the start receipt.
      return {
        key: context.key,
        kind: context.kind,
        id: context.id,
        target: 'trajectory',
        anchorSeq: base.triggerSeq,
        location: context.start.location,
        data: {
          kind: 'node',
          node: {
            kind: 'context',
            seq: base.triggerSeq,
            time: base.startedAt,
            content: [{ type: 'text', text: body(base, end, t) }],
            producer: { role: 'inject', label: 'continual-learning' },
            form: 'notice',
            source: {
              kind: 'continual-learning', form: 'notice',
            },
          },
        },
      }
    },
  }
}

/**
 * Rebuild cached receipt rows when the active language changes.
 * @param ctx - client context with the native conversation registry and locale service.
 */
export function registerLearningTrajectory(ctx: Context): void {
  const t = ctx.locale.bind('continualLearning')
  ctx.effect(() => {
    let remove = ctx.uiConversation.events.register(createLearningTrajectoryDefinition(t))
    const unsubscribe = ctx.on('locale/change', () => {
      remove()
      remove = ctx.uiConversation.events.register(createLearningTrajectoryDefinition(t))
    })
    return () => { unsubscribe(); remove() }
  }, 'continual-learning: trajectory receipts')
}
