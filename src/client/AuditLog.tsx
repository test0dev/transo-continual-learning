/** Expandable receipts and permission-checked source messages for one workspace. */
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { LearningAuditItem } from '../types.ts'
import type { AuditActions, AuditWorkspaceState } from './audit-source.ts'
import type { LearningPanelProps } from './Panel.tsx'
import css from './Panel.module.css'

type AuditProps = {
  workspaceId: WorkspaceId
  name: string
  state: AuditWorkspaceState
  actions: AuditActions
  t: LearningPanelProps['t']
}

function Receipt({ workspaceId, item, state, actions, t }: Omit<AuditProps, 'name'> & { item: LearningAuditItem }) {
  const key = `${item.sessionId}:${item.seq}`
  const sources = state.sources[key]
  return <li className={css.receipt}>
    <div className={css.receiptMeta}>
      <span>{t(item.type === 'user_preference' ? 'audit.preference' : 'audit.fact')}</span>
      <time dateTime={new Date(item.time).toISOString()}>{new Date(item.time).toLocaleString()}</time>
    </div>
    <p className={css.memory}>{item.text}</p>
    <div className={css.model}>{t('audit.generatedBy', { provider: item.generatedBy.provider, model: item.generatedBy.model })}</div>
    <Button size="sm" aria-expanded={sources !== undefined} onClick={() => {
      if (sources === undefined) void actions.showSources(workspaceId, item)
      else actions.hideSources(workspaceId, item)
    }}>{t(sources === undefined ? 'audit.sources' : 'audit.hideSources')}</Button>
    {sources !== undefined && <div className={css.sources}>
      {sources.loading && <div className={css.loading} role="status" aria-label={t('audit.loadingSources')}><StateDot state="ongoing" /></div>}
      {sources.error && <div className={css.error} role="alert">
        {t('audit.sourcesError')} <Button size="sm" onClick={() => { void actions.showSources(workspaceId, item) }}>{t('retry')}</Button>
      </div>}
      {!sources.loading && !sources.error && sources.items.length === 0 && <p>{t('audit.unconfirmed')}</p>}
      {sources.items.map((source, index) => <div key={index} className={css.source}>
        {source.available ? <>
          <div className={css.sourceTitle}><span>{source.title || t('audit.untitled')}</span> · #{source.seq}</div>
          <blockquote className={css.excerpt}>{source.text}</blockquote>
        </> : <p>{t('audit.unavailable')}</p>}
      </div>)}
    </div>}
  </li>
}

/**
 * Render this workspace's lazy history and independently expanded source messages.
 * @param props - current receipts, query actions, workspace identity, and locale.
 * @returns inline audit region.
 */
export function AuditLog({ workspaceId, name, state, actions, t }: AuditProps) {
  return <section className={css.audit} aria-label={t('audit.region', { name })}>
    <div className={css.auditHeading}>
      <h3>{t('audit.title')}</h3>
      <Button size="sm" disabled={state.loading} onClick={() => { void actions.open(workspaceId) }}>{t('audit.refresh')}</Button>
    </div>
    {state.loading && <div className={css.loading} role="status" aria-label={t('audit.loading')}><StateDot state="ongoing" /></div>}
    {state.error && <div className={css.error} role="alert">
      {t('audit.loadError')} <Button size="sm" onClick={() => { void actions.retry(workspaceId) }}>{t('retry')}</Button>
    </div>}
    {!state.loading && !state.error && state.items.length === 0 && <p className={css.status}>{t('audit.empty')}</p>}
    <ul className={css.receipts}>
      {state.items.map(item => <Receipt key={`${item.sessionId}:${item.seq}`} workspaceId={workspaceId} item={item} state={state} actions={actions} t={t} />)}
    </ul>
    {state.nextCursor !== undefined && <Button size="sm" disabled={state.loading} onClick={() => { void actions.loadMore(workspaceId) }}>{t('audit.more')}</Button>}
  </section>
}
