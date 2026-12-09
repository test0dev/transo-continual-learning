/** Durable per-workspace user-turn accounting and cancellable background learning. */
import { randomUUID } from 'node:crypto';
import { brandString } from '@deepseek-ai/dsh-brand';
import { appendPluginRecord, SessionId, SessionSeq } from '@deepseek-ai/dsh-session';
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
const reference = z.object({ sessionId: z.string(), seq: z.number().int().nonnegative() });
const recordSchema = z.object({
    enabled: z.boolean(),
    minTurns: z.number().int().positive(),
    minMinutes: z.number().int().positive(),
    revision: z.number().int().nonnegative(),
    activatedAt: z.number(),
    turns: z.number().int().nonnegative(),
    seen: z.record(z.string(), z.number().int()),
    pending: z.array(reference),
    lastRunAt: z.number().optional(),
    lastResult: z.enum(['updated', 'unchanged', 'failed']).optional(),
    error: z.string().optional(),
});
const learningDomain = defineDomain({ name: 'continual_learning', version: 1, tables: { workspaces: domainTable(recordSchema) } });
/** A configuration revision conflict or a removed workspace. */
export class LearningConfigError extends Error {
    code;
    /** @param code - Stable configuration failure identity. */
    constructor(code) {
        super(code);
        this.code = code;
        this.name = 'LearningConfigError';
    }
}
function userText(event) {
    if (event.type !== 'user/message' || event.data.source.kind !== 'user' || 'principal' in event.data.source)
        return undefined;
    const text = event.data.content.filter(block => block.type === 'text').map(block => block.text).join('\n').trim();
    return text.length > 0 ? text : undefined;
}
/**
 * Install serialized turn accounting and independent background model calls.
 * Only user messages in successful, newly completed turns become learning input.
 * @param ctx - Session, query, workspace and storage services.
 * @param defaults - New-workspace cadence defaults.
 * @param learn - Cancellable extraction and owned-block commit operation.
 * @param changed - Publish catalog invalidation after durable or runtime changes.
 * @returns owned lifecycle and configuration facade.
 */
