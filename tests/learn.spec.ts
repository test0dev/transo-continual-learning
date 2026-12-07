import * as SessionApi from '@deepseek-ai/dsh-session'
import { readLearningRecord } from '../src/records.ts'
/** Model extraction keeps source text in its owner chat and records reconstructable request references. */
import { expect, it, onTestFinished, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'
import { WorkspaceId } from '@deepseek-ai/dsh-workspace'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import { SandboxedFileSystem } from '@deepseek-ai/dsh-fs-sandbox'
import SandboxPolicyService, { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { assertWorkspaceOutsideTemp, outsideTempWorkspaceParent } from '../../../../scripts/snapshot-workspace-parent.ts'
import { learn, redactSensitiveInput } from '../src/learn.ts'
import type { LearningRunId } from '../src/types.ts'

const runId = brandString<LearningRunId>('learning-run')
const workspaceId = WorkspaceId('learning-workspace')

it('logs source references before dispatch and writes only the managed memory target', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-learning-llm-'))
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await ctx.plugin(SessionStore)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SandboxPolicyService, { mode: 'workspace-write', workspaceRoot: root })
  await ctx.plugin(LocalFileSystem, { cwd: root })
  const session = ctx.sessions.create(SessionId('learning-test'), { meta: { cwd: root } })
  const owner = ctx.sessions.create(SessionId('source-chat'))
  const text = '以后请保留英文术语'
  const source = owner.append('user/message', createUserMessage({
    content: [{ type: 'text', text }], source: { kind: 'user' },
  }), { surfaceOp: 'append' })
  session.append('request/header', { header: { config: { provider: 'test', model: 'test-model' } }, reason: 'initial' })
  const payload = JSON.stringify({ preferences: [{ text: '保留英文术语', sources: ['S1'] }], facts: [] })
  class Adapter extends LlmAdapter {
    override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
      expect(options.purpose).toBe('continual-learning')
      expect(options.sessionId).toBeUndefined()
      expect(options.tools).toBeUndefined()
      const event = session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).findLast(item => item.type === 'plugin:transo-continual-learning/request')
      if (event?.type !== 'plugin:transo-continual-learning/request') throw new Error('request was not logged before dispatch')
      expect(event.ignorable).toBe(true)
      expect(event.data.system).toBe(options.system)
      expect(event.data.sources).toEqual([{ sessionId: owner.id, seq: source.seq, start: 0, end: text.length }])
      expect(event.data.inputFormat).toBe(2)
      const reconstructed = JSON.stringify({ existing: event.data.existing, userMessages: [{ id: 'S1', text }] })
      const block = options.messages[0]?.content[0]
      expect(block?.type === 'text' && block.text).toBe(reconstructed)
      const expected = JSON.parse(await readFile(new URL('./expected/learning.json', import.meta.url), 'utf8')) as { system: string; input: object }
      expect(event.data.system).toBe(expected.system)
      if (event.data.existing.preferences.length === 0) expect(JSON.parse(reconstructed)).toEqual(expected.input)
      yield { type: 'text-delta', index: 0, text: payload }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['test'], new Adapter())
  const result = await learn(ctx, {
    runId, workspaceId, session, workspacePath: root, texts: [text], sources: [{ sessionId: owner.id, seq: source.seq }],
    signal: new AbortController().signal, assertCurrent: () => {},
  }, { maxInputBytes: 65536, maxOutputTokens: 2048, timeoutMs: 10000 })
  expect(result).toEqual({ changed: true, addedPreferences: 1, addedFacts: 0 })
  const receipts = session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/memory-change')
  expect(receipts).toHaveLength(1)
  expect(receipts[0]?.data).toEqual({
    runId, workspaceId, type: 'user_preference', text: '保留英文术语',
    generatedBy: { provider: 'test', model: 'test-model' },
    sources: [{ sessionId: owner.id, seq: source.seq, start: 0, end: text.length }],
  })
  const repeated = await learn(ctx, {
    runId, workspaceId, session, workspacePath: root, texts: [text], sources: [{ sessionId: owner.id, seq: source.seq }],
    signal: new AbortController().signal, assertCurrent: () => {},
  }, { maxInputBytes: 65536, maxOutputTokens: 2048, timeoutMs: 10000 })
  expect(repeated).toEqual({ changed: false, addedPreferences: 0, addedFacts: 0 })
  expect(session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/memory-change')).toHaveLength(1)
  expect(await readFile(join(root, 'AGENTS.local.md'), 'utf8')).toContain('- 保留英文术语')
  expect(ctx.sessions.list()).toHaveLength(2)
  expect(session.snapshotEvents().filter(event => event.type === 'user/message')).toHaveLength(0)
  expect(JSON.stringify(session.snapshotEvents())).not.toContain(text)
})

