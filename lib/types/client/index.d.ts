/** Browser controls for workspace-scoped continual learning. */
import type { Context } from '@deepseek-ai/cordis';
/** Client services required by the learning controls. */
export declare const inject: string[];
/**
 * Mount the typed Remote and its workspace controls for the plugin lifetime.
 * @param ctx - client plugin context.
 * @returns disposer that removes the controls before their Remote.
 */
export declare function apply(ctx: Context): Promise<() => Promise<void>>;
//# sourceMappingURL=index.d.ts.map