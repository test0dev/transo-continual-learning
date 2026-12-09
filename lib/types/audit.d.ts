/** Permission-scoped reads of durable learning receipts, run summaries, memory snapshots, and original user messages. */
import type { Context } from '@deepseek-ai/cordis';
import type { LearningAuditPage, LearningAuditRequest, LearningAuditSource, LearningAuditSourceRequest, LearningMemorySnapshot, LearningMemorySnapshotRequest } from './types.ts';
/**
 * Page through newly committed memory receipts and grouped run summaries in readable chats of one workspace.
 * @param ctx - workspace membership, exact session history and caller access services.
 * @param request - workspace and an optional exclusive newest-first receipt cursor.
 * @returns at most twenty receipts, grouped run history on initial page, and a cursor when older records remain.
 */
export declare function readLearningAudit(ctx: Context, request: LearningAuditRequest): Promise<LearningAuditPage>;
/**
 * Read the current managed continual-learning section from AGENTS.local.md for one accessible workspace.
 * @param ctx - workspace registry, filesystem and caller access services.
 * @param request - target workspace identity.
 * @param maxInputBytes - whole-file UTF-8 read bound.
 * @returns active preferences, workspace facts, and managed Markdown slice.
 */
export declare function readLearningMemorySnapshot(ctx: Context, request: LearningMemorySnapshotRequest, maxInputBytes: number): Promise<LearningMemorySnapshot>;
/**
 * Resolve one receipt's cited user-message fragments under their own chat permissions.
 * @param ctx - exact message, title, workspace membership and caller access services.
 * @param request - workspace and the readable receipt's owning chat and sequence.
 * @returns original source order, with unavailable sources carrying no identity or text.
 */
export declare function readLearningAuditSources(ctx: Context, request: LearningAuditSourceRequest): Promise<LearningAuditSource[]>;
//# sourceMappingURL=audit.d.ts.map