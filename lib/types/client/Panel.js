import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/** Workspace-scoped continual-learning controls. */
import { useState } from 'react';
import { Button, Input, Switch, StateDot } from '@deepseek-ai/dsh-client-ui-primitives';
import { AuditLog } from "./AuditLog.js";
import css from './Panel.module.css';
function WorkspaceRow({ workspace, t, update, audit, auditActions }) {
    const [expanded, setExpanded] = useState(false);
    const [draft, setDraft] = useState();
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const name = workspace.name || t('defaultWorkspace');
    const turns = draft?.turns ?? String(workspace.minTurns);
    const minutes = draft?.minutes ?? String(workspace.minMinutes);
    const positiveInteger = (value) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
    const conflict = draft !== undefined && draft.revision !== workspace.revision;
    const valid = positiveInteger(turns) && positiveInteger(minutes);
    const changed = Number(turns) !== workspace.minTurns || Number(minutes) !== workspace.minMinutes;
    const resultFailed = workspace.lastResult === 'failed' || workspace.error !== undefined;
    const failureKey = workspace.error === 'memory-invalid' ? 'invalidMarkers'
        : workspace.error === 'FS_SANDBOX_DENIED' ? 'permissionDenied' : 'failed';
    const save = async (changes) => {
        setSaving(true);
        setFailed(false);
        try {
            const expectedRevision = changes.minTurns === undefined ? workspace.revision : draft?.revision ?? workspace.revision;
            const ok = await update({ workspaceId: workspace.workspaceId, expectedRevision, ...changes });
            setFailed(!ok);
            if (ok && changes.minTurns !== undefined)
                setDraft(undefined);
            if (ok && changes.enabled === false)
                setExpanded(false);
        }
        finally {
            setSaving(false);
        }
    };
    return _jsxs("div", { className: css.row, "data-learning-workspace": workspace.workspaceId, children: [_jsxs("div", { className: css.header, children: [_jsxs("div", { className: css.identity, children: [_jsx("div", { className: css.name, children: name }), _jsx("div", { className: css.summary, children: t('summary', { turns: workspace.minTurns, minutes: workspace.minMinutes }) })] }), _jsxs("div", { className: css.actions, children: [_jsx(Button, { size: "sm", "aria-expanded": audit !== undefined, onClick: () => {
                                    if (audit === undefined)
                                        void auditActions.open(workspace.workspaceId);
                                    else
                                        auditActions.close(workspace.workspaceId);
                                }, children: t('audit.title') }), workspace.enabled && _jsx(Button, { size: "sm", "aria-expanded": expanded, onClick: () => { setExpanded(value => !value); }, children: t(expanded ? 'collapse' : 'configure') }), _jsx("span", { children: t(workspace.enabled ? 'enabled' : 'disabled') }), _jsx(Switch, { checked: workspace.enabled, disabled: saving, label: t('toggle', { name }), onChange: (enabled) => { void save({ enabled }); } })] })] }), workspace.enabled && expanded && _jsxs(_Fragment, { children: [_jsxs("form", { className: css.form, onSubmit: (event) => {
                            event.preventDefault();
                            if (valid && changed && !conflict)
                                void save({ minTurns: Number(turns), minMinutes: Number(minutes) });
                        }, children: [_jsxs("label", { className: css.field, children: [t('turns'), _jsx(Input, { type: "number", min: 1, step: 1, value: turns, disabled: saving, onChange: (event) => {
                                            setDraft({ turns: event.target.value, minutes, revision: draft?.revision ?? workspace.revision });
                                        } })] }), _jsxs("label", { className: css.field, children: [t('minutes'), _jsx(Input, { type: "number", min: 1, step: 1, value: minutes, disabled: saving, onChange: (event) => {
                                            setDraft({ turns, minutes: event.target.value, revision: draft?.revision ?? workspace.revision });
                                        } })] }), _jsx(Button, { type: "submit", variant: "primary", className: css.save, disabled: saving || !valid || !changed || conflict, children: t(saving ? 'saving' : 'save') })] }), conflict && _jsxs("div", { className: css.error, role: "alert", children: [t('conflict'), _jsx(Button, { size: "sm", onClick: () => { setDraft(undefined); setFailed(false); }, children: t('discard') })] }), !valid && _jsx("div", { className: css.error, role: "alert", children: t('invalid') }), _jsx("p", { className: css.help, children: t('help') }), _jsx("div", { className: css.status, children: workspace.running ? t('running') : t('progress', { turns: workspace.turns, minimum: workspace.minTurns }) }), !resultFailed && _jsx("div", { className: css.status, children: t(workspace.lastResult ?? 'pending') })] }), resultFailed && _jsx("div", { className: css.error, role: "alert", children: t(workspace.enabled && expanded ? failureKey : 'failed') }), failed && _jsx("div", { className: css.error, role: "alert", children: t('saveError') }), audit !== undefined && _jsx(AuditLog, { workspaceId: workspace.workspaceId, name: name, state: audit, actions: auditActions, t: t })] });
}
/**
 * Render independent learning settings for each user workspace.
 * @param props - framework-bound catalog, actions, and dictionary.
 * @returns workspace controls with retained rows on query failure.
 */
export function LearningPanel({ useLearning, useAudit, auditActions, refresh, update, t, standalone = false }) {
    const snapshot = useLearning(value => value);
    const audit = useAudit(value => value);
    const Heading = standalone ? 'h1' : 'h2';
    return _jsxs("section", { className: standalone ? css.pageContent : css.panel, "aria-label": t('title'), children: [_jsx(Heading, { className: standalone ? css.pageTitle : css.heading, children: t('title') }), _jsx("p", { className: css.description, children: t('description') }), snapshot.loading && snapshot.workspaces.length === 0 && _jsx("div", { className: css.loading, role: "status", "aria-label": t('loading'), children: _jsx(StateDot, { state: "ongoing" }) }), snapshot.error && _jsxs("div", { className: css.error, role: "alert", children: [t('loadError'), " ", _jsx(Button, { size: "sm", onClick: () => { void refresh(); }, children: t('retry') })] }), !snapshot.loading && !snapshot.error && snapshot.workspaces.length === 0 && _jsx("p", { children: t('empty') }), snapshot.workspaces.map(workspace => _jsx(WorkspaceRow, { workspace: workspace, t: t, update: update, audit: audit[workspace.workspaceId], auditActions: auditActions }, workspace.workspaceId))] });
}
//# sourceMappingURL=Panel.js.map