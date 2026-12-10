var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
import { pluginRecordOf } from '@deepseek-ai/dsh-session';
import { readLearningRecord } from "./records.js";
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
import { redactSensitiveInput } from "./learn.js";
import { LearningError, readMemory } from "./memory-file.js";
const BEGIN = '<!-- continual-learning:begin -->';
const END = '<!-- continual-learning:end -->';
function workspace(ctx, workspaceId) {
    const current = ctx.workspaceRegistry.get(workspaceId);
    if (current === undefined || !ctx.remoteAccess.allows({ kind: 'workspace', id: workspaceId })) {
        throw new RemoteError('workspace/not-found', 'Unknown workspace', { workspaceId });
    }
    return current;
}
function readable(ctx, workspaceId, sessionId) {
    return workspace(ctx, workspaceId).sessionIds.includes(sessionId)
        && !ctx.workspaceRegistry.archivedSessionIds.includes(sessionId)
        && ctx.remoteAccess.allows({ kind: 'session', id: sessionId });
}
function missing(error) {
    return error instanceof Error && 'code' in error
        && (error.code === 'SESSION_QUERY_SESSION_NOT_FOUND' || error.code === 'SESSION_QUERY_EVENT_NOT_FOUND');
}
function order(a, b) {
    return b.time - a.time || (a.sessionId === b.sessionId ? b.seq - a.seq : a.sessionId < b.sessionId ? 1 : -1);
}
function buildAuditRuns(items, endRecords) {
    const itemsByRun = new Map();
    for (const item of items) {
        const key = String(item.runId);
        const bucket = itemsByRun.get(key);
        if (bucket === undefined)
            itemsByRun.set(key, [item]);
        else
            bucket.push(item);
    }
    const runs = [];
    const seenRuns = new Set();
    for (const record of endRecords) {
        const key = String(record.data.runId);
        if (seenRuns.has(key))
            continue;
        seenRuns.add(key);
        const runItems = (itemsByRun.get(key) ?? []).slice().sort(order);
        if (record.data.outcome === 'cancelled' && runItems.length === 0)
            continue;
        runs.push({
            cursor: { time: record.data.finishedAt, sessionId: record.sessionId, seq: record.seq },
            run: {
                runId: record.data.runId,
                startedAt: record.data.startedAt,
                finishedAt: record.data.finishedAt,
                outcome: record.data.outcome,
                turnsReviewed: record.data.turnsAtStart,
                minTurns: record.data.minTurns,
                minMinutes: record.data.minMinutes,
                ...record.data.triggerReason === undefined ? {} : { triggerReason: record.data.triggerReason },
                addedPreferences: record.data.addedPreferences,
                addedFacts: record.data.addedFacts,
                ...record.data.errorCode === undefined ? {} : { errorCode: record.data.errorCode },
                items: runItems,
            },
        });
    }
    for (const [key, bucket] of itemsByRun) {
        if (seenRuns.has(key))
            continue;
        const sorted = bucket.slice().sort(order);
        const newest = sorted[0];
        if (newest === undefined)
            continue;
        runs.push({
            cursor: { time: newest.time, sessionId: newest.sessionId, seq: newest.seq },
            run: {
                runId: newest.runId,
                startedAt: newest.time,
                finishedAt: newest.time,
                outcome: 'updated',
                turnsReviewed: 0,
                minTurns: 0,
                minMinutes: 0,
                addedPreferences: sorted.filter(item => item.type === 'user_preference').length,
                addedFacts: sorted.filter(item => item.type === 'workspace_fact').length,
                items: sorted,
            },
        });
    }
    return runs.sort((a, b) => order(a.cursor, b.cursor));
}
/**
 * Page through newly committed memory receipts and grouped run summaries in readable chats of one workspace.
 * @param ctx - workspace membership, exact session history and caller access services.
 * @param request - workspace and an optional exclusive newest-first receipt cursor.
 * @returns at most twenty receipts and twenty grouped runs per page, with a cursor when older records remain.
 */
