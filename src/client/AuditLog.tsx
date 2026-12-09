/** Grouped audit log runs, status filters, and permission-checked source quotes for one workspace. */
import { useMemo, useState } from 'react'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { LearningAuditItem, LearningAuditRun } from '../types.ts'
import type { AuditActions, AuditWorkspaceState } from './audit-source.ts'
import type { LearningPanelProps } from './Panel.tsx'
import css from './Panel.module.css'

type AuditFilter = 'all' | 'updated' | 'unchanged' | 'failed'

export type AuditProps = {
  workspaceId: WorkspaceId
  name: string
  minTurns?: number
  minMinutes?: number
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}

function receiptKey(item: LearningAuditItem): string {
  return `${item.sessionId}:${item.seq}`
}

function compareItems(a: LearningAuditItem, b: LearningAuditItem): number {
  return b.time - a.time || (a.sessionId === b.sessionId ? b.seq - a.seq : a.sessionId < b.sessionId ? 1 : -1)
}

function buildDisplayRuns(state: AuditWorkspaceState): LearningAuditRun[] {
  const runsById = new Map<string, { run: LearningAuditRun; items: LearningAuditItem[]; seen: Set<string> }>()
  for (const run of state.runs ?? []) {
    const key = String(run.runId)
    const seen = new Set(run.items.map(receiptKey))
    runsById.set(key, { run, items: [...run.items], seen })
  }
  for (const item of state.items) {
    const runKey = String(item.runId)
    const itemKey = receiptKey(item)
    const existing = runsById.get(runKey)
    if (existing !== undefined) {
      if (!existing.seen.has(itemKey)) {
        existing.seen.add(itemKey)
        existing.items.push(item)
      }
      continue
    }
    runsById.set(runKey, {
      run: {
        runId: item.runId,
        startedAt: item.time,
        finishedAt: item.time,
        outcome: 'updated',
        turnsReviewed: 0,
        minTurns: 0,
        minMinutes: 0,
        addedPreferences: 0,
        addedFacts: 0,
        items: [],
      },
      items: [item],
      seen: new Set([itemKey]),
    })
  }
  return [...runsById.values()]
    .map(({ run, items }) => {
      const sorted = items.sort(compareItems)
      const addedPreferences = run.addedPreferences > 0
        ? run.addedPreferences
        : sorted.filter(item => item.type === 'user_preference').length
      const addedFacts = run.addedFacts > 0
        ? run.addedFacts
        : sorted.filter(item => item.type === 'workspace_fact').length
      return {
        ...run,
        addedPreferences,
        addedFacts,
        items: sorted,
      }
    })
    .sort((a, b) => b.finishedAt - a.finishedAt || (a.runId < b.runId ? 1 : a.runId > b.runId ? -1 : 0))
}

/**
 * Expandable redacted source quote card for a single persisted receipt.
 * @param props - workspace identity, receipt item, audit state, actions, and translator.
 * @returns source list region when expanded, or null when collapsed.
 */
export function SourcesBox({ workspaceId, item, state, actions, t }: {
  workspaceId: WorkspaceId
  item: LearningAuditItem
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}) {
  const sources = state.sources[receiptKey(item)]
  if (sources === undefined) return null
  return <div className={css.sources}>
    {sources.loading && <div className={css.loadingCompact} role="status" aria-label={t('audit.loadingSources')}><StateDot state="ongoing" /></div>}
    {sources.error && <div className={css.inlineError} role="alert">
      <span>{t('audit.sourcesError')}</span>
      <Button size="sm" onClick={() => { void actions.showSources(workspaceId, item) }}>{t('retry')}</Button>
    </div>}
    {!sources.loading && !sources.error && sources.items.length === 0 && <p className={css.sourceMuted}>{t('audit.unconfirmed')}</p>}
    {sources.items.map((source, index) => <div key={index} className={css.source}>
      {source.available ? <>
        <div className={css.sourceTitle}>
          <span>{source.title || t('audit.untitled')}</span>
          <span>· #{source.seq}</span>
        </div>
        <blockquote className={css.excerpt}>{source.text}</blockquote>
      </> : <p className={css.sourceMuted}>{t('audit.unavailable')}</p>}
    </div>)}
  </div>
}

