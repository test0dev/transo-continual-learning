/** Bounded, logged background extraction from direct human chat text. */
import type { Context } from '@deepseek-ai/cordis';
import type { LlmCallConfig } from '@deepseek-ai/dsh-llm';
import { type Session } from '@deepseek-ai/dsh-session';
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { LearnedMemory } from './memory-file.ts';
import type { LearningInputSlice, LearningMessageReference, LearningRunId } from './types.ts';
export type { LearningInputSlice, LearningMessageReference } from './types.ts';
/** Auxiliary input with no tool or file-access capability. */
export interface LearnRequest {
    readonly runId: LearningRunId;
    readonly workspaceId: WorkspaceId;
    readonly session: Session;
    readonly workspacePath: string;
    readonly texts: readonly string[];
    readonly sources: readonly LearningMessageReference[];
    readonly signal: AbortSignal;
    readonly assertCurrent: () => void;
}
/** Acknowledged publication outcome and new normalized bullets in the committed memory. */
export interface LearnResult {
    readonly changed: boolean;
    readonly addedPreferences: number;
    readonly addedFacts: number;
}
/** Deployment-configurable background model bounds. */
export interface LearnConfig {
    /** Maximum UTF-8 payload bytes per model call and maximum memory-file size to read. */
    readonly maxInputBytes: number;
    /** Maximum output tokens per auxiliary model call. */
    readonly maxOutputTokens: number;
    /** Time budget in milliseconds for all model calls and publication in one batch. */
    readonly timeoutMs: number;
}
/**
 * Reconstruct format 1 as JSON.stringify({ existing, userMessages }) with textual
 * messages. Format 2 wraps each text as { id: `S${index + 1}`, text } in the same order.
 * For each source,
 * join its user/message text blocks with LF, trim, apply redactSensitiveInput v1,
 * then slice by start/end in UTF-16 units. Resolve source events under their own
 * chat permissions. If a source was deleted, that part of the audit is unavailable.
 */
export interface ContinualLearningRequestEventData {
    readonly runId?: LearningRunId;
    readonly inputFormat: 1 | 2;
    readonly system: string;
    readonly existing: LearnedMemory;
    readonly sources: readonly LearningInputSlice[];
    readonly config: LlmCallConfig;
}
declare module '@deepseek-ai/dsh-llm/types' {
    interface LlmRequestPurposeMap {
        'continual-learning': true;
    }
}
declare module '@deepseek-ai/dsh-session/types' {
    interface PluginRecordMap {
        /** Auxiliary model request with permission-preserving references to human text. */
        'plugin:transo-continual-learning/request': ContinualLearningRequestEventData;
    }
}
/**
 * Parse untrusted model JSON and remove exact duplicates and obvious sensitive values.
 * @param text - complete model response.
 * @returns validated learned sections.
 */
export declare function parseLearnedMemory(text: string): LearnedMemory;
/**
 * Extract and commit learned memory without running or interrupting a user Agent.
 * @param ctx - host filesystem and LLM capabilities.
 * @param request - direct human text and trigger session for auxiliary logging.
 * @param config - configured input, token and deadline bounds.
 * @returns acknowledged publication and new normalized bullet counts; failures leave progress to the engine.
 */
export declare function learn(ctx: Context, request: LearnRequest, config: LearnConfig): Promise<LearnResult>;
/**
 * Format-1 redaction. Keep this algorithm stable for recorded input reconstruction.
 * Remove obvious credential and personal-data lines before auxiliary dispatch.
 * @param text - direct human message text.
 * @returns text suitable for memory extraction, with sensitive lines replaced.
 */
export declare function redactSensitiveInput(text: string): string;
//# sourceMappingURL=learn.d.ts.map