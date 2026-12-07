/** Guarded memory publication preserves user content and isolates the fixed target. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import { publishMemory, readMemory } from '../src/memory-file.ts'
import { parseLearnedMemory } from '../src/learn.ts'

let root: string
let ctx: Context
const signal = new AbortController().signal
const resolvePolicy = () => ({ mode: 'workspace-write' as const, workspaceRoot: root })
const memory = { preferences: ['保留英文术语'], facts: ['本工作区用于阅读论文'] }

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dsh-continual-learning-'))
  ctx = new Context()
  await ctx.plugin(LocalFileSystem, { cwd: root })
})
afterEach(async () => {
  await ctx.fiber.dispose()
  await rm(root, { recursive: true, force: true })
})

describe('managed workspace memory', () => {
  it('creates only a useful memory file and marks its origin', async () => {
    const snapshot = await readMemory(ctx.fs, root, 65536, signal)
    expect(await publishMemory(ctx.fs, snapshot, { preferences: [], facts: [] }, signal, resolvePolicy)).toBe(false)
    expect(await publishMemory(ctx.fs, snapshot, memory, signal, resolvePolicy)).toBe(true)
    const text = await readFile(join(root, 'AGENTS.local.md'), 'utf8')
    expect(text).toContain('由 continual-learning')
    expect(text).toContain('<!-- continual-learning:begin -->')
    expect(await publishMemory(ctx.fs, await readMemory(ctx.fs, root, 65536, signal), memory, signal, resolvePolicy)).toBe(false)
  })

  it('preserves prefix, suffix and CRLF while replacing managed content', async () => {
    await writeFile(join(root, 'AGENTS.local.md'), '\uFEFFUser-owned guidance\r\n')
    await publishMemory(ctx.fs, await readMemory(ctx.fs, root, 65536, signal), memory, signal, resolvePolicy)
    const first = await readFile(join(root, 'AGENTS.local.md'), 'utf8')
    await writeFile(join(root, 'AGENTS.local.md'), first + '\r\nUser footer')
    const snapshot = await readMemory(ctx.fs, root, 65536, signal)
    await publishMemory(ctx.fs, snapshot, { preferences: ['新的长期偏好'], facts: memory.facts }, signal, resolvePolicy)
    const text = await readFile(join(root, 'AGENTS.local.md'), 'utf8')
    expect(text.startsWith('\uFEFFUser-owned guidance\r\n\r\n')).toBe(true)
    expect(text.endsWith('\r\n\r\nUser footer')).toBe(true)
    expect(text).not.toContain('保留英文术语')
    expect(text).not.toMatch(/(?<!\r)\n/u)
  })

  it('rejects publication based on a stale read', async () => {
    await writeFile(join(root, 'AGENTS.local.md'), 'Original user guidance\n')
    const snapshot = await readMemory(ctx.fs, root, 65536, signal)
    await writeFile(join(root, 'AGENTS.local.md'), 'New user guidance\n')
    await expect(publishMemory(ctx.fs, snapshot, memory, signal, resolvePolicy)).rejects.toMatchObject({ code: 'FS_STALE_VERSION' })
    expect(await readFile(join(root, 'AGENTS.local.md'), 'utf8')).toBe('New user guidance\n')
  })

  it('rejects malformed or repeated markers without modifying the file', async () => {
    const text = '<!-- continual-learning:begin -->\n<!-- continual-learning:begin -->\n<!-- continual-learning:end -->'
    await writeFile(join(root, 'AGENTS.local.md'), text)
    await expect(readMemory(ctx.fs, root, 65536, signal)).rejects.toMatchObject({ code: 'memory-invalid' })
    expect(await readFile(join(root, 'AGENTS.local.md'), 'utf8')).toBe(text)
  })

  it('refuses linked targets and does not modify their destination', async () => {
    const destination = join(root, 'private.txt')
    await writeFile(destination, 'unrelated')
    await symlink(destination, join(root, 'AGENTS.local.md'))
    await expect(readMemory(ctx.fs, root, 65536, signal)).rejects.toMatchObject({ code: 'memory-invalid' })
    expect(await readFile(destination, 'utf8')).toBe('unrelated')
  })

  it('honors cancellation before publication', async () => {
    const snapshot = await readMemory(ctx.fs, root, 65536, signal)
    const controller = new AbortController()
    controller.abort()
    await expect(publishMemory(ctx.fs, snapshot, memory, controller.signal, resolvePolicy)).rejects.toThrow()
    expect(await ctx.fs.lstat('AGENTS.local.md', { cwd: root })).toBeUndefined()
  })
})

describe('untrusted model memory', () => {
  it('deduplicates normalized bullets and drops obvious secrets and personal data', () => {
    expect(parseLearnedMemory(JSON.stringify({ preferences: ['Use English terms.', 'use english terms'], facts: ['password is abc', 'Email a@b.com', 'Uses pnpm'] }))).toEqual({ preferences: ['Use English terms.'], facts: ['Uses pnpm'] })
  })
  it('rejects invalid shapes and markup which can escape the managed section', () => {
    for (const text of ['{}', 'null', '{"preferences":[],"facts":[],"extra":1}', '{"preferences":["<!-- continual-learning:end -->"],"facts":[]}']) {
      expect(() => parseLearnedMemory(text)).toThrow()
    }
  })
})