function Receipt({ workspaceId, item, state, actions, t }: {
  workspaceId: WorkspaceId
  item: LearningAuditItem
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}) {
  const expanded = state.sources[receiptKey(item)] !== undefined
  const isPreference = item.type === 'user_preference'
  return <li className={css.receipt}>
    <div className={css.receiptRow}>
      <span className={isPreference ? css.tagPref : css.tagFact}>
        {t(isPreference ? 'audit.preference' : 'audit.fact')}
      </span>
      <div className={css.receiptBody}>
        <p className={css.memory}>{item.text}</p>
        <div className={css.receiptFooter}>
          <span className={css.model}>{t('audit.generatedBy', { provider: item.generatedBy.provider, model: item.generatedBy.model })}</span>
          <Button size="sm" aria-expanded={expanded} onClick={() => {
            if (!expanded) void actions.showSources(workspaceId, item)
            else actions.hideSources(workspaceId, item)
          }}>{t(expanded ? 'audit.hideSources' : 'audit.sources')}</Button>
        </div>
        <SourcesBox workspaceId={workspaceId} item={item} state={state} actions={actions} t={t} />
      </div>
    </div>
  </li>
}

function failureNote(run: LearningAuditRun, t: LearningPanelProps['t']): string {
  if (run.errorCode === 'FS_SANDBOX_DENIED') return t('audit.failedPermissionNote', { turns: run.turnsReviewed })
  if (run.errorCode === 'memory-invalid') return t('audit.failedMarkersNote')
  return t('audit.failedGenericNote', { code: run.errorCode ?? 'unknown', turns: run.turnsReviewed })
}

function RunCard({ workspaceId, run, state, actions, t }: {
  workspaceId: WorkspaceId
  run: LearningAuditRun
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}) {
  const statusClass = run.outcome === 'updated'
    ? css.runStatusUpdated
    : run.outcome === 'failed'
      ? css.runStatusFailed
      : css.runStatusNeutral
  const statusLabel = run.outcome === 'updated'
    ? t('audit.statusUpdated')
    : run.outcome === 'failed'
      ? t('audit.statusFailed')
      : t('audit.statusUnchanged')
  const triggerLabel = run.triggerReason === 'turns' && (run.turnsReviewed > 0 || run.minTurns > 0)
    ? t('audit.triggerTurns', { turns: run.turnsReviewed > 0 ? run.turnsReviewed : run.minTurns })
    : run.triggerReason === 'interval' && run.minMinutes > 0
      ? t('audit.triggerInterval', { minutes: run.minMinutes })
      : undefined
  return <article className={css.runCard} data-run-outcome={run.outcome}>
    <header className={css.runHeader}>
      <div className={css.runHeaderLeft}>
        <span className={`${css.runStatus} ${statusClass}`}>
          <span className={css.runDot} aria-hidden="true" />
          {statusLabel}
        </span>
        <time className={css.runTime} dateTime={new Date(run.finishedAt).toISOString()}>
          {new Date(run.finishedAt).toLocaleString()}
        </time>
      </div>
      <div className={css.runHeaderRight}>
        {triggerLabel !== undefined && <span className={css.triggerPill}>{triggerLabel}</span>}
        {run.outcome === 'updated' && run.addedPreferences > 0 && <span className={css.deltaPref}>{t('audit.addedPreferences', { count: run.addedPreferences })}</span>}
        {run.outcome === 'updated' && run.addedFacts > 0 && <span className={css.deltaFact}>{t('audit.addedFacts', { count: run.addedFacts })}</span>}
      </div>
    </header>
    {run.items.length > 0 && <ul className={css.receipts}>
      {run.items.map(item => <Receipt key={receiptKey(item)} workspaceId={workspaceId} item={item} state={state} actions={actions} t={t} />)}
    </ul>}
    {run.outcome === 'unchanged' && run.items.length === 0 && <p className={css.runNote}>
      {t('audit.unchangedNote', { turns: run.turnsReviewed })}
    </p>}
    {run.outcome === 'failed' && <p className={css.runErrorNote}>
      {failureNote(run, t)}
    </p>}
  </article>
}

