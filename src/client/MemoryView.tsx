/** Read-only view of the active AGENTS.local.md managed continual-learning section. */
import { useMemo, useState } from 'react'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { LearningAuditItem } from '../types.ts'
import type { AuditActions, AuditWorkspaceState } from './audit-source.ts'
import { SourcesBox } from './AuditLog.tsx'
import type { LearningPanelProps } from './Panel.tsx'
import css from './Panel.module.css'

const MEMORY_CAP = 12

type MemoryViewProps = {
  workspaceId: WorkspaceId
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}

function receiptKey(item: LearningAuditItem): string {
  return `${item.sessionId}:${item.seq}`
}

function MemoryColumn({ workspaceId, title, type, bullets, lookup, state, actions, t }: {
  workspaceId: WorkspaceId
  title: string
  type: 'user_preference' | 'workspace_fact'
  bullets: readonly string[]
  lookup: ReadonlyMap<string, LearningAuditItem>
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}) {
  return <section className={css.memorySection}>
    <header className={css.memorySectionHeader}>
      <h3 className={css.memorySectionTitle}>{title}</h3>
      <span className={css.memoryCap}>{bullets.length} / {MEMORY_CAP}</span>
    </header>
    {bullets.length === 0 ? <p className={css.memorySectionEmpty}>—</p> : <ul className={css.memoryList}>
      {bullets.map((bullet, index) => {
        const matched = lookup.get(`${type}:${bullet}`)
        const expanded = matched !== undefined && state.sources[receiptKey(matched)] !== undefined
        return <li key={`${type}:${index}`} className={css.memoryItem}>
          <div className={css.memoryItemRow}>
            <span className={css.memoryBullet}>{bullet}</span>
            {matched !== undefined && <Button size="sm" aria-expanded={expanded} onClick={() => {
              if (!expanded) void actions.showSources(workspaceId, matched)
              else actions.hideSources(workspaceId, matched)
            }}>{t(expanded ? 'audit.hideSources' : 'audit.sources')}</Button>}
          </div>
          {matched !== undefined && <SourcesBox workspaceId={workspaceId} item={matched} state={state} actions={actions} t={t} />}
        </li>
      })}
    </ul>}
  </section>
}

/**
 * Render active preferences and workspace facts currently inside AGENTS.local.md.
 * @param props - workspace identity, audit/memory state, actions, and translator.
 * @returns memory snapshot tab content.
 */
export function MemoryView({ workspaceId, state, actions, t }: MemoryViewProps) {
  const [showRaw, setShowRaw] = useState(false)
  const memory = state.memory
  const data = memory?.error ? undefined : memory?.data

  const receiptLookup = useMemo(() => {
    const map = new Map<string, LearningAuditItem>()
    for (const item of state.items) {
      const key = `${item.type}:${item.text}`
      if (!map.has(key)) map.set(key, item)
    }
    for (const run of state.runs ?? []) {
      for (const item of run.items) {
        const key = `${item.type}:${item.text}`
        if (!map.has(key)) map.set(key, item)
      }
    }
    return map
  }, [state.items, state.runs])

  const hasContent = data !== undefined && (data.preferences.length > 0 || data.facts.length > 0)

  return <section className={css.memoryView} aria-label={t('memory.tab')}>
    <div className={css.memoryTop}>
      <p className={css.memorySubtitle}>{t('memory.subtitle')}</p>
      {data !== undefined && data.rawMarkdown.length > 0 && <Button
        size="sm"
        aria-expanded={showRaw}
        onClick={() => { setShowRaw(value => !value) }}
      >{t(showRaw ? 'memory.hideRaw' : 'memory.showRaw')}</Button>}
    </div>

    {memory?.loading && data === undefined && <div className={css.loading} role="status" aria-label={t('memory.loading')}>
      <StateDot state="ongoing" />
    </div>}

    {memory?.error && <div className={css.inlineError} role="alert">
      <span>{t('memory.loadError')}</span>
      {actions.loadMemory !== undefined && <Button size="sm" onClick={() => { void actions.loadMemory?.(workspaceId) }}>{t('retry')}</Button>}
    </div>}

    {showRaw && data !== undefined && data.rawMarkdown.length > 0 && <pre className={css.rawMarkdown}><code>{data.rawMarkdown}</code></pre>}

    {!memory?.loading && !memory?.error && data !== undefined && !hasContent && <div className={css.emptyState}>
      <p className={css.emptyHint}>{t('memory.empty')}</p>
    </div>}

    {hasContent && <div className={css.memoryGrid}>
      <MemoryColumn
        workspaceId={workspaceId}
        title={t('memory.preferencesTitle')}
        type="user_preference"
        bullets={data.preferences}
        lookup={receiptLookup}
        state={state}
        actions={actions}
        t={t}
      />
      <MemoryColumn
        workspaceId={workspaceId}
        title={t('memory.factsTitle')}
        type="workspace_fact"
        bullets={data.facts}
        lookup={receiptLookup}
        state={state}
        actions={actions}
        t={t}
      />
    </div>}
  </section>
}
