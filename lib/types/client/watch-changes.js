/**
 * Observe catalog changes until the mounted panel releases its subscription.
 * @param remote - reconnecting Remote stream owner and generated learning methods.
 * @param changed - refresh the visible catalog after subscription and each change.
 * @param report - diagnostic sink for stream and disposal failures.
 * @returns synchronous cancellation that suppresses late notifications.
 */
export function watchLearningChanges(remote, changed, report) {
    const lifetime = { stopped: false };
    const stream = remote.$stream({
        name: 'continual-learning changes',
        open: signal => remote.continualLearning.watchChanges(signal),
        ended: () => new Error('continual-learning change stream ended'),
    });
    void (async () => {
        try {
            for await (const frame of stream) {
                if (lifetime.stopped)
                    return;
                frame.accept();
                changed();
            }
        }
        catch (error) {
            if (!lifetime.stopped)
                report(error);
        }
    })();
    return () => {
        lifetime.stopped = true;
        void stream.dispose().catch(report);
    };
}
//# sourceMappingURL=watch-changes.js.map