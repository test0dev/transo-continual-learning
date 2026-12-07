/** Observable learning catalog with authoritative refresh after writes. */
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots';
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client';
import type { LearningWorkspace, LearningUpdate } from '../types.ts';
/** Query state shared by the mounted workspace panel. */
export interface LearningSnapshot {
    readonly workspaces: readonly LearningWorkspace[];
    readonly loading: boolean;
    readonly error: boolean;
}
/** Remote calls and lifecycle-scoped invalidations. */
export interface LearningDependencies {
    readonly catalog: () => Promise<RemoteResult<{
        workspaces: LearningWorkspace[];
    }>>;
    readonly update: (request: LearningUpdate) => Promise<RemoteResult<LearningWorkspace>>;
    readonly subscribeChanged: (listener: () => void) => () => void;
    readonly subscribeReset: (listener: () => void) => () => void;
}
/**
 * Create a catalog that retires stale reads and subscribes only while mounted.
 * @param deps - remote reads, writes, and change notifications.
 * @returns framework observable and acknowledged-write callbacks.
 */
export declare function createLearningSource(deps: LearningDependencies): {
    source: HostObservable<LearningSnapshot>;
    refresh: () => Promise<void>;
    update: (request: LearningUpdate) => Promise<boolean>;
};
//# sourceMappingURL=source.d.ts.map