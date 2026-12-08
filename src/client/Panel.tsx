/** Workspace-scoped continual-learning controls. */
import { useState } from 'react'
import { Button, Input, Switch, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { LearningWorkspace, LearningUpdate } from '../types.ts'
import type { LearningSnapshot } from './source.ts'
import type { AuditActions, AuditSnapshot, AuditWorkspaceState } from './audit-source.ts'
import { AuditLog } from './AuditLog.tsx'
import type {} from './locales.ts'
import css from './Panel.module.css'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** Optional seat in hosts that expose automation page extensions. */
    'schedule.manager.extensions': { kind: 'list'; scope: 'root'; owner: {} }
  }
}

/** Host catalog and mutation callbacks bound by the slot renderer. */
export interface LearningInjected {
  readonly hooks: { readonly learning: HostObservable<LearningSnapshot>; readonly audit: HostObservable<AuditSnapshot> }
  readonly auditActions: AuditActions
  readonly refresh: () => Promise<void>
  readonly update: (request: LearningUpdate) => Promise<boolean>
}

/** Slot-derived controls and localized copy. */
export type LearningPanelProps = PropsRuntime<'schedule.manager.extensions'>
  & InjectFace<LearningInjected> & PropsLocale<'continualLearning'>

type RowProps = {
  workspace: LearningWorkspace
  t: LearningPanelProps['t']
  update: LearningInjected['update']
  audit: AuditWorkspaceState | undefined
  auditActions: AuditActions
}

function WorkspaceRow({ workspace, t, update, audit, auditActions }: RowProps) {
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState<{ turns: string; minutes: string; revision: number }>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = workspace.name || t('defaultWorkspace')
  const turns = draft?.turns ?? String(workspace.minTurns)
  const minutes = draft?.minutes ?? String(workspace.minMinutes)
  const positiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
  const conflict = draft !== undefined && draft.revision !== workspace.revision
  const valid = positiveInteger(turns) && positiveInteger(minutes)
  const changed = Number(turns) !== workspace.minTurns || Number(minutes) !== workspace.minMinutes
  const resultFailed = workspace.lastResult === 'failed' || workspace.error !== undefined
  const failureKey = workspace.error === 'memory-invalid' ? 'invalidMarkers'
    : workspace.error === 'FS_SANDBOX_DENIED' ? 'permissionDenied' : 'failed'
  const save = async (changes: Partial<Pick<LearningUpdate, 'enabled' | 'minTurns' | 'minMinutes'>>): Promise<void> => {
    setSaving(true)
    setFailed(false)
    try {
      const expectedRevision = changes.minTurns === undefined ? workspace.revision : draft?.revision ?? workspace.revision
      const ok = await update({ workspaceId: workspace.workspaceId, expectedRevision, ...changes })
      setFailed(!ok)
      if (ok && changes.minTurns !== undefined) setDraft(undefined)
      if (ok && changes.enabled === false) setExpanded(false)
    } finally {
      setSaving(false)
    }
  }
  return <div className={css.row} data-learning-workspace={workspace.workspaceId}>
    <div className={css.header}>
      <div className={css.identity}>
        <div className={css.name}>{name}</div>
        <div className={css.summary}>{t('summary', { turns: workspace.minTurns, minutes: workspace.minMinutes })}</div>
      </div>
      <div className={css.actions}>
        <Button size="sm" aria-expanded={audit !== undefined} onClick={() => {
          if (audit === undefined) void auditActions.open(workspace.workspaceId)
          else auditActions.close(workspace.workspaceId)
        }}>{t('audit.title')}</Button>
        {workspace.enabled && <Button size="sm" aria-expanded={expanded} onClick={() => { setExpanded(value => !value) }}>{t(expanded ? 'collapse' : 'configure')}</Button>}
        <span>{t(workspace.enabled ? 'enabled' : 'disabled')}</span>
        <Switch checked={workspace.enabled} disabled={saving} label={t('toggle', { name })} onChange={(enabled) => { void save({ enabled }) }} />
      </div>
    </div>
    {workspace.enabled && expanded && <>
      <form className={css.form} onSubmit={(event) => {
        event.preventDefault()
        if (valid && changed && !conflict) void save({ minTurns: Number(turns), minMinutes: Number(minutes) })
      }}>
        <label className={css.field}>
          {t('turns')}
          <Input type="number" min={1} step={1} value={turns} disabled={saving} onChange={(event) => {
            setDraft({ turns: event.target.value, minutes, revision: draft?.revision ?? workspace.revision })
          }} />
        </label>
        <label className={css.field}>
          {t('minutes')}
          <Input type="number" min={1} step={1} value={minutes} disabled={saving} onChange={(event) => {
            setDraft({ turns, minutes: event.target.value, revision: draft?.revision ?? workspace.revision })
          }} />
        </label>
        <Button type="submit" variant="primary" className={css.save} disabled={saving || !valid || !changed || conflict}>{t(saving ? 'saving' : 'save')}</Button>
      </form>
      {conflict && <div className={css.error} role="alert">
        {t('conflict')}
        <Button size="sm" onClick={() => { setDraft(undefined); setFailed(false) }}>{t('discard')}</Button>
      </div>}
      {!valid && <div className={css.error} role="alert">{t('invalid')}</div>}
      <p className={css.help}>{t('help')}</p>
      <div className={css.status}>{workspace.running ? t('running') : t('progress', { turns: workspace.turns, minimum: workspace.minTurns })}</div>
      {!resultFailed && <div className={css.status}>{t(workspace.lastResult ?? 'pending')}</div>}
    </>}
    {resultFailed && <div className={css.error} role="alert">{t(workspace.enabled && expanded ? failureKey : 'failed')}</div>}
    {failed && <div className={css.error} role="alert">{t('saveError')}</div>}
    {audit !== undefined && <AuditLog workspaceId={workspace.workspaceId} name={name} state={audit} actions={auditActions} t={t} />}
  </div>
}

/**
 * Render independent learning settings for each user workspace.
 * @param props - framework-bound catalog, actions, and dictionary.
 * @returns workspace controls with retained rows on query failure.
 */
export function LearningPanel({ useLearning, useAudit, auditActions, refresh, update, t, standalone = false }: LearningPanelProps & { standalone?: boolean }) {
  const snapshot = useLearning(value => value)
  const audit = useAudit(value => value)
  const Heading = standalone ? 'h1' : 'h2'
  return <section className={standalone ? css.pageContent : css.panel} aria-label={t('title')}>
    <Heading className={standalone ? css.pageTitle : css.heading}>{t('title')}</Heading>
    <p className={css.description}>{t('description')}</p>
    {snapshot.loading && snapshot.workspaces.length === 0 && <div className={css.loading} role="status" aria-label={t('loading')}><StateDot state="ongoing" /></div>}
    {snapshot.error && <div className={css.error} role="alert">{t('loadError')} <Button size="sm" onClick={() => { void refresh() }}>{t('retry')}</Button></div>}
    {!snapshot.loading && !snapshot.error && snapshot.workspaces.length === 0 && <p>{t('empty')}</p>}
    {snapshot.workspaces.map(workspace => <WorkspaceRow
      key={workspace.workspaceId} workspace={workspace} t={t} update={update}
      audit={audit[workspace.workspaceId]} auditActions={auditActions}
    />)}
  </section>
}
