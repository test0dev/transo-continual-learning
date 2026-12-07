import type { Context } from '@deepseek-ai/cordis';
import type { LearnRequest, LearnResult } from './learn.ts';
import type { LearningUpdate, LearningWorkspace } from './types.ts';
/** Host defaults used when a workspace first participates. */
export interface LearningDefaults {
    minTurns: number;
    minMinutes: number;
}
/** Engine lifecycle and configuration operations owned by the plugin. */
export interface LearningEngine {
    /** Read current registered workspace settings and progress. */
    list(): Promise<LearningWorkspace[]>;
    /** Save workspace settings with configuration-only revision checking. */
    update(request: LearningUpdate): Promise<LearningWorkspace>;
    /** Cancel all work and release the durable domain. */
    dispose(): Promise<void>;
}
/** A configuration revision conflict or a removed workspace. */
export declare class LearningConfigError extends Error {
    readonly code: 'conflict' | 'not-found';
    /** @param code - Stable configuration failure identity. */
    constructor(code: 'conflict' | 'not-found');
}
/**
 * Install serialized turn accounting and independent background model calls.
 * Only user messages in successful, newly completed turns become learning input.
 * @param ctx - Session, query, workspace and storage services.
 * @param defaults - New-workspace cadence defaults.
 * @param learn - Cancellable extraction and owned-block commit operation.
 * @param changed - Publish catalog invalidation after durable or runtime changes.
 * @returns owned lifecycle and configuration facade.
 */
export declare function installEngine(ctx: Context, defaults: LearningDefaults, learn: (request: LearnRequest) => Promise<LearnResult>, changed: () => void): Promise<LearningEngine>;
//# sourceMappingURL=engine.d.ts.map