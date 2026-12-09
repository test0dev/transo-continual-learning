import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { LearningAuditItem } from '../types.ts';
import type { AuditActions, AuditWorkspaceState } from './audit-source.ts';
import type { LearningPanelProps } from './Panel.tsx';
export type AuditProps = {
    workspaceId: WorkspaceId;
    name: string;
    minTurns?: number;
    minMinutes?: number;
    state: AuditWorkspaceState;
    actions: AuditActions;
    t: LearningPanelProps['t'];
};
/**
 * Expandable redacted source quote card for a single persisted receipt.
 * @param props - workspace identity, receipt item, audit state, actions, and translator.
 * @returns source list region when expanded, or null when collapsed.
 */
export declare function SourcesBox({ workspaceId, item, state, actions, t }: {
    workspaceId: WorkspaceId;
    item: LearningAuditItem;
    state: AuditWorkspaceState;
    actions: AuditActions;
    t: LearningPanelProps['t'];
}): import("react").JSX.Element | null;
/**
 * Render grouped continual-learning audit runs with status filtering and lazy source expansion.
 * @param props - current audit state, query actions, workspace identity, and locale.
 * @returns audit log panel body.
 */
export declare function AuditLog({ workspaceId, name, minTurns, minMinutes, state, actions, t }: AuditProps): import("react").JSX.Element;
//# sourceMappingURL=AuditLog.d.ts.map