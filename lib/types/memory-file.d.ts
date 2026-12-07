/** Managed continual-learning section in the workspace's sole memory file. */
import type { FileSystem, FsTarget, FsWriteIntent } from '@deepseek-ai/dsh-fs';
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox';
/** Durable learned bullets owned by continual-learning. */
export interface LearnedMemory {
    readonly preferences: readonly string[];
    readonly facts: readonly string[];
}
/** Expected learning failures exposed to the workspace status owner. */
export declare class LearningError extends Error {
    readonly code: 'memory-invalid' | 'memory-conflict' | 'model-invalid' | 'input-limit';
    /** @param code - stable failure identity. @param message - diagnostic detail. */
    constructor(code: 'memory-invalid' | 'memory-conflict' | 'model-invalid' | 'input-limit', message: string);
}
/** Read snapshot used for guarded publication after the model finishes. */
export interface MemorySnapshot {
    readonly target: FsTarget;
    readonly workspacePath: string;
    readonly original: string;
    readonly intent: FsWriteIntent;
    readonly memory: LearnedMemory;
}
/**
 * Read only AGENTS.local.md, rejecting links, special files and oversized input.
 * @param fs - workspace filesystem provider.
 * @param workspacePath - registered canonical user workspace path.
 * @param maxBytes - whole-file UTF-8 input limit.
 * @param signal - cancellation before publication.
 * @returns original text and write intent for later guarded replacement.
 */
export declare function readMemory(fs: FileSystem, workspacePath: string, maxBytes: number, signal: AbortSignal): Promise<MemorySnapshot>;
/**
 * Replace only the managed section, preserving all surrounding bytes and checking staleness.
 * @param fs - same provider used for the snapshot.
 * @param snapshot - original file and version.
 * @param memory - validated and deduplicated learned bullets.
 * @param signal - cancels before atomic publication.
 * @param resolvePolicy - read the triggering session's current policy at the write.
 * @returns whether the file content changed.
 */
export declare function publishMemory(fs: FileSystem, snapshot: MemorySnapshot, memory: LearnedMemory, signal: AbortSignal, resolvePolicy: () => SandboxExecutionPolicy): Promise<boolean>;
//# sourceMappingURL=memory-file.d.ts.map