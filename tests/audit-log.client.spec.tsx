// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types'
import { AuditLog } from '../src/client/AuditLog.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { LearningAuditItem, LearningRunId } from '../src/types.ts'
import type { AuditWorkspaceState } from '../src/client/audit-source.ts'

afterEach(cleanup)
const item: LearningAuditItem = {
  sessionId: 'chat-A' as SessionId, seq: 24 as SessionSeq, runId: 'run' as LearningRunId,
  time: 1000, type: 'user_preference', text: 'Keep English terms', generatedBy: { provider: 'example', model: 'model-A' },
}

it.each([en, zh])('shows receipt model and sources only when selected', (dictionary) => {
  const actions = {
    open: vi.fn(async () => {}), close: vi.fn(), loadMore: vi.fn(async () => {}), retry: vi.fn(async () => {}),
    showSources: vi.fn(async () => {}), hideSources: vi.fn(),
  }
  const props = { workspaceId: 'reading' as WorkspaceId, name: 'Reading', actions, t: makeTranslate(dictionary) }
  const state: AuditWorkspaceState = { items: [item], sources: {}, loading: false, error: false, nextCursor: item }
  const view = render(<AuditLog {...props} state={state} />)
  expect(screen.getByText('Keep English terms')).toBeTruthy()
  expect(screen.getByText(dictionary['audit.preference'])).toBeTruthy()
  expect(screen.getByText(/example \/ model-A/)).toBeTruthy()
  expect(actions.showSources).not.toHaveBeenCalled()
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
  const props = { workspaceId: 'reading' as WorkspaceId, name: 'Reading', actions, t: makeTranslate(zh) }
  const state: AuditWorkspaceState = { items: [], sources: {}, loading: false, error: false }
  const view = render(<AuditLog {...props} state={state} />)
  expect(screen.getByText('暂无新增记忆记录')).toBeTruthy()
  view.rerender(<AuditLog {...props} state={{ ...state, error: true }} />)
  fireEvent.click(screen.getByRole('button', { name: '重试' }))
  expect(actions.retry).toHaveBeenCalledExactlyOnceWith('reading')
  view.rerender(<AuditLog {...props} state={{ ...state, items: [item], sources: { 'chat-A:24': { items: [], loading: false, error: false } } }} />)
  expect(screen.getByText('来源未确认')).toBeTruthy()
})
