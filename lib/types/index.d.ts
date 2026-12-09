/** Host service for workspace-scoped continual learning and its automation controls. */
import { Context, Service } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { type LearnConfig } from './learn.ts';
import type { LearningAuditPage, LearningAuditRequest, LearningAuditSource, LearningAuditSourceRequest, LearningMemorySnapshot, LearningMemorySnapshotRequest, LearningUpdate, LearningWorkspace } from './types.ts';
export type { LearningUpdate, LearningWorkspace } from './types.ts';
/** Initial workspace cadence and limits for each auxiliary model call. */
export interface Config extends LearnConfig {
    /** Successful user turns required before learning can start. */
    minTurns: number;
    /** Minimum minutes between successful learning runs within a workspace. */
    minMinutes: number;
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        continualLearning: ContinualLearning;
    }
}
/** Manages the learning worker and access to the automation page's workspace settings. */
export default class ContinualLearning extends TypertRemoteService {
    private readonly config;
    static inject: string[];
    static Config: z<Config>;
    private engine;
    /**
     * @param ctx - host services.
     * @param config - validated cadence and model limits.
     */
    constructor(ctx: Context, config: Config);
    protected [Service.init](): Promise<void>;
    /**
     * List continual-learning settings and progress for the caller’s workspaces.
     * @returns settings and progress for workspaces visible to the caller.
     */
    catalog(): Promise<{
        workspaces: LearningWorkspace[];
    }>;
    /**
     * Page through committed memory additions from readable chats in one workspace.
     * @param request - workspace and optional exclusive newest-first cursor.
     * @returns up to twenty audit receipts and an older-page cursor.
     */
    audit(request: LearningAuditRequest): Promise<LearningAuditPage>;
    /**
     * Read the cited user messages of one visible memory addition.
     * @param request - workspace and the selected receipt's session/event address.
     * @returns bounded redacted excerpts, with unavailable sources carrying no identity.
     */
    auditSources(request: LearningAuditSourceRequest): Promise<LearningAuditSource[]>;
    /**
     * Read the current managed continual-learning memory block from AGENTS.local.md.
     * @param request - workspace identity.
     * @returns active preferences, workspace facts, and raw managed Markdown block.
     */
    memorySnapshot(request: LearningMemorySnapshotRequest): Promise<LearningMemorySnapshot>;
    /**
     * Notify an observer once attached and whenever workspace learning changes.
     * Coalesces unread notifications. Aborting releases the event subscription.
     * @param signal - caller-owned stream lifetime.
     * @returns initial readiness followed by catalog invalidations.
     */
    watchChanges(signal: AbortSignal): AsyncIterable<'changed'>;
    /**
     * Apply one switch or cadence change to its observed configuration revision.
     * @param request - workspace, last observed configuration revision, and fields to change.
     * @returns the saved workspace settings and current progress.
     */
    update(request: LearningUpdate): Promise<LearningWorkspace>;
}
//# sourceMappingURL=index.d.ts.map