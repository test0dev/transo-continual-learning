/**
 * Create a catalog that retires stale reads and subscribes only while mounted.
 * @param deps - remote reads, writes, and change notifications.
 * @returns framework observable and acknowledged-write callbacks.
 */
export function createLearningSource(deps) {
    let snapshot = { workspaces: [], loading: true, error: false };
    const listeners = new Set();
    let epoch = 0;
    let disposers = [];
    const publish = (next) => {
        snapshot = next;
        for (const listener of listeners)
            listener();
    };
    const refresh = async () => {
        const current = ++epoch;
        publish({ ...snapshot, loading: true, error: false });
        try {
            const result = await deps.catalog();
            if (current !== epoch)
                return;
            publish(result.ok
                ? { workspaces: result.value.workspaces, loading: false, error: false }
                : { ...snapshot, loading: false, error: true });
        }
        catch (_error) {
            // A disconnected transport retains the last successful catalog for retry.
            if (current === epoch)
                publish({ ...snapshot, loading: false, error: true });
        }
    };
    const invalidate = () => { void refresh(); };
    return {
        source: {
            getSnapshot: () => snapshot,
            subscribe: (listener) => {
                listeners.add(listener);
                if (listeners.size === 1) {
                    disposers = [deps.subscribeChanged(invalidate), deps.subscribeReset(invalidate)];
                    invalidate();
                }
                return () => {
                    listeners.delete(listener);
                    if (listeners.size === 0) {
                        epoch++;
                        for (const dispose of disposers)
                            dispose();
                        disposers = [];
                    }
                };
            },
        },
        refresh,
        update: async (request) => {
            let result;
            try {
                result = await deps.update(request);
            }
            catch (_error) {
                // A rejected write has no confirmed durable outcome; keep the draft.
                return false;
            }
            if (!result.ok) {
                await refresh();
                return false;
            }
            epoch++;
            const workspaces = snapshot.workspaces.map(workspace => (workspace.workspaceId === result.value.workspaceId ? result.value : workspace));
            publish({ ...snapshot, workspaces });
            await refresh();
            return true;
        },
    };
}
//# sourceMappingURL=source.js.map