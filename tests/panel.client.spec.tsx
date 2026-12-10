// @vitest-environment jsdom
import { StrictMode, useSyncExternalStore } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowAllAccess, contextMenuHook, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import { createAuditSource } from '../src/client/audit-source.ts'
import { LearningPanel, type LearningPanelProps } from '../src/client/Panel.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { LearningRunId, LearningWorkspace } from '../src/types.ts'

const workspace = (workspaceId: string): LearningWorkspace => ({
  workspaceId: workspaceId as WorkspaceId,
  name: workspaceId,
  path: `/tmp/${workspaceId}`,
  enabled: true,
  minTurns: 10,
  minMinutes: 120,
  turns: 0,
  running: false,
  revision: 1,
})

afterEach(cleanup)

function mount(initial: Partial<LearningWorkspace> = {}, dictionary: typeof en | typeof zh = zh) {
  const update = vi.fn<LearningPanelProps['update']>(async () => true)
  const auditActions = {
    open: vi.fn(async () => {}),
    close: vi.fn(),
    loadMore: vi.fn(async () => {}),
    retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}),
    hideSources: vi.fn(),
    loadMemory: vi.fn(async () => {}),
  }
  const rows = [{ ...workspace('论文阅读'), ...initial }, { ...workspace('临时讨论'), enabled: false }]
  const props: LearningPanelProps = {
    ...allowAllAccess,
    usePanelInfo: select => select({ activePanelId: null }),
    useSessions: select => select({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }),
    useWorkspaces: select => select({ items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }),
    useSessionStatus: select => select(new Map()),
    useSessionRetainInfo: () => undefined,
    useResource: () => { throw new Error('Learning settings do not load document resources') },
    useContextMenu: contextMenuHook(),
    useLearning: select => select({ workspaces: rows, loading: false, error: false }),
    useAudit: select => select({}),
    auditActions,
    refresh: async () => {},
    update,
    t: makeTranslate(dictionary),
  }
  const view = render(<LearningPanel {...props} />)
  return {
    update,
    auditActions,
    changeRevision: () => { rows[0] = { ...rows[0]!, revision: 2 }; view.rerender(<LearningPanel {...props} />) },
  }
}

describe('streamlined continual-learning panel', () => {
  it('auto-loads audit history for selected workspace and switches to a disabled workspace without toggling it', async () => {
    const { auditActions, update } = mount()
    expect(auditActions.open).toHaveBeenCalledWith('论文阅读')
    await act(async () => {
      fireEvent.change(screen.getByLabelText(zh.workspaceLabel), { target: { value: '临时讨论' } })
    })
    expect(auditActions.open).toHaveBeenCalledWith('临时讨论')
    expect(update).not.toHaveBeenCalled()
  })

  it('loads current memory snapshot lazily when switching to the memory tab', async () => {
    const { auditActions } = mount()
    expect(auditActions.loadMemory).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: zh['memory.tab'] }))
    })
    expect(auditActions.loadMemory).toHaveBeenCalledWith('论文阅读')
  })

  it.each([en, zh])('shows localized permission failure banner with retained notice', (dictionary) => {
    mount({ lastResult: 'failed', error: 'FS_SANDBOX_DENIED' }, dictionary)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(dictionary.permissionDenied)
    expect(alert.textContent).toContain(dictionary.failedRetained)
  })

  it.each([
    { error: 'memory-invalid', expected: zh.invalidMarkers },
    { error: 'unexpected-error', expected: zh.failed },
    { expected: zh.failed },
  ])('shows a single failure banner for $error', ({ error, expected }) => {
    mount({ lastResult: 'failed', ...error === undefined ? {} : { error } })
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toContain(expected)
  })

  it('saves edited OR thresholds only to the selected workspace', async () => {
    const { update } = mount()
    fireEvent.click(screen.getByRole('button', { name: zh.configure }))
    fireEvent.change(screen.getByLabelText(zh.turns), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText(zh.minutes), { target: { value: '60' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: zh.save })) })
    expect(update).toHaveBeenCalledExactlyOnceWith({ workspaceId: '论文阅读', expectedRevision: 1, minTurns: 5, minMinutes: 60 })
  })

  it('requires a stale draft to be discarded before another save', () => {
    const { changeRevision } = mount()
    fireEvent.click(screen.getByRole('button', { name: zh.configure }))
    fireEvent.change(screen.getByLabelText(zh.turns), { target: { value: '2' } })
    changeRevision()
    expect(screen.getByRole('button', { name: zh.save }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain(zh.conflict)
    fireEvent.click(screen.getByRole('button', { name: zh.discard }))
    expect(screen.getByLabelText<HTMLInputElement>(zh.turns).value).toBe('10')
  })

  it('toggles a disabled workspace without changing its thresholds', async () => {
    const { update } = mount()
    fireEvent.change(screen.getByLabelText(zh.workspaceLabel), { target: { value: '临时讨论' } })
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: '临时讨论的持续学习' })) })
    expect(update).toHaveBeenCalledExactlyOnceWith({ workspaceId: '临时讨论', expectedRevision: 1, enabled: true })
  })

  it('retains the draft when saving fails and rejects non-positive thresholds', async () => {
    const { update } = mount()
    update.mockResolvedValue(false)
    fireEvent.click(screen.getByRole('button', { name: zh.configure }))
    fireEvent.change(screen.getByLabelText(zh.turns), { target: { value: '0' } })
    expect(screen.getByRole('button', { name: zh.save }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText(zh.turns), { target: { value: '2' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: zh.save })) })
    expect(screen.getByLabelText<HTMLInputElement>(zh.turns).value).toBe('2')
    expect(screen.getByRole('alert').textContent).toContain(zh.saveError)
  })

  it('retains loaded audit history under React StrictMode remounts', async () => {
    const audit = vi.fn(async () => ({
      items: [{
        sessionId: 'chat-1' as SessionId,
        seq: 1 as SessionSeq,
        time: 1000,
        runId: 'run-strict' as LearningRunId,
        type: 'user_preference' as const,
        text: 'Use pnpm in StrictMode',
        generatedBy: { provider: 'openai', model: 'gpt-test' },
      }],
    }))
    const store = createAuditSource({ audit, auditSources: vi.fn(async () => []) })
    const rows = [workspace('论文阅读')]
    const props: LearningPanelProps = {
      ...allowAllAccess,
      usePanelInfo: select => select({ activePanelId: null }),
      useSessions: select => select({ ids: [], byId: {}, phase: 'ready', projectionsBySession: {} }),
      useWorkspaces: select => select({ items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }),
      useSessionStatus: select => select(new Map()),
      useSessionRetainInfo: () => undefined,
      useResource: () => { throw new Error('Learning settings do not load document resources') },
      useContextMenu: contextMenuHook(),
      useLearning: select => select({ workspaces: rows, loading: false, error: false }),
      useAudit: select => select(useSyncExternalStore(store.source.subscribe, store.source.getSnapshot)),
      auditActions: store.actions,
      refresh: async () => {},
      update: async () => true,
      t: makeTranslate(zh),
    }
    render(<StrictMode><LearningPanel {...props} /></StrictMode>)
    await waitFor(() => {
      expect(screen.getByText('Use pnpm in StrictMode')).toBeTruthy()
    })
  })
})
