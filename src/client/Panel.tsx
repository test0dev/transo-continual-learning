/** Streamlined workspace-scoped continual-learning panel with grouped Audit Log and Current Memory tabs. */
import { useEffect, useRef, useState } from 'react'
import { Button, Input, Switch, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { LearningWorkspace, LearningUpdate } from '../types.ts'
import type { LearningSnapshot } from './source.ts'
import type { AuditActions, AuditSnapshot, AuditWorkspaceState } from './audit-source.ts'
import { AuditLog } from './AuditLog.tsx'
import { MemoryView } from './MemoryView.tsx'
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

type ActiveTab = 'audit' | 'memory'

const EMPTY_AUDIT: AuditWorkspaceState = {
  loading: false,
  error: false,
  items: [],
  sources: {},
}

function positiveInteger(value: string): boolean {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0
}

type WorkspacePanelProps = {
  workspaces: readonly LearningWorkspace[]
  workspace: LearningWorkspace
  onSelectWorkspace: (workspaceId: WorkspaceId) => void
  t: LearningPanelProps['t']
  refresh: LearningInjected['refresh']
  update: LearningInjected['update']
  audit: AuditWorkspaceState | undefined
  auditActions: AuditActions
  standalone: boolean
}

function WorkspacePanel({
  workspaces, workspace, onSelectWorkspace, t, refresh, update, audit, auditActions, standalone,
}: WorkspacePanelProps) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<ActiveTab>('audit')
  const [draft, setDraft] = useState<{ turns: string; minutes: string; revision: number }>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const openedRef = useRef<Set<string>>(new Set())
  const memoryLoadedRef = useRef<Set<string>>(new Set())

  const name = workspace.name || t('defaultWorkspace')
  const turns = draft?.turns ?? String(workspace.minTurns)
  const minutes = draft?.minutes ?? String(workspace.minMinutes)
  const conflict = draft !== undefined && draft.revision !== workspace.revision
  const valid = positiveInteger(turns) && positiveInteger(minutes)
  const changed = Number(turns) !== workspace.minTurns || Number(minutes) !== workspace.minMinutes
  const resultFailed = workspace.lastResult === 'failed' || workspace.error !== undefined
  const failureKey = workspace.error === 'memory-invalid'
    ? 'invalidMarkers'
    : workspace.error === 'FS_SANDBOX_DENIED'
      ? 'permissionDenied'
      : 'failed'

  const auditState = audit ?? EMPTY_AUDIT
  const auditCount = auditState.runs !== undefined ? auditState.runs.length : auditState.items.length
  const memoryData = auditState.memory?.error ? undefined : auditState.memory?.data
  const memoryCount = memoryData !== undefined ? memoryData.preferences.length + memoryData.facts.length : undefined

  useEffect(() => {
    const key = String(workspace.workspaceId)
    if (audit === undefined && !openedRef.current.has(key)) {
      openedRef.current.add(key)
      void auditActions.open(workspace.workspaceId)
    }
    return () => {
      openedRef.current.delete(key)
    }
  }, [audit, auditActions, workspace.workspaceId])

  useEffect(() => {
    const key = String(workspace.workspaceId)
    if (activeTab === 'memory' && audit?.memory === undefined && auditActions.loadMemory !== undefined && !memoryLoadedRef.current.has(key)) {
      memoryLoadedRef.current.add(key)
      void auditActions.loadMemory(workspace.workspaceId)
    }
    return () => {
      memoryLoadedRef.current.delete(key)
    }
  }, [activeTab, audit?.memory, auditActions, workspace.workspaceId])

  const save = async (changes: Partial<Pick<LearningUpdate, 'enabled' | 'minTurns' | 'minMinutes'>>): Promise<void> => {
    setSaving(true)
    setFailed(false)
    try {
      const expectedRevision = changes.minTurns === undefined ? workspace.revision : draft?.revision ?? workspace.revision
      const ok = await update({ workspaceId: workspace.workspaceId, expectedRevision, ...changes })
      setFailed(!ok)
      if (ok && changes.minTurns !== undefined) setDraft(undefined)
      if (ok && changes.enabled === false) setSettingsOpen(false)
    } finally {
      setSaving(false)
    }
  }

  const handleRefresh = (): void => {
    void refresh()
    void auditActions.open(workspace.workspaceId)
    if (activeTab === 'memory' || audit?.memory !== undefined) {
      void auditActions.loadMemory?.(workspace.workspaceId)
    }
  }

  const statusTone = !workspace.enabled
    ? css.statusDisabled
    : workspace.running
      ? css.statusRunning
      : resultFailed
        ? css.statusFailed
        : css.statusActive
  const statusLabel = !workspace.enabled
    ? t('statusDisabled')
    : workspace.running
      ? t('statusRunning')
      : resultFailed
        ? t('statusFailed')
        : t('statusActive')

  const Heading = standalone ? 'h1' : 'h2'

  return <div className={css.workspaceShell} data-learning-workspace={workspace.workspaceId}>
    <header className={css.topHeader}>
      <div className={css.topIdentity}>
        <div className={css.titleRow}>
          <Heading className={standalone ? css.pageTitle : css.heading}>{t('title')}</Heading>
          <span className={`${css.statusBadge} ${statusTone}`}>
            <span className={css.statusDot} aria-hidden="true" />
            {statusLabel}
          </span>
        </div>
        <p className={css.description}>{t('description', { turns: workspace.minTurns, minutes: workspace.minMinutes })}</p>
      </div>
      <div className={css.topControls}>
        {workspaces.length > 1 ? <select
          className={css.workspaceSelect}
          aria-label={t('workspaceLabel')}
          value={workspace.workspaceId}
          onChange={(event) => { onSelectWorkspace(event.target.value as WorkspaceId) }}
        >
          {workspaces.map(item => <option key={item.workspaceId} value={item.workspaceId}>
            {item.name || t('defaultWorkspace')}
          </option>)}
        </select> : <span className={css.workspacePill}>{name}</span>}
        {workspace.enabled && <Button size="sm" aria-expanded={settingsOpen} onClick={() => { setSettingsOpen(value => !value) }}>
          {t(settingsOpen ? 'collapse' : 'configure')}
        </Button>}
        <Switch
          checked={workspace.enabled}
          disabled={saving}
          label={t('toggle', { name })}
          onChange={(enabled) => { void save({ enabled }) }}
        />
      </div>
    </header>

    {workspace.enabled && settingsOpen && <section className={css.settingsDrawer} aria-label={t('configure')}>
      <p className={css.help}>{t('help')}</p>
      <form className={css.ruleForm} onSubmit={(event) => {
        event.preventDefault()
        if (valid && changed && !conflict) void save({ minTurns: Number(turns), minMinutes: Number(minutes) })
      }}>
        <label className={css.field}>
          <span>{t('turns')}</span>
          <Input type="number" min={1} step={1} value={turns} disabled={saving} onChange={(event) => {
            setDraft({ turns: event.target.value, minutes, revision: draft?.revision ?? workspace.revision })
          }} />
        </label>
        <span className={css.orPill}>{t('or')}</span>
        <label className={css.field}>
          <span>{t('minutes')}</span>
          <Input type="number" min={1} step={1} value={minutes} disabled={saving} onChange={(event) => {
            setDraft({ turns, minutes: event.target.value, revision: draft?.revision ?? workspace.revision })
          }} />
        </label>
        <Button type="submit" variant="primary" className={css.save} disabled={saving || !valid || !changed || conflict}>
          {t(saving ? 'saving' : 'save')}
        </Button>
      </form>
      {conflict && <div className={css.inlineError} role="alert">
        <span>{t('conflict')}</span>
        <Button size="sm" onClick={() => { setDraft(undefined); setFailed(false) }}>{t('discard')}</Button>
      </div>}
      {!valid && <div className={css.inlineError} role="alert">{t('invalid')}</div>}
    </section>}

    {resultFailed && <div className={css.errorBanner} role="alert">
      <strong>{t(failureKey)}</strong>
      <span>{t('failedRetained')}</span>
    </div>}

    {failed && <div className={css.errorBanner} role="alert">{t('saveError')}</div>}

    <div className={css.mainCard}>
      <div className={css.tabBar}>
        <div className={css.tabList} role="tablist" aria-label={t('title')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            className={`${css.tabButton} ${activeTab === 'audit' ? css.tabButtonActive : ''}`}
            onClick={() => { setActiveTab('audit') }}
          >
            <span>{t('audit.title')}</span>
            {auditCount > 0 && <span className={css.tabCount}>{auditCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'memory'}
            className={`${css.tabButton} ${activeTab === 'memory' ? css.tabButtonActive : ''}`}
            onClick={() => {
              setActiveTab('memory')
              if (audit?.memory === undefined) void auditActions.loadMemory?.(workspace.workspaceId)
            }}
          >
            <span>{t('memory.tab')}</span>
            {memoryCount !== undefined && <span className={css.tabCount}>{memoryCount}</span>}
          </button>
        </div>
        <Button size="sm" disabled={auditState.loading} onClick={handleRefresh}>{t('audit.refresh')}</Button>
      </div>

      <div className={css.tabPanel} role="tabpanel">
        {activeTab === 'audit' ? <AuditLog
          workspaceId={workspace.workspaceId}
          name={name}
          minTurns={workspace.minTurns}
          minMinutes={workspace.minMinutes}
          state={auditState}
          actions={auditActions}
          t={t}
        /> : <MemoryView
          workspaceId={workspace.workspaceId}
          state={auditState}
          actions={auditActions}
          t={t}
        />}
      </div>
    </div>
  </div>
}

/**
 * Render workspace-scoped continual-learning settings, Audit Log, and active AGENTS.local.md memory.
 * @param props - framework-bound catalog, actions, and dictionary.
 * @returns streamlined continual-learning panel.
 */
export function LearningPanel({ useLearning, useAudit, auditActions, refresh, update, t, standalone = false }: LearningPanelProps & { standalone?: boolean }) {
  const snapshot = useLearning(value => value)
  const audit = useAudit(value => value)
  const [selectedId, setSelectedId] = useState<WorkspaceId | undefined>()
  const selected = snapshot.workspaces.find(item => item.workspaceId === selectedId) ?? snapshot.workspaces[0]
  const Heading = standalone ? 'h1' : 'h2'

  return <section className={standalone ? css.pageContent : css.panel} aria-label={t('title')}>
    {selected === undefined && <>
      <Heading className={standalone ? css.pageTitle : css.heading}>{t('title')}</Heading>
      <p className={css.description}>{t('description', { turns: 10, minutes: 120 })}</p>
    </>}
    {snapshot.loading && snapshot.workspaces.length === 0 && <div className={css.loading} role="status" aria-label={t('loading')}>
      <StateDot state="ongoing" />
    </div>}
    {snapshot.error && <div className={css.errorBanner} role="alert">
      <span>{t('loadError')}</span>
      <Button size="sm" onClick={() => { void refresh() }}>{t('retry')}</Button>
    </div>}
    {!snapshot.loading && !snapshot.error && snapshot.workspaces.length === 0 && <p className={css.emptyHint}>{t('empty')}</p>}
    {selected !== undefined && <WorkspacePanel
      key={selected.workspaceId}
      workspaces={snapshot.workspaces}
      workspace={selected}
      onSelectWorkspace={setSelectedId}
      t={t}
      refresh={refresh}
      update={update}
      audit={audit[selected.workspaceId]}
      auditActions={auditActions}
      standalone={standalone}
    />}
  </section>
}
