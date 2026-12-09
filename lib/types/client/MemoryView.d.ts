import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types';
import type { AuditActions, AuditWorkspaceState } from './audit-source.ts';
import type { LearningPanelProps } from './Panel.tsx';
type MemoryViewProps = {
    workspaceId: WorkspaceId;
    state: AuditWorkspaceState;
    actions: AuditActions;
    t: LearningPanelProps['t'];
};
/**
 * Render active preferences and workspace facts currently inside AGENTS.local.md.
 * @param props - workspace identity, audit/memory state, actions, and translator.
 * @returns memory snapshot tab content.
 */
export declare function MemoryView({ workspaceId, state, actions, t }: MemoryViewProps): import("react").JSX.Element;
export {};
//# sourceMappingURL=MemoryView.d.ts.map