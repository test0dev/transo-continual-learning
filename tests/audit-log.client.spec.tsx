// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import { AuditLog } from '../src/client/AuditLog.tsx'
import { MemoryView } from '../src/client/MemoryView.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { LearningAuditItem, LearningAuditRun, LearningRunId } from '../src/types.ts'
import type { AuditWorkspaceState } from '../src/client/audit-source.ts'

afterEach(cleanup)

const item: LearningAuditItem = {
  sessionId: 'chat-A' as SessionId, seq: 24 as SessionSeq, runId: 'run-updated' as LearningRunId,
  time: 1000, type: 'user_preference', text: 'Keep English terms', generatedBy: { provider: 'example', model: 'model-A' },
}

const sampleRuns: readonly LearningAuditRun[] = [
  {
    runId: 'run-updated' as LearningRunId, startedAt: 1000, finishedAt: 3000, outcome: 'updated',
    turnsReviewed: 10, minTurns: 10, minMinutes: 120, triggerReason: 'turns',
    addedPreferences: 1, addedFacts: 0, items: [item],
  },
  {
    runId: 'run-unchanged' as LearningRunId, startedAt: 500, finishedAt: 2000, outcome: 'unchanged',
    turnsReviewed: 3, minTurns: 10, minMinutes: 120, triggerReason: 'interval',
    addedPreferences: 0, addedFacts: 0, items: [],
  },
  {
    runId: 'run-failed' as LearningRunId, startedAt: 100, finishedAt: 1000, outcome: 'failed',
    turnsReviewed: 4, minTurns: 10, minMinutes: 120, triggerReason: 'turns',
    addedPreferences: 0, addedFacts: 0, errorCode: 'FS_SANDBOX_DENIED', items: [],
  },
]

it.each([en, zh])('renders grouped runs, filters by outcome, and expands sources only when clicked', (dictionary) => {
  const actions = {
    open: vi.fn(async () => {}), close: vi.fn(), loadMore: vi.fn(async () => {}), retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}), hideSources: vi.fn(), loadMemory: vi.fn(async () => {}),
  }
  const props = { workspaceId: 'reading' as WorkspaceId, name: 'Reading', minTurns: 10, minMinutes: 120, actions, t: makeTranslate(dictionary) }
  const state: AuditWorkspaceState = { items: [item], runs: sampleRuns, sources: {}, loading: false, error: false, nextCursor: item }
  const view = render(<AuditLog {...props} state={state} />)
  expect(screen.getByText('Keep English terms')).toBeTruthy()
  expect(screen.getByText(dictionary['audit.preference'])).toBeTruthy()
  expect(screen.getByText('model-A')).toBeTruthy()
  expect(actions.showSources).not.toHaveBeenCalled()

  // Filter pills narrow visible run cards without a search box.
  fireEvent.click(screen.getByRole('button', { name: new RegExp(dictionary['audit.filterFailed']) }))
  expect(screen.queryByText('Keep English terms')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: new RegExp(dictionary['audit.filterAll']) }))
  expect(screen.getByText('Keep English terms')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: dictionary['audit.sources'] }))
  expect(actions.showSources).toHaveBeenCalledExactlyOnceWith('reading', item)
  fireEvent.click(screen.getByRole('button', { name: dictionary['audit.more'] }))
  expect(actions.loadMore).toHaveBeenCalledExactlyOnceWith('reading')

  view.rerender(<AuditLog {...props} state={{ ...state, sources: { 'chat-A:24': { loading: false, error: false, items: [
    { available: true, title: 'Original preferences', seq: 8 as SessionSeq, text: 'Please preserve English terminology' },
    { available: false },
  ] } } }} />)
  const receipt = screen.getByRole('listitem')
  expect(within(receipt).getByText('Original preferences')).toBeTruthy()
  expect(within(receipt).getByText('Please preserve English terminology')).toBeTruthy()
  expect(within(receipt).getByText(dictionary['audit.unavailable'])).toBeTruthy()
})

it('localizes empty, failed, and unconfirmed source states', () => {
  const actions = {
    open: vi.fn(async () => {}), close: vi.fn(), loadMore: vi.fn(async () => {}), retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}), hideSources: vi.fn(),
  }
  const props = { workspaceId: 'reading' as WorkspaceId, name: 'Reading', minTurns: 10, minMinutes: 120, actions, t: makeTranslate(zh) }
  const state: AuditWorkspaceState = { items: [], sources: {}, loading: false, error: false }
  const view = render(<AuditLog {...props} state={state} />)
  expect(screen.getByText(zh['audit.empty'])).toBeTruthy()
  view.rerender(<AuditLog {...props} state={{ ...state, error: true }} />)
  fireEvent.click(screen.getByRole('button', { name: zh.retry }))
  expect(actions.retry).toHaveBeenCalledExactlyOnceWith('reading')
  view.rerender(<AuditLog {...props} state={{ ...state, items: [item], sources: { 'chat-A:24': { items: [], loading: false, error: false } } }} />)
  expect(screen.getByText(zh['audit.unconfirmed'])).toBeTruthy()
})

it('renders current memory columns, toggles raw markdown, and opens matched receipt sources', () => {
  const actions = {
    open: vi.fn(async () => {}), close: vi.fn(), loadMore: vi.fn(async () => {}), retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}), hideSources: vi.fn(), loadMemory: vi.fn(async () => {}),
  }
  const state: AuditWorkspaceState = {
    items: [item],
    sources: {},
    loading: false,
    error: false,
    memory: {
      loading: false,
      error: false,
      data: {
        preferences: ['Keep English terms'],
        facts: ['Build outputs to lib/index.js'],
        rawMarkdown: '<!-- continual-learning:begin -->\n- Keep English terms\n<!-- continual-learning:end -->',
        exists: true,
      },
    },
  }
  render(<MemoryView workspaceId={'reading' as WorkspaceId} state={state} actions={actions} t={makeTranslate(zh)} />)
  expect(screen.getByText('Keep English terms')).toBeTruthy()
  expect(screen.getByText('Build outputs to lib/index.js')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: zh['memory.showRaw'] }))
  expect(screen.getByText(/continual-learning:begin/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: zh['audit.sources'] }))
  expect(actions.showSources).toHaveBeenCalledExactlyOnceWith('reading', item)
})

it('hides stale memory content when memory snapshot reports an error', () => {
  const actions = {
    open: vi.fn(async () => {}), close: vi.fn(), loadMore: vi.fn(async () => {}), retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}), hideSources: vi.fn(), loadMemory: vi.fn(async () => {}),
  }
  const state: AuditWorkspaceState = {
    items: [],
    sources: {},
    loading: false,
    error: false,
    memory: {
      loading: false,
      error: true,
      data: {
        preferences: ['Secret preference'],
        facts: ['Secret fact'],
        rawMarkdown: '<!-- continual-learning:begin -->\n- Secret preference\n<!-- continual-learning:end -->',
        exists: true,
      },
    },
  }
  render(<MemoryView workspaceId={'reading' as WorkspaceId} state={state} actions={actions} t={makeTranslate(zh)} />)
  expect(screen.getByRole('alert').textContent).toContain(zh['memory.loadError'])
  expect(screen.queryByText('Secret preference')).toBeNull()
  expect(screen.queryByText('Secret fact')).toBeNull()
  expect(screen.queryByRole('button', { name: zh['memory.showRaw'] })).toBeNull()
})