/**
 * Render grouped continual-learning audit runs with status filtering and lazy source expansion.
 * @param props - current audit state, query actions, workspace identity, and locale.
 * @returns audit log panel body.
 */
export function AuditLog({ workspaceId, name, minTurns, minMinutes, state, actions, t }: AuditProps) {
  const [filter, setFilter] = useState<AuditFilter>('all')
  const runs = useMemo(() => buildDisplayRuns(state), [state])
  const counts = useMemo(() => ({
    all: runs.length,
    updated: runs.filter(run => run.outcome === 'updated').length,
    unchanged: runs.filter(run => run.outcome === 'unchanged').length,
    failed: runs.filter(run => run.outcome === 'failed').length,
  }), [runs])
  const filteredRuns = useMemo(() => (
    filter === 'all' ? runs : runs.filter(run => run.outcome === filter)
  ), [filter, runs])

  const filters: readonly { key: AuditFilter; label: string; count: number }[] = [
    { key: 'all', label: t('audit.filterAll'), count: counts.all },
    { key: 'updated', label: t('audit.filterUpdated'), count: counts.updated },
    { key: 'unchanged', label: t('audit.filterUnchanged'), count: counts.unchanged },
    { key: 'failed', label: t('audit.filterFailed'), count: counts.failed },
  ]

  return <section className={css.audit} aria-label={t('audit.region', { name })}>
    <div className={css.filterBar}>
      <div className={css.filterGroup} role="group" aria-label={t('audit.title')}>
        {filters.map(option => <button
          key={option.key}
          type="button"
          className={`${css.filterPill} ${filter === option.key ? css.filterPillActive : ''}`}
          aria-pressed={filter === option.key}
          onClick={() => { setFilter(option.key) }}
        >
          <span>{option.label}</span>
          {option.count > 0 && <span className={css.filterCount}>{option.count}</span>}
        </button>)}
      </div>
      <span className={css.privacyNote}>{t('audit.privacyNote')}</span>
    </div>

    {state.loading && runs.length === 0 && <div className={css.loading} role="status" aria-label={t('audit.loading')}>
      <StateDot state="ongoing" />
    </div>}

    {state.error && <div className={css.inlineError} role="alert">
      <span>{t('audit.loadError')}</span>
      <Button size="sm" onClick={() => { void actions.retry(workspaceId) }}>{t('retry')}</Button>
    </div>}

    {!state.loading && !state.error && runs.length === 0 && <div className={css.emptyState}>
      <p className={css.emptyTitle}>{t('audit.empty')}</p>
      {minTurns !== undefined && minMinutes !== undefined && <p className={css.emptyHint}>
        {t('audit.emptyHint', { turns: minTurns, minutes: minMinutes })}
      </p>}
    </div>}

    {!state.loading && runs.length > 0 && filteredRuns.length === 0 && <div className={css.emptyState}>
      <p className={css.emptyHint}>{t('audit.filterEmpty')}</p>
    </div>}

    {filteredRuns.length > 0 && <div className={css.runList}>
      {filteredRuns.map(run => <RunCard key={run.runId} workspaceId={workspaceId} run={run} state={state} actions={actions} t={t} />)}
    </div>}

    {state.nextCursor !== undefined && <div className={css.loadMoreRow}>
      <Button size="sm" disabled={state.loading} onClick={() => { void actions.loadMore(workspaceId) }}>{t('audit.more')}</Button>
    </div>}
  </section>
}