export async function installEngine(ctx, defaults, learn, changed) {
    const startedAt = Date.now();
    const domain = await ctx.storageDomain.open(learningDomain);
    const table = domain.table('workspaces');
    const active = new Map();
    let disposed = false;
    let chain = Promise.resolve();
    const serialized = (operation) => {
        const result = chain.then(operation);
        chain = result.then(() => { }, (error) => { ctx.logger.warn('continual-learning state operation failed', error); });
        return result;
    };
    const ensure = async (workspace) => {
        const stored = table.get(workspace.id);
        if (stored !== undefined)
            return stored;
        const initial = {
            ...defaults,
            enabled: true,
            revision: 0,
            activatedAt: Math.max(startedAt, Date.parse(workspace.createdAt)),
            turns: 0,
            seen: {},
            pending: [],
        };
        await table.put(workspace.id, initial);
        return initial;
    };
    const project = (workspace, state) => ({
        workspaceId: workspace.id,
        name: workspace.title,
        path: workspace.path,
        enabled: state.enabled,
        minTurns: state.minTurns,
        minMinutes: state.minMinutes,
        revision: state.revision,
        turns: state.turns,
        running: active.has(workspace.id),
        ...state.lastResult === undefined ? {} : { lastResult: state.lastResult },
        ...state.error === undefined ? {} : { error: state.error },
    });
    const cachedText = new Map();
    const turns = new Map();
    const absorb = async (workspace, session, event, messages) => {
        const state = await ensure(workspace);
        if (!state.enabled || event.seq <= (state.seen[session.id] ?? -1))
            return false;
        const eligible = messages.filter(message => message.time >= state.activatedAt && message.seq >= session.inheritedEventCount);
        const counted = event.data.reason.kind === 'completed' && eligible.length > 0;
        await table.put(workspace.id, {
            ...state, seen: { ...state.seen, [session.id]: event.seq },
            turns: state.turns + (counted ? 1 : 0),
            pending: counted ? [...state.pending, ...eligible.map(message => ({ sessionId: session.id, seq: message.seq }))] : state.pending,
        });
        if (counted) {
            for (const message of eligible)
                cachedText.set(`${session.id}:${message.seq}`, message.text);
        }
        changed();
        return counted;
    };
    const launch = (workspace, session, trigger) => {
        const batch = table.get(workspace.id);
        if (batch === undefined || !batch.enabled || active.has(workspace.id) || batch.turns < 1)
            return;
        const now = Date.now();
        const reachedTurns = batch.turns >= batch.minTurns;
        const referenceTime = batch.lastRunAt ?? batch.activatedAt;
        const reachedInterval = now - referenceTime >= batch.minMinutes * 60_000;
        if (!reachedTurns && !reachedInterval)
            return;
        const triggerReason = reachedTurns ? 'turns' : 'interval';
        const start = {
            runId: brandString(randomUUID()),
            turn: trigger.data.turn,
            triggerSeq: trigger.seq,
            startedAt: now,
            minTurns: batch.minTurns,
            minMinutes: batch.minMinutes,
            turnsAtStart: batch.turns,
            triggerReason,
        };
        appendPluginRecord(session, 'plugin:transo-continual-learning/start', start);
        const controller = new AbortController();
        let result;
        let outcome = 'cancelled';
        let errorCode;
        const usedSessions = new Set();
        const assertCurrent = () => {
            controller.signal.throwIfAborted();
            const current = ctx.workspaceRegistry.get(workspace.id);
            if (disposed || current === undefined || current.path !== workspace.path || !current.sessionIds.includes(session.id)
                || ctx.workspaceRegistry.archivedSessionIds.includes(session.id) || !table.get(workspace.id)?.enabled
                || [...usedSessions].some(id => !current.sessionIds.includes(id) || ctx.workspaceRegistry.archivedSessionIds.includes(id))) {
                controller.abort();
                controller.signal.throwIfAborted();
            }
        };
        const task = Promise.resolve().then(async () => {
            assertCurrent();
            const texts = [];
            const sources = [];
            let available;
            for (const message of batch.pending) {
                assertCurrent();
                const id = SessionId(message.sessionId);
                const seq = SessionSeq(message.seq);
                const current = ctx.workspaceRegistry.get(workspace.id);
                if (current === undefined || !current.sessionIds.includes(id) || ctx.workspaceRegistry.archivedSessionIds.includes(id))
                    continue;
                let text = cachedText.get(`${id}:${seq}`);
                if (text === undefined) {
                    available ??= new Set((await ctx.sessionQuery.listSessions(controller.signal)).map(item => item.header.id));
                    if (!available.has(id))
                        continue;
                    const observation = await ctx.sessionQuery.readEvent({ sessionId: id, seq }, controller.signal).catch(async (error) => {
                        const latest = ctx.workspaceRegistry.get(workspace.id);
                        const availableNow = await ctx.sessionQuery.listSessions(controller.signal);
                        if (latest === undefined || !latest.sessionIds.includes(id) || ctx.workspaceRegistry.archivedSessionIds.includes(id)
                            || !availableNow.some(item => item.header.id === id))
                            return undefined;
                        throw error;
                    });
                    if (observation === undefined)
                        continue;
                    text = userText(observation.target);
                }
                if (text !== undefined) {
                    texts.push(text);
                    sources.push({ sessionId: id, seq });
                    usedSessions.add(id);
                }
            }
            assertCurrent();
            result = texts.length === 0 ? { changed: false, addedPreferences: 0, addedFacts: 0 } : await learn({
                runId: start.runId, workspaceId: workspace.id, session, workspacePath: workspace.path,
                texts, sources, signal: controller.signal, assertCurrent,
            });
            const completed = result;
            outcome = completed.changed ? 'updated' : 'unchanged';
            await serialized(async () => {
                if (controller.signal.aborted || disposed)
                    return;
                assertCurrent();
                const current = table.get(workspace.id);
                if (current === undefined)
                    return;
                const consumed = new Set(batch.pending.map(message => `${message.sessionId}:${message.seq}`));
                await table.put(workspace.id, {
                    ...current, turns: Math.max(0, current.turns - batch.turns),
                    pending: current.pending.filter(message => !consumed.has(`${message.sessionId}:${message.seq}`)),
                    lastRunAt: Date.now(), lastResult: completed.changed ? 'updated' : 'unchanged', error: undefined,
                });
                for (const key of consumed)
                    cachedText.delete(key);
                changed();
            });
        }).catch(async (error) => {
            if (controller.signal.aborted || disposed) {
                if (result === undefined)
                    outcome = 'cancelled';
                return;
            }
            outcome = 'failed';
            errorCode = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'learning-failed';
            ctx.logger.warn('continual-learning background task failed', error);
            await serialized(async () => {
                if (controller.signal.aborted || disposed)
                    return;
                const current = table.get(workspace.id);
                if (current === undefined)
                    return;
                await table.put(workspace.id, { ...current, lastResult: 'failed', error: errorCode });
                changed();
            });
        }).catch((error) => { ctx.logger.warn('continual-learning could not persist failure status', error); })
            .then(() => serialized(() => {
            try {
                const remaining = table.get(workspace.id);
                if (remaining !== undefined)
                    appendPluginRecord(session, 'plugin:transo-continual-learning/end', {
                        ...start,
                        finishedAt: Date.now(),
                        outcome,
                        pendingTurns: remaining.turns,
                        addedPreferences: result?.addedPreferences ?? 0,
                        addedFacts: result?.addedFacts ?? 0,
                        ...errorCode === undefined ? {} : { errorCode },
                    });
            }
            catch (error) {
                ctx.logger.warn('continual-learning could not record its final receipt', error);
            }
            active.delete(workspace.id);
            if (!disposed)
                changed();
        }));
        active.set(workspace.id, { controller, task });
        changed();
    };
    const removeListener = ctx.on('session/event', (session, event) => {
        if (disposed || session.header.origin === 'subagent')
            return;
        if (event.type === 'turn/start') {
            turns.set(session.id, { messages: [] });
            return;
        }
        if (event.type === 'user/message') {
            const text = userText(event);
            if (text !== undefined)
                turns.get(session.id)?.messages.push({ seq: Number(event.seq), time: event.time, text });
            return;
        }
        if (event.type !== 'turn/end')
            return;
        const messages = turns.get(session.id)?.messages ?? [];
        turns.delete(session.id);
        const workspace = ctx.workspaceRegistry.list().find(item => item.sessionIds.includes(session.id));
        if (workspace === undefined || ctx.workspaceRegistry.archivedSessionIds.includes(session.id))
            return;
        void serialized(async () => {
            if (disposed)
                return;
            const current = ctx.workspaceRegistry.get(workspace.id);
            if (current === undefined || current.path !== workspace.path || !current.sessionIds.includes(session.id))
                return;
            if (await absorb(current, session, event, messages))
                launch(current, session, event);
        }).catch((error) => { ctx.logger.warn('continual-learning turn accounting failed', error); });
    });
    return {
        list: () => serialized(async () => {
            const result = [];
            for (const workspace of ctx.workspaceRegistry.list())
                result.push(project(workspace, await ensure(workspace)));
            return result;
        }),
        update: (request) => {
            return serialized(async () => {
                const workspace = ctx.workspaceRegistry.get(request.workspaceId);
                if (workspace === undefined)
                    throw new LearningConfigError('not-found');
                const state = await ensure(workspace);
                if (state.revision !== request.expectedRevision)
                    throw new LearningConfigError('conflict');
                if (request.enabled === false)
                    active.get(request.workspaceId)?.controller.abort();
                const next = { ...state, revision: state.revision + 1,
                    ...request.minTurns === undefined ? {} : { minTurns: request.minTurns },
                    ...request.minMinutes === undefined ? {} : { minMinutes: request.minMinutes },
                    ...request.enabled === undefined ? {} : { enabled: request.enabled },
                };
                if (request.enabled !== undefined && request.enabled !== state.enabled) {
                    for (const message of state.pending)
                        cachedText.delete(`${message.sessionId}:${message.seq}`);
                    next.activatedAt = Date.now();
                    next.turns = 0;
                    next.pending = [];
                    next.seen = {};
                    next.error = undefined;
                    next.lastRunAt = undefined;
                    next.lastResult = undefined;
                }
                await table.put(workspace.id, next);
                changed();
                return project(workspace, next);
            });
        },
        dispose: async () => {
            disposed = true;
            removeListener();
            turns.clear();
            cachedText.clear();
            for (const run of active.values())
                run.controller.abort();
            await Promise.allSettled([...active.values()].map(run => run.task));
            await chain;
            await domain.close();
        },
    };
}
//# sourceMappingURL=engine.js.map