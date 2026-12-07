/** Permission-scoped reads of durable learning receipts and their original user messages. */
import type { Context } from '@deepseek-ai/cordis';
import type { LearningAuditPage, LearningAuditRequest, LearningAuditSource, LearningAuditSourceRequest } from './types.ts';
/**
 * Page through newly committed memory receipts in readable chats of one workspace.
 * @param ctx - workspace membership, exact session history and caller access services.
 * @param request - workspace and an optional exclusive newest-first receipt cursor.
 * @returns at most twenty receipts and a cursor when older records remain.
 */
export declare function readLearningAudit(ctx: Context, request: LearningAuditRequest): Promise<LearningAuditPage>;
/**
 * Resolve one receipt's cited user-message fragments under their own chat permissions.
 * @param ctx - exact message, title, workspace membership and caller access services.
 * @param request - workspace and the readable receipt's owning chat and sequence.
 * @returns original source order, with unavailable sources carrying no identity or text.
 */
export declare function readLearningAuditSources(ctx: Context, request: LearningAuditSourceRequest): Promise<LearningAuditSource[]>;
//# sourceMappingURL=audit.d.ts.map