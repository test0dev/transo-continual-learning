/** Sidebar navigation to the workspace learning settings. */
import type { Context } from '@deepseek-ai/cordis';
import { type LearningInjected } from './Panel.tsx';
/**
 * Connect the sidebar launcher to its main page while catalog access is granted.
 * @param ctx - client plugin context.
 * @param injectControls - catalog and audit bindings shared with the automation page.
 * @yields disposers for the main page and sidebar entry.
 */
export declare function registerLearningNavigation(ctx: Context, injectControls: () => LearningInjected): Generator<() => void, void, unknown>;
//# sourceMappingURL=navigation.d.ts.map