export async function readLearningAudit(ctx, request) {
    const current = workspace(ctx, request.workspaceId);
    if (request.cursor !== undefined && (!Number.isSafeInteger(request.cursor.time) || request.cursor.time < 0
        || !Number.isSafeInteger(request.cursor.seq) || request.cursor.seq < 0 || request.cursor.sessionId.length === 0)) {
        throw new RemoteError('gateway/bad-request', 'Invalid learning audit cursor', {});
    }
    const items = [];
    const allItemsForRuns = [];
    const endRecords = [];
    for (const sessionId of new Set(current.sessionIds)) {
        if (!readable(ctx, request.workspaceId, sessionId))
            continue;
        try {
            const env_1 = { stack: [], error: void 0, hasError: false };
            try {
                const observation = __addDisposableResource(env_1, await ctx.sessionQuery.observeSession(sessionId, { projectionMode: 'none' }), false);
                if (!readable(ctx, request.workspaceId, sessionId))
                    continue;
                const candidates = [];
                for (const raw of observation.events) {
                    const event = pluginRecordOf(raw) === undefined ? undefined : readLearningRecord(raw);
                    if (event === undefined || event.seq < observation.inheritedEventCount)
                        continue;
                    if (event.type === 'plugin:transo-continual-learning/end') {
                        endRecords.push({ sessionId, seq: event.seq, time: event.time, data: event.data });
                        continue;
                    }
                    if (event.type !== 'plugin:transo-continual-learning/memory-change'
                        || event.data.workspaceId !== request.workspaceId)
                        continue;
                    const item = {
                        sessionId, seq: event.seq, time: event.time, runId: event.data.runId,
                        type: event.data.type, text: event.data.text, generatedBy: { ...event.data.generatedBy },
                    };
                    allItemsForRuns.push(item);
                    if (request.cursor !== undefined && order(item, request.cursor) <= 0)
                        continue;
                    candidates.push(item);
                    candidates.sort(order);
                    if (candidates.length > 21)
                        candidates.pop();
                }
                items.push(...candidates);
            }
            catch (e_1) {
                env_1.error = e_1;
                env_1.hasError = true;
            }
            finally {
                __disposeResources(env_1);
            }
        }
        catch (error) {
            if (missing(error))
                continue;
            throw error;
        }
    }
    // Access and membership may have changed while another chat's persisted log was read.
    const visible = items.filter(item => readable(ctx, request.workspaceId, item.sessionId)).sort(order);
    const page = visible.slice(0, 20);
    const lastItem = page.at(-1);
    const indexedRuns = buildAuditRuns(allItemsForRuns.filter(item => readable(ctx, request.workspaceId, item.sessionId)), endRecords.filter(record => readable(ctx, request.workspaceId, record.sessionId)));
    const visibleRuns = request.cursor === undefined
        ? indexedRuns
        : indexedRuns.filter(entry => order(entry.cursor, request.cursor) > 0);
    const pageRuns = visibleRuns.slice(0, 20);
    const lastRun = pageRuns.at(-1);
    const nextCursor = visible.length > page.length && lastItem !== undefined
        ? { time: lastItem.time, sessionId: lastItem.sessionId, seq: lastItem.seq }
        : visibleRuns.length > pageRuns.length && lastRun !== undefined
            ? lastRun.cursor
            : undefined;
    return {
        items: page,
        runs: pageRuns.map(entry => entry.run),
        ...nextCursor === undefined ? {} : { nextCursor },
    };
}
/**
 * Read the current managed continual-learning section from AGENTS.local.md for one accessible workspace.
 * @param ctx - workspace registry, filesystem and caller access services.
 * @param request - target workspace identity.
 * @param maxInputBytes - whole-file UTF-8 read bound.
 * @returns active preferences, workspace facts, and managed Markdown slice.
 */
