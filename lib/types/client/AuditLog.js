import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/** Expandable receipts and permission-checked source messages for one workspace. */
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives';
import css from './Panel.module.css';
function Receipt({ workspaceId, item, state, actions, t }) {
    const key = `${item.sessionId}:${item.seq}`;
    const sources = state.sources[key];
    return _jsxs("li", { className: css.receipt, children: [_jsxs("div", { className: css.receiptMeta, children: [_jsx("span", { children: t(item.type === 'user_preference' ? 'audit.preference' : 'audit.fact') }), _jsx("time", { dateTime: new Date(item.time).toISOString(), children: new Date(item.time).toLocaleString() })] }), _jsx("p", { className: css.memory, children: item.text }), _jsx("div", { className: css.model, children: t('audit.generatedBy', { provider: item.generatedBy.provider, model: item.generatedBy.model }) }), _jsx(Button, { size: "sm", "aria-expanded": sources !== undefined, onClick: () => {
                    if (sources === undefined)
                        void actions.showSources(workspaceId, item);
                    else
                        actions.hideSources(workspaceId, item);
                }, children: t(sources === undefined ? 'audit.sources' : 'audit.hideSources') }), sources !== undefined && _jsxs("div", { className: css.sources, children: [sources.loading && _jsx("div", { className: css.loading, role: "status", "aria-label": t('audit.loadingSources'), children: _jsx(StateDot, { state: "ongoing" }) }), sources.error && _jsxs("div", { className: css.error, role: "alert", children: [t('audit.sourcesError'), " ", _jsx(Button, { size: "sm", onClick: () => { void actions.showSources(workspaceId, item); }, children: t('retry') })] }), !sources.loading && !sources.error && sources.items.length === 0 && _jsx("p", { children: t('audit.unconfirmed') }), sources.items.map((source, index) => _jsx("div", { className: css.source, children: source.available ? _jsxs(_Fragment, { children: [_jsxs("div", { className: css.sourceTitle, children: [_jsx("span", { children: source.title || t('audit.untitled') }), " \u00B7 #", source.seq] }), _jsx("blockquote", { className: css.excerpt, children: source.text })] }) : _jsx("p", { children: t('audit.unavailable') }) }, index))] })] });
}
/**
 * Render this workspace's lazy history and independently expanded source messages.
 * @param props - current receipts, query actions, workspace identity, and locale.
 * @returns inline audit region.
 */
export function AuditLog({ workspaceId, name, state, actions, t }) {
    return _jsxs("section", { className: css.audit, "aria-label": t('audit.region', { name }), children: [_jsxs("div", { className: css.auditHeading, children: [_jsx("h3", { children: t('audit.title') }), _jsx(Button, { size: "sm", disabled: state.loading, onClick: () => { void actions.open(workspaceId); }, children: t('audit.refresh') })] }), state.loading && _jsx("div", { className: css.loading, role: "status", "aria-label": t('audit.loading'), children: _jsx(StateDot, { state: "ongoing" }) }), state.error && _jsxs("div", { className: css.error, role: "alert", children: [t('audit.loadError'), " ", _jsx(Button, { size: "sm", onClick: () => { void actions.retry(workspaceId); }, children: t('retry') })] }), !state.loading && !state.error && state.items.length === 0 && _jsx("p", { className: css.status, children: t('audit.empty') }), _jsx("ul", { className: css.receipts, children: state.items.map(item => _jsx(Receipt, { workspaceId: workspaceId, item: item, state: state, actions: actions, t: t }, `${item.sessionId}:${item.seq}`)) }), state.nextCursor !== undefined && _jsx(Button, { size: "sm", disabled: state.loading, onClick: () => { void actions.loadMore(workspaceId); }, children: t('audit.more') })] });
}
//# sourceMappingURL=AuditLog.js.map