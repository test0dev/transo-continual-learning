import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/** Grouped audit log runs, status filters, and permission-checked source quotes for one workspace. */
import { useMemo, useState } from 'react';
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives';
import css from './Panel.module.css';
function receiptKey(item) {
    return `${item.sessionId}:${item.seq}`;
}
function compareItems(a, b) {
    return b.time - a.time || (a.sessionId === b.sessionId ? b.seq - a.seq : a.sessionId < b.sessionId ? 1 : -1);
}
function buildDisplayRuns(state) {
    const runsById = new Map();
    for (const run of state.runs ?? []) {
        const key = String(run.runId);
        const seen = new Set(run.items.map(receiptKey));
        runsById.set(key, { run, items: [...run.items], seen });
    }
    for (const item of state.items) {
        const runKey = String(item.runId);
        const itemKey = receiptKey(item);
        const existing = runsById.get(runKey);
        if (existing !== undefined) {
            if (!existing.seen.has(itemKey)) {
                existing.seen.add(itemKey);
                existing.items.push(item);
            }
            continue;
        }
        runsById.set(runKey, {
            run: {
                runId: item.runId,
                startedAt: item.time,
                finishedAt: item.time,
                outcome: 'updated',
                turnsReviewed: 0,
                minTurns: 0,
                minMinutes: 0,
                addedPreferences: 0,
                addedFacts: 0,
                items: [],
            },
            items: [item],
            seen: new Set([itemKey]),
        });
    }
    return [...runsById.values()]
        .map(({ run, items }) => {
        const sorted = items.sort(compareItems);
        const addedPreferences = run.addedPreferences > 0
            ? run.addedPreferences
            : sorted.filter(item => item.type === 'user_preference').length;
        const addedFacts = run.addedFacts > 0
            ? run.addedFacts
            : sorted.filter(item => item.type === 'workspace_fact').length;
        return {
            ...run,
            addedPreferences,
            addedFacts,
            items: sorted,
        };
    })
        .sort((a, b) => b.finishedAt - a.finishedAt || (a.runId < b.runId ? 1 : a.runId > b.runId ? -1 : 0));
}
/**
 * Expandable redacted source quote card for a single persisted receipt.
 * @param props - workspace identity, receipt item, audit state, actions, and translator.
 * @returns source list region when expanded, or null when collapsed.
 */
export function SourcesBox({ workspaceId, item, state, actions, t }) {
    const sources = state.sources[receiptKey(item)];
    if (sources === undefined)
        return null;
    return _jsxs("div", { className: css.sources, children: [sources.loading && _jsx("div", { className: css.loadingCompact, role: "status", "aria-label": t('audit.loadingSources'), children: _jsx(StateDot, { state: "ongoing" }) }), sources.error && _jsxs("div", { className: css.inlineError, role: "alert", children: [_jsx("span", { children: t('audit.sourcesError') }), _jsx(Button, { size: "sm", onClick: () => { void actions.showSources(workspaceId, item); }, children: t('retry') })] }), !sources.loading && !sources.error && sources.items.length === 0 && _jsx("p", { className: css.sourceMuted, children: t('audit.unconfirmed') }), sources.items.map((source, index) => _jsx("div", { className: css.source, children: source.available ? _jsxs(_Fragment, { children: [_jsxs("div", { className: css.sourceTitle, children: [_jsx("span", { children: source.title || t('audit.untitled') }), _jsxs("span", { children: ["\u00B7 #", source.seq] })] }), _jsx("blockquote", { className: css.excerpt, children: source.text })] }) : _jsx("p", { className: css.sourceMuted, children: t('audit.unavailable') }) }, index))] });
}
function Receipt({ workspaceId, item, state, actions, t }) {
    const expanded = state.sources[receiptKey(item)] !== undefined;
    const isPreference = item.type === 'user_preference';
    return _jsx("li", { className: css.receipt, children: _jsxs("div", { className: css.receiptRow, children: [_jsx("span", { className: isPreference ? css.tagPref : css.tagFact, children: t(isPreference ? 'audit.preference' : 'audit.fact') }), _jsxs("div", { className: css.receiptBody, children: [_jsx("p", { className: css.memory, children: item.text }), _jsxs("div", { className: css.receiptFooter, children: [_jsx("span", { className: css.model, children: t('audit.generatedBy', { provider: item.generatedBy.provider, model: item.generatedBy.model }) }), _jsx(Button, { size: "sm", "aria-expanded": expanded, onClick: () => {
                                        if (!expanded)
                                            void actions.showSources(workspaceId, item);
                                        else
                                            actions.hideSources(workspaceId, item);
                                    }, children: t(expanded ? 'audit.hideSources' : 'audit.sources') })] }), _jsx(SourcesBox, { workspaceId: workspaceId, item: item, state: state, actions: actions, t: t })] })] }) });
}
function failureNote(run, t) {
    if (run.errorCode === 'FS_SANDBOX_DENIED')
        return t('audit.failedPermissionNote', { turns: run.turnsReviewed });
    if (run.errorCode === 'memory-invalid')
        return t('audit.failedMarkersNote');
    return t('audit.failedGenericNote', { code: run.errorCode ?? 'unknown', turns: run.turnsReviewed });
}
function RunCard({ workspaceId, run, state, actions, t }) {
    const statusClass = run.outcome === 'updated'
        ? css.runStatusUpdated
        : run.outcome === 'failed'
            ? css.runStatusFailed
            : css.runStatusNeutral;
    const statusLabel = run.outcome === 'updated'
        ? t('audit.statusUpdated')
        : run.outcome === 'failed'
            ? t('audit.statusFailed')
            : t('audit.statusUnchanged');
    const triggerLabel = run.triggerReason === 'turns' && (run.turnsReviewed > 0 || run.minTurns > 0)
        ? t('audit.triggerTurns', { turns: run.turnsReviewed > 0 ? run.turnsReviewed : run.minTurns })
        : run.triggerReason === 'interval' && run.minMinutes > 0
            ? t('audit.triggerInterval', { minutes: run.minMinutes })
            : undefined;
    return _jsxs("article", { className: css.runCard, "data-run-outcome": run.outcome, children: [_jsxs("header", { className: css.runHeader, children: [_jsxs("div", { className: css.runHeaderLeft, children: [_jsxs("span", { className: `${css.runStatus} ${statusClass}`, children: [_jsx("span", { className: css.runDot, "aria-hidden": "true" }), statusLabel] }), _jsx("time", { className: css.runTime, dateTime: new Date(run.finishedAt).toISOString(), children: new Date(run.finishedAt).toLocaleString() })] }), _jsxs("div", { className: css.runHeaderRight, children: [triggerLabel !== undefined && _jsx("span", { className: css.triggerPill, children: triggerLabel }), run.outcome === 'updated' && run.addedPreferences > 0 && _jsx("span", { className: css.deltaPref, children: t('audit.addedPreferences', { count: run.addedPreferences }) }), run.outcome === 'updated' && run.addedFacts > 0 && _jsx("span", { className: css.deltaFact, children: t('audit.addedFacts', { count: run.addedFacts }) })] })] }), run.items.length > 0 && _jsx("ul", { className: css.receipts, children: run.items.map(item => _jsx(Receipt, { workspaceId: workspaceId, item: item, state: state, actions: actions, t: t }, receiptKey(item))) }), run.outcome === 'unchanged' && run.items.length === 0 && _jsx("p", { className: css.runNote, children: t('audit.unchangedNote', { turns: run.turnsReviewed }) }), run.outcome === 'failed' && _jsx("p", { className: css.runErrorNote, children: failureNote(run, t) })] });
}
/**
 * Render grouped continual-learning audit runs with status filtering and lazy source expansion.
 * @param props - current audit state, query actions, workspace identity, and locale.
 * @returns audit log panel body.
 */
