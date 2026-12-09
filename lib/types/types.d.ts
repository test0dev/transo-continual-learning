/** Workspace learning configuration and runtime status exposed to the client. */
import type { Branded } from '@deepseek-ai/dsh-brand';
import type { SessionId, SessionSeq } from '@deepseek-ai/dsh-session/types';
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
/** One user's workspace and its independent learning settings. */
export interface LearningWorkspace {
    workspaceId: WorkspaceId;
    name: string;
    path: string;
    enabled: boolean;
    minTurns: number;
    minMinutes: number;
    turns: number;
    running: boolean;
    lastResult?: 'updated' | 'unchanged' | 'failed';
    error?: string;
    revision: number;
}
/** Configuration update checked against the last observed configuration revision. */
export interface LearningUpdate {
    workspaceId: WorkspaceId;
    enabled?: boolean;
    minTurns?: number;
    minMinutes?: number;
    expectedRevision: number;
}
declare module '@deepseek-ai/cordis' {
    interface Events {
        /** Refresh visible workspace settings and learning progress.
         * @mode emit
         */
        'continualLearning/changed'(): void;
    }
}
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface RemoteErrorDetailsMap {
        /** The workspace's configuration was changed by another editor. */
        'continual-learning/conflict': {};
    }
}
/** Identifies one background learning attempt, independent of any source chat identity. */
export type LearningRunId = Branded<'LearningRunId'>;
/** Which OR threshold triggered a background learning run. */
export type LearningTriggerReason = 'turns' | 'interval';
/** Address of a direct user message in its owning session. */
export interface LearningMessageReference {
    readonly sessionId: SessionId;
    readonly seq: SessionSeq;
}
/** UTF-16 range in a source message after format-1 normalization and redaction. */
export interface LearningInputSlice extends LearningMessageReference {
    readonly start: number;
    readonly end: number;
}
/** The effective model route of the call that introduced a memory item. */
export interface LearningModelRoute {
    readonly provider: string;
    readonly model: string;
}
/** A newly published memory item with validated references to supporting user messages. */
export interface LearningMemoryChange {
    readonly workspaceId: WorkspaceId;
    readonly runId: LearningRunId;
    readonly type: 'user_preference' | 'workspace_fact';
    readonly text: string;
    readonly generatedBy: LearningModelRoute;
    readonly sources: readonly LearningInputSlice[];
}
/** Time and trigger-session event address that order equal-time receipts consistently. */
export interface LearningAuditCursor {
    readonly time: number;
    readonly sessionId: SessionId;
    readonly seq: SessionSeq;
}
/** Public summary of a receipt. Source addresses are resolved only on demand. */
export interface LearningAuditItem extends LearningAuditCursor {
    readonly runId: LearningRunId;
    readonly type: 'user_preference' | 'workspace_fact';
    readonly text: string;
    readonly generatedBy: LearningModelRoute;
}
/** Request for a workspace page following an optional exclusive cursor. */
export interface LearningAuditRequest {
    readonly workspaceId: WorkspaceId;
    readonly cursor?: LearningAuditCursor;
}
/** Grouped summary of one background learning attempt and its extracted memory receipts. */
export interface LearningAuditRun {
    readonly runId: LearningRunId;
    readonly startedAt: number;
    readonly finishedAt: number;
    readonly outcome: 'updated' | 'unchanged' | 'failed' | 'cancelled';
    readonly turnsReviewed: number;
    readonly minTurns: number;
    readonly minMinutes: number;
    readonly triggerReason?: LearningTriggerReason;
    readonly addedPreferences: number;
    readonly addedFacts: number;
    readonly errorCode?: string;
    readonly items: readonly LearningAuditItem[];
}
/** Newest-first page of readable receipts and grouped run history. */
export interface LearningAuditPage {
    readonly items: LearningAuditItem[];
    readonly runs?: LearningAuditRun[];
    readonly nextCursor?: LearningAuditCursor;
}
/** Request for the current managed continual-learning memory block in AGENTS.local.md. */
export interface LearningMemorySnapshotRequest {
    readonly workspaceId: WorkspaceId;
}
/** Current active memory bullets and managed Markdown block from AGENTS.local.md. */
export interface LearningMemorySnapshot {
    readonly preferences: readonly string[];
    readonly facts: readonly string[];
    readonly rawMarkdown: string;
    readonly exists: boolean;
}
/** Address of the selected receipt inside the requested workspace. */
export interface LearningAuditSourceRequest {
    readonly workspaceId: WorkspaceId;
    readonly sessionId: SessionId;
    readonly seq: SessionSeq;
}
/** A checked source excerpt. Unavailable sources carry only their availability. */
export interface LearningAuditSource {
    readonly available: boolean;
    readonly sessionId?: SessionId;
    readonly seq?: SessionSeq;
    readonly title?: string;
    readonly text?: string;
}
/** Trigger and cadence facts captured once for a background learning attempt. */
export interface LearningRunStart {
    readonly runId: LearningRunId;
    readonly turn: number;
    readonly triggerSeq: SessionSeq;
    readonly startedAt: number;
    readonly minTurns: number;
    readonly minMinutes: number;
    readonly turnsAtStart: number;
    readonly triggerReason?: LearningTriggerReason;
}
/** Self-contained completion receipt with counts and no user text or other chat identifiers. */
export interface LearningRunEnd extends LearningRunStart {
    readonly finishedAt: number;
    readonly outcome: 'updated' | 'unchanged' | 'failed' | 'cancelled';
    readonly pendingTurns: number;
    readonly addedPreferences: number;
    readonly addedFacts: number;
    readonly errorCode?: string;
}
declare module '@deepseek-ai/dsh-session/types' {
    interface PluginRecordMap {
        /** A single new preference or fact acknowledged by the workspace file writer. */
        'plugin:transo-continual-learning/memory-change': LearningMemoryChange;
        /** A real user turn started a background learning attempt. */
        'plugin:transo-continual-learning/start': LearningRunStart;
        /** Completion of that attempt, including its trigger facts for standalone pages. */
        'plugin:transo-continual-learning/end': LearningRunEnd;
    }
}
//# sourceMappingURL=types.d.ts.map