// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowAllAccess, contextMenuHook, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { LearningPanel, type LearningPanelProps } from '../src/client/Panel.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { LearningWorkspace } from '../src/types.ts'

const workspace = (workspaceId: string): LearningWorkspace => ({ workspaceId: workspaceId as WorkspaceId, name: workspaceId, path: `/tmp/${workspaceId}`, enabled: true, minTurns: 10, minMinutes: 120, turns: 0, running: false, revision: 1 })

afterEach(cleanup)

function mount(initial: Partial<LearningWorkspace> = {}, dictionary: typeof en | typeof zh = zh) {
  const update = vi.fn<LearningPanelProps['update']>(async () => true)
  const auditActions = {
    open: vi.fn(async () => {}), close: vi.fn(), loadMore: vi.fn(async () => {}), retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}), hideSources: vi.fn(),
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
    refresh: async () => {}, update,
    t: makeTranslate(dictionary),
  }
  const view = render(<LearningPanel {...props} />)
  return {
    update, auditActions,
    changeRevision: () => { rows[0] = { ...rows[0]!, revision: 2 }; view.rerender(<LearningPanel {...props} />) },
  }
}

describe('workspace learning controls', () => {
  it('opens audit history for a disabled workspace without changing its switch', async () => {
    const { auditActions, update } = mount()
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: '审计日志' })[1]!) })
    expect(auditActions.open).toHaveBeenCalledExactlyOnceWith('临时讨论')
    expect(update).not.toHaveBeenCalled()
  })

  it.each([en, zh])('shows one localized permission failure after expanding the workspace', (dictionary) => {
    mount({ lastResult: 'failed', error: 'FS_SANDBOX_DENIED' }, dictionary)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toBe(dictionary.failed)
    fireEvent.click(screen.getByRole('button', { name: dictionary.configure }))
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toBe(dictionary.permissionDenied)
    expect(screen.queryByText(dictionary.failed)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: dictionary.collapse }))
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toBe(dictionary.failed)
  })

  it.each([
    { error: 'memory-invalid', expected: zh.invalidMarkers },
    { error: 'unexpected-error', expected: zh.failed },
    { expected: zh.failed },
  ])('shows a single failure for $error', ({ error, expected }) => {
    mount({ lastResult: 'failed', ...error === undefined ? {} : { error } })
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toBe(expected)
  })

  it('saves edited thresholds only to the selected user workspace', async () => {
    const { update } = mount()
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    fireEvent.change(screen.getByLabelText('最少完成回合'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('最短运行间隔（分钟）'), { target: { value: '1' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '保存修改' })) })
    expect(update).toHaveBeenCalledExactlyOnceWith({ workspaceId: '论文阅读', expectedRevision: 1, minTurns: 2, minMinutes: 1 })
  })

  it('requires a stale draft to be discarded before another save', () => {
    const { changeRevision } = mount()
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    fireEvent.change(screen.getByLabelText('最少完成回合'), { target: { value: '2' } })
    changeRevision()
    expect(screen.getByRole('button', { name: '保存修改' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('配置已在其他位置修改')
    fireEvent.click(screen.getByRole('button', { name: '放弃修改' }))
    expect(screen.getByLabelText<HTMLInputElement>('最少完成回合').value).toBe('10')
  })

  it('toggles a disabled workspace without changing its thresholds', async () => {
    const { update } = mount()
    await act(async () => { fireEvent.click(screen.getByRole('switch', { name: '临时讨论的持续学习' })) })
    expect(update).toHaveBeenCalledExactlyOnceWith({ workspaceId: '临时讨论', expectedRevision: 1, enabled: true })
  })

  it('retains the draft when saving fails and rejects non-positive thresholds', async () => {
    const { update } = mount()
    update.mockResolvedValue(false)
    fireEvent.click(screen.getByRole('button', { name: '配置' }))
    fireEvent.change(screen.getByLabelText('最少完成回合'), { target: { value: '0' } })
    expect(screen.getByRole('button', { name: '保存修改' }).hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('最少完成回合'), { target: { value: '2' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '保存修改' })) })
    expect(screen.getByLabelText<HTMLInputElement>('最少完成回合').value).toBe('2')
    expect(screen.getByRole('alert').textContent).toContain('无法保存')
  })
})