export function AuditLog({ workspaceId, name, minTurns, minMinutes, state, actions, t }) {
    const [filter, setFilter] = useState('all');
    const runs = useMemo(() => buildDisplayRuns(state), [state]);
    const counts = useMemo(() => ({
        all: runs.length,
        updated: runs.filter(run => run.outcome === 'updated').length,
        unchanged: runs.filter(run => run.outcome === 'unchanged').length,
        failed: runs.filter(run => run.outcome === 'failed').length,
    }), [runs]);
    const filteredRuns = useMemo(() => (filter === 'all' ? runs : runs.filter(run => run.outcome === filter)), [filter, runs]);
    const filters = [
        { key: 'all', label: t('audit.filterAll'), count: counts.all },
        { key: 'updated', label: t('audit.filterUpdated'), count: counts.updated },
        { key: 'unchanged', label: t('audit.filterUnchanged'), count: counts.unchanged },
        { key: 'failed', label: t('audit.filterFailed'), count: counts.failed },
    ];
    return _jsxs("section", { className: css.audit, "aria-label": t('audit.region', { name }), children: [_jsxs("div", { className: css.filterBar, children: [_jsx("div", { className: css.filterGroup, role: "group", "aria-label": t('audit.title'), children: filters.map(option => _jsxs("button", { type: "button", className: `${css.filterPill} ${filter === option.key ? css.filterPillActive : ''}`, "aria-pressed": filter === option.key, onClick: () => { setFilter(option.key); }, children: [_jsx("span", { children: option.label }), option.count > 0 && _jsx("span", { className: css.filterCount, children: option.count })] }, option.key)) }), _jsx("span", { className: css.privacyNote, children: t('audit.privacyNote') })] }), state.loading && runs.length === 0 && _jsx("div", { className: css.loading, role: "status", "aria-label": t('audit.loading'), children: _jsx(StateDot, { state: "ongoing" }) }), state.error && _jsxs("div", { className: css.inlineError, role: "alert", children: [_jsx("span", { children: t('audit.loadError') }), _jsx(Button, { size: "sm", onClick: () => { void actions.retry(workspaceId); }, children: t('retry') })] }), !state.loading && !state.error && runs.length === 0 && _jsxs("div", { className: css.emptyState, children: [_jsx("p", { className: css.emptyTitle, children: t('audit.empty') }), minTurns !== undefined && minMinutes !== undefined && _jsx("p", { className: css.emptyHint, children: t('audit.emptyHint', { turns: minTurns, minutes: minMinutes }) })] }), !state.loading && runs.length > 0 && filteredRuns.length === 0 && _jsx("div", { className: css.emptyState, children: _jsx("p", { className: css.emptyHint, children: t('audit.filterEmpty') }) }), filteredRuns.length > 0 && _jsx("div", { className: css.runList, children: filteredRuns.map(run => _jsx(RunCard, { workspaceId: workspaceId, run: run, state: state, actions: actions, t: t }, run.runId)) }), state.nextCursor !== undefined && _jsx("div", { className: css.loadMoreRow, children: _jsx(Button, { size: "sm", disabled: state.loading, onClick: () => { void actions.loadMore(workspaceId); }, children: t('audit.more') }) })] });
}
//# sourceMappingURL=AuditLog.js.map