export async function readLearningMemorySnapshot(ctx, request, maxInputBytes) {
    const current = workspace(ctx, request.workspaceId);
    const controller = new AbortController();
    try {
        const snapshot = await readMemory(ctx.fs, current.path, maxInputBytes, controller.signal);
        // Workspace access or membership may have changed while AGENTS.local.md was being read.
        workspace(ctx, request.workspaceId);
        const start = snapshot.original.indexOf(BEGIN);
        const finish = snapshot.original.indexOf(END);
        const rawMarkdown = start >= 0 && finish >= start
            ? snapshot.original.slice(start, finish + END.length)
            : '';
        return {
            preferences: [...snapshot.memory.preferences],
            facts: [...snapshot.memory.facts],
            rawMarkdown,
            exists: snapshot.original.length > 0 && rawMarkdown.length > 0,
        };
    }
    catch (error) {
        if (error instanceof LearningError) {
            throw new RemoteError('gateway/bad-request', error.message, {});
        }
        throw error;
    }
}
/**
 * Resolve one receipt's cited user-message fragments under their own chat permissions.
 * @param ctx - exact message, title, workspace membership and caller access services.
 * @param request - workspace and the readable receipt's owning chat and sequence.
 * @returns original source order, with unavailable sources carrying no identity or text.
 */
export async function readLearningAuditSources(ctx, request) {
    workspace(ctx, request.workspaceId);
    if (!Number.isSafeInteger(request.seq) || request.seq < 0) {
        throw new RemoteError('gateway/bad-request', 'Invalid learning audit sequence', {});
    }
    const reject = () => { throw new RemoteError('session/not-found', 'Learning audit receipt is unavailable', { sessionId: request.sessionId }); };
    if (!readable(ctx, request.workspaceId, request.sessionId))
        return reject();
    let receipt;
    try {
        receipt = await ctx.sessionQuery.readEvent({ sessionId: request.sessionId, seq: request.seq });
    }
    catch (error) {
        if (missing(error))
            return reject();
        throw error;
    }
    const record = pluginRecordOf(receipt.target) === undefined ? undefined : readLearningRecord(receipt.target);
    if (!readable(ctx, request.workspaceId, request.sessionId) || receipt.target.seq < receipt.inheritedEventCount
        || record?.type !== 'plugin:transo-continual-learning/memory-change' || record.data.workspaceId !== request.workspaceId)
        return reject();
    const sources = [];
    for (const source of record.data.sources) {
        if (!readable(ctx, request.workspaceId, source.sessionId)) {
            sources.push({ available: false });
            continue;
        }
        try {
            const message = await ctx.sessionQuery.readEvent({ sessionId: source.sessionId, seq: source.seq });
            const target = message.target;
            if (target.type !== 'user/message' || target.data.source.kind !== 'user' || 'principal' in target.data.source) {
                sources.push({ available: false });
                continue;
            }
            const title = await ctx.sessionQuery.readTitle(source.sessionId);
            if (!readable(ctx, request.workspaceId, source.sessionId)) {
                sources.push({ available: false });
                continue;
            }
            const text = redactSensitiveInput(target.data.content.filter(block => block.type === 'text').map(block => block.text).join('\n').trim());
            const excerpt = text.slice(source.start, source.end);
            sources.push({
                available: true, sessionId: source.sessionId, seq: source.seq,
                ...title === undefined ? {} : { title: title.title },
                text: excerpt.length > 1000 ? `${excerpt.slice(0, 1000)}…` : excerpt,
            });
        }
        catch (error) {
            if (!missing(error))
                throw error;
            sources.push({ available: false });
        }
    }
    if (!readable(ctx, request.workspaceId, request.sessionId))
        return reject();
    return sources.map(source => source.sessionId !== undefined && !readable(ctx, request.workspaceId, source.sessionId)
        ? { available: false } : source);
}
//# sourceMappingURL=audit.js.map