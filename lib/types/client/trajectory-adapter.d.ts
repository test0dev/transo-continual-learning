import type { Context } from '@deepseek-ai/cordis';
import type { ConversationNodeDefinition } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots';
import type { LearningRunStart, LearningRunEnd } from '../types.ts';
type Translate = TranslateNS<'continualLearning'>;
interface RunState {
    readonly start?: LearningRunStart;
    readonly end?: LearningRunEnd;
}
/**
 * Assemble one native context row per durable run without adding conversation messages.
 * @param t - current locale translator used when the target rebuilds.
 * @returns a target-only Definition joining lifecycle boundaries by run id.
 */
export declare function createLearningTrajectoryDefinition(t: Translate): ConversationNodeDefinition<RunState>;
/**
 * Rebuild cached receipt rows when the active language changes.
 * @param ctx - client context with the native conversation registry and locale service.
 */
export declare function registerLearningTrajectory(ctx: Context): void;
export {};
//# sourceMappingURL=trajectory-adapter.d.ts.map