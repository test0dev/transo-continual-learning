import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type { LearningUpdate } from '../types.ts';
import type { LearningSnapshot } from './source.ts';
import type { AuditActions, AuditSnapshot } from './audit-source.ts';
declare module '@deepseek-ai/dsh-client-ui-slots' {
    interface SlotMap {
        /** Optional seat in hosts that expose automation page extensions. */
        'schedule.manager.extensions': {
            kind: 'list';
            scope: 'root';
            owner: {};
        };
    }
}
/** Host catalog and mutation callbacks bound by the slot renderer. */
export interface LearningInjected {
    readonly hooks: {
        readonly learning: HostObservable<LearningSnapshot>;
        readonly audit: HostObservable<AuditSnapshot>;
    };
    readonly auditActions: AuditActions;
    readonly refresh: () => Promise<void>;
    readonly update: (request: LearningUpdate) => Promise<boolean>;
}
/** Slot-derived controls and localized copy. */
export type LearningPanelProps = PropsRuntime<'schedule.manager.extensions'> & InjectFace<LearningInjected> & PropsLocale<'continualLearning'>;
/**
 * Render workspace-scoped continual-learning settings, Audit Log, and active AGENTS.local.md memory.
 * @param props - framework-bound catalog, actions, and dictionary.
 * @returns streamlined continual-learning panel.
 */
export declare function LearningPanel({ useLearning, useAudit, auditActions, refresh, update, t, standalone }: LearningPanelProps & {
    standalone?: boolean;
}): import("react").JSX.Element;
//# sourceMappingURL=Panel.d.ts.map