it('covers oversized input in bounded reconstructable batches and redacts secrets before dispatch', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-learning-batches-'))
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await ctx.plugin(SessionStore)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SandboxPolicyService, { mode: 'workspace-write', workspaceRoot: root })
  await ctx.plugin(LocalFileSystem, { cwd: root })
  const session = ctx.sessions.create(SessionId('learning-batches'), { meta: { cwd: root } })
  const owner = ctx.sessions.create(SessionId('input-owner'))
  session.append('request/header', { header: { config: { provider: 'test', model: 'test-model' } }, reason: 'initial' })
  const texts = ['阅读论文时保留英文术语。'.repeat(200), 'password is private-value']
  const events = texts.map(text => owner.append('user/message', createUserMessage({
    content: [{ type: 'text', text }], source: { kind: 'user' },
  }), { surfaceOp: 'append' }))
  const inputs: string[] = []
  class Adapter extends LlmAdapter {
    override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
      const block = options.messages[0]?.content[0]
      if (block?.type !== 'text') throw new Error('missing input')
      expect(Buffer.byteLength(block.text)).toBeLessThanOrEqual(1024)
      expect(options.sessionId).toBeUndefined()
      const event = session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).findLast(item => item.type === 'plugin:transo-continual-learning/request')
      if (event?.type !== 'plugin:transo-continual-learning/request') throw new Error('request not logged')
      const batch = event.data.sources.map((reference) => {
        const index = events.findIndex(source => source.seq === reference.seq)
        return redactSensitiveInput(texts[index]!).slice(reference.start, reference.end)
      })
      expect(JSON.stringify({ existing: event.data.existing, userMessages: batch.map((text, index) => ({ id: `S${index + 1}`, text })) })).toBe(block.text)
      inputs.push(...batch)
      yield { type: 'text-delta', index: 0, text: '{"preferences":[{"text":"阅读论文时保留英文术语","sources":["S1"]}],"facts":[]}' }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['test'], new Adapter())
  await learn(ctx, {
    runId, workspaceId, session, workspacePath: root, texts, sources: events.map(event => ({ sessionId: owner.id, seq: event.seq })),
    signal: new AbortController().signal, assertCurrent: () => {},
  }, { maxInputBytes: 1024, maxOutputTokens: 2048, timeoutMs: 10000 })
  expect(inputs.length).toBeGreaterThan(1)
  expect(inputs.join('')).toBe(`${texts[0]}[redacted]`)
  expect(JSON.stringify(session.snapshotEvents())).not.toContain('private-value')
  expect(await readFile(join(root, 'AGENTS.local.md'), 'utf8')).toContain('阅读论文时保留英文术语')
  const requests = session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/request')
  const receipt = session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).find(event => event.type === 'plugin:transo-continual-learning/memory-change')
  expect(receipt?.data.sources).toEqual([requests[0]!.data.sources[0]])
})

/** Real policy and filesystem with user workspace outside all automatic temp grants. */
async function sandboxedLearningFixture() {
  const base = await mkdtemp(join(outsideTempWorkspaceParent(), '.dsh-learning-policy-'))
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose(); await rm(base, { recursive: true, force: true }) })
  assertWorkspaceOutsideTemp(base)
  const hostCwd = join(base, 'development-host')
  const workspace = join(base, 'user-workspace')
  await mkdir(hostCwd)
  await mkdir(workspace)
  await ctx.plugin(SessionStore)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SandboxPolicyService, { mode: 'workspace-write', workspaceRoot: hostCwd })
  await ctx.plugin(SandboxedFileSystem, { cwd: hostCwd })
  const session = ctx.sessions.create(SessionId('learning-sandbox'), { meta: { cwd: workspace } })
  session.append('request/header', { header: { config: { provider: 'test', model: 'test-model' } }, reason: 'initial' })
  const text = '以后请在这个工作区保留英文术语。'
  const source = session.append('user/message', createUserMessage({
    source: { kind: 'user' }, content: [{ type: 'text', text }],
  }), { surfaceOp: 'append' })
  const request = {
    runId, workspaceId, session, workspacePath: workspace, texts: [text], sources: [{ sessionId: session.id, seq: source.seq }],
    signal: new AbortController().signal, assertCurrent: () => {},
  }
  const config = { maxInputBytes: 65536, maxOutputTokens: 2048, timeoutMs: 10000 }
  const file = join(workspace, 'AGENTS.local.md')
  const registerResponse = (payload: string, onDispatch = () => {}): void => {
    class Adapter extends LlmAdapter {
      override async * stream(): AsyncIterable<StreamChunk> {
        onDispatch()
        yield { type: 'text-delta', index: 0, text: payload }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }
    ctx.llm.registerAdapter(['test'], new Adapter())
  }
  return { ctx, session, hostCwd, workspace, file, request, config, registerResponse }
}

