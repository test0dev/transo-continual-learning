import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Read-only view of the active AGENTS.local.md managed continual-learning section. */
import { useMemo, useState } from 'react';
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives';
import { SourcesBox } from "./AuditLog.js";
import css from './Panel.module.css';
const MEMORY_CAP = 12;
function receiptKey(item) {
    return `${item.sessionId}:${item.seq}`;
}
function MemoryColumn({ workspaceId, title, type, bullets, lookup, state, actions, t }) {
    return _jsxs("section", { className: css.memorySection, children: [_jsxs("header", { className: css.memorySectionHeader, children: [_jsx("h3", { className: css.memorySectionTitle, children: title }), _jsxs("span", { className: css.memoryCap, children: [bullets.length, " / ", MEMORY_CAP] })] }), bullets.length === 0 ? _jsx("p", { className: css.memorySectionEmpty, children: "\u2014" }) : _jsx("ul", { className: css.memoryList, children: bullets.map((bullet, index) => {
                    const matched = lookup.get(`${type}:${bullet}`);
                    const expanded = matched !== undefined && state.sources[receiptKey(matched)] !== undefined;
                    return _jsxs("li", { className: css.memoryItem, children: [_jsxs("div", { className: css.memoryItemRow, children: [_jsx("span", { className: css.memoryBullet, children: bullet }), matched !== undefined && _jsx(Button, { size: "sm", "aria-expanded": expanded, onClick: () => {
                                            if (!expanded)
                                                void actions.showSources(workspaceId, matched);
                                            else
                                                actions.hideSources(workspaceId, matched);
                                        }, children: t(expanded ? 'audit.hideSources' : 'audit.sources') })] }), matched !== undefined && _jsx(SourcesBox, { workspaceId: workspaceId, item: matched, state: state, actions: actions, t: t })] }, `${type}:${index}`);
                }) })] });
}
/**
 * Render active preferences and workspace facts currently inside AGENTS.local.md.
 * @param props - workspace identity, audit/memory state, actions, and translator.
 * @returns memory snapshot tab content.
 */
export function MemoryView({ workspaceId, state, actions, t }) {
    const [showRaw, setShowRaw] = useState(false);
    const memory = state.memory;
    const data = memory?.error ? undefined : memory?.data;
    const receiptLookup = useMemo(() => {
        const map = new Map();
        for (const item of state.items) {
            const key = `${item.type}:${item.text}`;
            if (!map.has(key))
                map.set(key, item);
        }
        for (const run of state.runs ?? []) {
            for (const item of run.items) {
                const key = `${item.type}:${item.text}`;
                if (!map.has(key))
                    map.set(key, item);
            }
        }
        return map;
    }, [state.items, state.runs]);
    const hasContent = data !== undefined && (data.preferences.length > 0 || data.facts.length > 0);
    return _jsxs("section", { className: css.memoryView, "aria-label": t('memory.tab'), children: [_jsxs("div", { className: css.memoryTop, children: [_jsx("p", { className: css.memorySubtitle, children: t('memory.subtitle') }), data !== undefined && data.rawMarkdown.length > 0 && _jsx(Button, { size: "sm", "aria-expanded": showRaw, onClick: () => { setShowRaw(value => !value); }, children: t(showRaw ? 'memory.hideRaw' : 'memory.showRaw') })] }), memory?.loading && data === undefined && _jsx("div", { className: css.loading, role: "status", "aria-label": t('memory.loading'), children: _jsx(StateDot, { state: "ongoing" }) }), memory?.error && _jsxs("div", { className: css.inlineError, role: "alert", children: [_jsx("span", { children: t('memory.loadError') }), actions.loadMemory !== undefined && _jsx(Button, { size: "sm", onClick: () => { void actions.loadMemory?.(workspaceId); }, children: t('retry') })] }), showRaw && data !== undefined && data.rawMarkdown.length > 0 && _jsx("pre", { className: css.rawMarkdown, children: _jsx("code", { children: data.rawMarkdown }) }), !memory?.loading && !memory?.error && data !== undefined && !hasContent && _jsx("div", { className: css.emptyState, children: _jsx("p", { className: css.emptyHint, children: t('memory.empty') }) }), hasContent && _jsxs("div", { className: css.memoryGrid, children: [_jsx(MemoryColumn, { workspaceId: workspaceId, title: t('memory.preferencesTitle'), type: "user_preference", bullets: data.preferences, lookup: receiptLookup, state: state, actions: actions, t: t }), _jsx(MemoryColumn, { workspaceId: workspaceId, title: t('memory.factsTitle'), type: "workspace_fact", bullets: data.facts, lookup: receiptLookup, state: state, actions: actions, t: t })] })] });
}
//# sourceMappingURL=MemoryView.js.map