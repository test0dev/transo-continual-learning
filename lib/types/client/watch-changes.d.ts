/** Observer-owned learning invalidations over the plugin's own Remote stream. */
import type { ClientRemote } from '@deepseek-ai/dsh-api-remotes/client';
/**
 * Observe catalog changes until the mounted panel releases its subscription.
 * @param remote - reconnecting Remote stream owner and generated learning methods.
 * @param changed - refresh the visible catalog after subscription and each change.
 * @param report - diagnostic sink for stream and disposal failures.
 * @returns synchronous cancellation that suppresses late notifications.
 */
export declare function watchLearningChanges(remote: Pick<ClientRemote, '$stream' | 'continualLearning'>, changed: () => void, report: (error: unknown) => void): () => void;
//# sourceMappingURL=watch-changes.d.ts.map