import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { AuditActions, AuditWorkspaceState } from './audit-source.ts';
import type { LearningPanelProps } from './Panel.tsx';
type AuditProps = {
    workspaceId: WorkspaceId;
    name: string;
    state: AuditWorkspaceState;
    actions: AuditActions;
    t: LearningPanelProps['t'];
};
/**
 * Render this workspace's lazy history and independently expanded source messages.
 * @param props - current receipts, query actions, workspace identity, and locale.
 * @returns inline audit region.
 */
export declare function AuditLog({ workspaceId, name, state, actions, t }: AuditProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=AuditLog.d.ts.map