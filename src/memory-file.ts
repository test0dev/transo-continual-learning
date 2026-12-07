/** Managed continual-learning section in the workspace's sole memory file. */
import type { FileSystem, FsTarget, FsWriteIntent } from '@deepseek-ai/dsh-fs'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'

const BEGIN = '<!-- continual-learning:begin -->'
const END = '<!-- continual-learning:end -->'

/** Durable learned bullets owned by continual-learning. */
export interface LearnedMemory {
  readonly preferences: readonly string[]
  readonly facts: readonly string[]
}

/** Expected learning failures exposed to the workspace status owner. */
export class LearningError extends Error {
  /** @param code - stable failure identity. @param message - diagnostic detail. */
  constructor(readonly code: 'memory-invalid' | 'memory-conflict' | 'model-invalid' | 'input-limit', message: string) {
    super(message)
    this.name = 'LearningError'
  }
}

/** Read snapshot used for guarded publication after the model finishes. */
export interface MemorySnapshot {
  readonly target: FsTarget
  readonly workspacePath: string
  readonly original: string
  readonly intent: FsWriteIntent
  readonly memory: LearnedMemory
}

function managedRange(text: string): { start: number; end: number } | undefined {
  const start = text.indexOf(BEGIN)
  const finish = text.indexOf(END)
  if (start === -1 && finish === -1) return undefined
  if (start < 0 || finish < start || text.indexOf(BEGIN, start + BEGIN.length) !== -1 || text.indexOf(END, finish + END.length) !== -1) {
    throw new LearningError('memory-invalid', 'The continual-learning section has missing or repeated markers')
  }
  return { start, end: finish + END.length }
}

function readManaged(text: string): LearnedMemory {
  const range = managedRange(text)
  if (range === undefined) return { preferences: [], facts: [] }
  const preferences: string[] = []
  const facts: string[] = []
  let section: string[] | undefined
  for (const line of text.slice(range.start, range.end).split(/\r?\n/u)) {
    if (line === '## Learned User Preferences') section = preferences
    else if (line === '## Learned Workspace Facts') section = facts
    else if (line.startsWith('## ')) section = undefined
    else if (line.startsWith('- ')) section?.push(line.slice(2))
  }
  return { preferences, facts }
}

/**
 * Read only AGENTS.local.md, rejecting links, special files and oversized input.
 * @param fs - workspace filesystem provider.
 * @param workspacePath - registered canonical user workspace path.
 * @param maxBytes - whole-file UTF-8 input limit.
 * @param signal - cancellation before publication.
 * @returns original text and write intent for later guarded replacement.
 */
export async function readMemory(fs: FileSystem, workspacePath: string, maxBytes: number, signal: AbortSignal): Promise<MemorySnapshot> {
  const pathInfo = await fs.lstat('AGENTS.local.md', { cwd: workspacePath }, signal)
  if (pathInfo !== undefined && pathInfo.type !== 'file') {
    throw new LearningError('memory-invalid', 'AGENTS.local.md must be a regular file')
  }
  const root = await fs.resolve(workspacePath, { signal })
  const target = await fs.resolve('AGENTS.local.md', { cwd: workspacePath, signal })
  if (!fs.contains(root, target)) throw new LearningError('memory-invalid', 'Memory target is outside its workspace')
  const info = await fs.stat(target, signal)
  if (info === undefined) {
    return { target, workspacePath, original: '', intent: { kind: 'createIfAbsent' }, memory: { preferences: [], facts: [] } }
  }
  const original = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await fs.readBytes(target, signal, maxBytes))
  return {
    target, workspacePath, original, intent: { kind: 'replaceIfVersion', version: info.version }, memory: readManaged(original),
  }
}

/**
 * Replace only the managed section, preserving all surrounding bytes and checking staleness.
 * @param fs - same provider used for the snapshot.
 * @param snapshot - original file and version.
 * @param memory - validated and deduplicated learned bullets.
 * @param signal - cancels before atomic publication.
 * @param resolvePolicy - read the triggering session's current policy at the write.
 * @returns whether the file content changed.
 */
export async function publishMemory(
  fs: FileSystem, snapshot: MemorySnapshot, memory: LearnedMemory, signal: AbortSignal,
  resolvePolicy: () => SandboxExecutionPolicy,
): Promise<boolean> {
  if (memory.preferences.length === 0 && memory.facts.length === 0
    && snapshot.memory.preferences.length === 0 && snapshot.memory.facts.length === 0) return false
  const newline = snapshot.original.includes('\r\n') ? '\r\n' : '\n'
  const section = [BEGIN, '以下内容由 continual-learning 根据本工作区的用户聊天消息自动生成。', '',
    '## Learned User Preferences', ...memory.preferences.map(value => `- ${value}`), '',
    '## Learned Workspace Facts', ...memory.facts.map(value => `- ${value}`), END].join(newline)
  const range = managedRange(snapshot.original)
  const content = range === undefined
    ? `${snapshot.original}${snapshot.original.length === 0 || snapshot.original.endsWith(newline) ? '' : newline}${snapshot.original.length === 0 ? '' : newline}${section}${newline}`
    : snapshot.original.slice(0, range.start) + section + snapshot.original.slice(range.end)
  if (content === snapshot.original) return false
  signal.throwIfAborted()
  const pathInfo = await fs.lstat('AGENTS.local.md', { cwd: snapshot.workspacePath }, signal)
  if (pathInfo !== undefined && pathInfo.type !== 'file') throw new LearningError('memory-invalid', 'Memory target became a link or special file')
  await fs.writeText(snapshot.target, content, snapshot.intent, signal, resolvePolicy())
  return true
}
