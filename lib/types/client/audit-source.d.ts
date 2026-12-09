/** Lazy workspace audit queries and memory snapshots with stale-response retirement and scoped invalidation. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots';
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { LearningAuditCursor, LearningAuditItem, LearningAuditPage, LearningAuditRun, LearningAuditSource, LearningMemorySnapshot, LearningMemorySnapshotRequest } from '../types.ts';
/** Loaded source fragments for a single persisted memory receipt. */
export interface AuditSourcesState {
    readonly loading: boolean;
    readonly error: boolean;
    readonly items: readonly LearningAuditSource[];
}
/** Loaded AGENTS.local.md managed memory snapshot for one workspace. */
export interface MemorySnapshotState {
    readonly loading: boolean;
    readonly error: boolean;
    readonly data?: LearningMemorySnapshot;
}
/** One workspace's audit history, grouped runs, memory snapshot, and selected source fragments. */
export interface AuditWorkspaceState {
    readonly loading: boolean;
    readonly error: boolean;
    readonly items: readonly LearningAuditItem[];
    readonly runs?: readonly LearningAuditRun[];
    readonly nextCursor?: LearningAuditCursor;
    readonly sources: Readonly<Record<string, AuditSourcesState>>;
    readonly memory?: MemorySnapshotState;
}
/** Open workspace histories, keyed by workspace identity. */
export type AuditSnapshot = Readonly<Record<string, AuditWorkspaceState>>;
/** Queries and invalidations owned by the mounted plugin. */
export interface AuditDependencies {
    readonly audit: (request: {
        workspaceId: WorkspaceId;
        cursor?: LearningAuditCursor;
    }) => Promise<LearningAuditPage>;
    readonly auditSources: (request: {
        workspaceId: WorkspaceId;
        sessionId: LearningAuditItem['sessionId'];
        seq: LearningAuditItem['seq'];
    }) => Promise<LearningAuditSource[]>;
    readonly memorySnapshot?: (request: LearningMemorySnapshotRequest) => Promise<LearningMemorySnapshot>;
}
/** UI actions on workspace audit logs and memory snapshots. */
export interface AuditActions {
    readonly open: (workspaceId: WorkspaceId) => Promise<void>;
    readonly close: (workspaceId: WorkspaceId) => void;
    readonly loadMore: (workspaceId: WorkspaceId) => Promise<void>;
    readonly retry: (workspaceId: WorkspaceId) => Promise<void>;
    readonly showSources: (workspaceId: WorkspaceId, item: LearningAuditItem) => Promise<void>;
    readonly hideSources: (workspaceId: WorkspaceId, item: LearningAuditItem) => void;
    readonly loadMemory?: (workspaceId: WorkspaceId) => Promise<void>;
}
/**
 * Create one lazy audit source for this mounted plugin lifetime.
 * @param deps - authoritative reads and host change notifications.
 * @returns observable histories and user actions.
 */
export declare function createAuditSource(deps: AuditDependencies): {
    source: HostObservable<AuditSnapshot>;
    actions: AuditActions;
    invalidate: () => void;
};
//# sourceMappingURL=audit-source.d.ts.map