it('writes learned memory under the triggering session workspace when the development Host cwd is elsewhere', async () => {
  const fixture = await sandboxedLearningFixture()
  const { ctx, session, hostCwd, workspace, file, request, config } = fixture
  expect(ctx.sandboxPolicy.resolve().workspaceRoot).toBe(hostCwd)
  expect(ctx.sandboxPolicy.resolve({ session }).workspaceRoot).toBe(workspace)
  // This explicit denial ensures the temp-directory grant cannot make the regression pass accidentally.
  await expect(ctx.fs.writeText(await ctx.fs.resolve(file), 'wrong fallback')).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
  fixture.registerResponse('{"preferences":["保留英文术语"],"facts":[]}')
  await expect(learn(ctx, request, config)).resolves.toMatchObject({ changed: true })
  expect(await readFile(file, 'utf8')).toContain('- 保留英文术语')
  await expect(readFile(join(hostCwd, 'AGENTS.local.md'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
})

it('rechecks the session policy before publication when it becomes read-only during the model call', async () => {
  const fixture = await sandboxedLearningFixture()
  const original = '# User instructions\nKeep this exactly.\n'
  await writeFile(fixture.file, original)
  fixture.registerResponse('{"preferences":["保留英文术语"],"facts":[]}', () => {
    setSandboxMode(fixture.session, 'read-only')
  })
  await expect(learn(fixture.ctx, fixture.request, fixture.config)).rejects.toMatchObject({ code: 'FS_SANDBOX_DENIED' })
  expect(fixture.ctx.sandboxPolicy.resolve({ session: fixture.session }).mode).toBe('read-only')
  expect(await readFile(fixture.file, 'utf8')).toBe(original)
  expect(fixture.session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).some(event => event.type === 'plugin:transo-continual-learning/memory-change')).toBe(false)
})

it('leaves the workspace file untouched when model extraction fails under a valid session policy', async () => {
  const fixture = await sandboxedLearningFixture()
  const original = '# User instructions\nKeep this exactly.\n'
  await writeFile(fixture.file, original)
  fixture.registerResponse('This response does not contain JSON')
  await expect(learn(fixture.ctx, fixture.request, fixture.config)).rejects.toMatchObject({ code: 'model-invalid' })
  expect(await readFile(fixture.file, 'utf8')).toBe(original)
})

it('records categories with distinct message citations and marks invalid or missing citations unconfirmed', async () => {
  const fixture = await sandboxedLearningFixture()
  const second = fixture.session.append('user/message', createUserMessage({
    source: { kind: 'user' }, content: [{ type: 'text', text: '本工作区用于阅读文献。' }],
  }), { surfaceOp: 'append' })
  fixture.registerResponse(JSON.stringify({
    preferences: [
      { text: '保留英文术语', sources: ['S1', 'S1'] },
      { text: '使用简短摘要', sources: ['S2', 'S999'] },
      '使用中文回答',
    ],
    facts: [{ text: '本工作区用于阅读文献', sources: ['S2'] }],
  }))
  await learn(fixture.ctx, {
    ...fixture.request,
    texts: [...fixture.request.texts, '本工作区用于阅读文献。'],
    sources: [...fixture.request.sources, { sessionId: fixture.session.id, seq: second.seq }],
  }, fixture.config)
  const receipts = fixture.session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).filter(event => event.type === 'plugin:transo-continual-learning/memory-change')
  expect(receipts).toHaveLength(4)
  expect(receipts.map(event => ({ type: event.data.type, sources: event.data.sources.map(item => item.seq) }))).toEqual([
    { type: 'user_preference', sources: [fixture.request.sources[0]!.seq] },
    { type: 'user_preference', sources: [] },
    { type: 'user_preference', sources: [] },
    { type: 'workspace_fact', sources: [second.seq] },
  ])
  expect(receipts.every(event => event.ignorable === true)).toBe(true)
  expect(JSON.stringify(receipts)).not.toContain('requestSeq')
})

it('keeps a successful file publication when its audit receipt cannot be appended', async () => {
  const fixture = await sandboxedLearningFixture()
  fixture.registerResponse('{"preferences":[{"text":"保留英文术语","sources":["S1"]}],"facts":[]}')
  const append = SessionApi.appendPluginRecord
  vi.spyOn(SessionApi, 'appendPluginRecord').mockImplementationOnce(append).mockImplementationOnce(() => {
    throw new Error('receipt log unavailable')
  })
  await expect(learn(fixture.ctx, fixture.request, fixture.config)).resolves.toEqual({
    changed: true, addedPreferences: 1, addedFacts: 0,
  })
  expect(await readFile(fixture.file, 'utf8')).toContain('- 保留英文术语')
  expect(fixture.session.snapshotEvents().flatMap(event => readLearningRecord(event) ?? []).some(event => event.type === 'plugin:transo-continual-learning/memory-change')).toBe(false)
})
