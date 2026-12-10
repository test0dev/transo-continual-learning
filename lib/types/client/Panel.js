import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/** Streamlined workspace-scoped continual-learning panel with grouped Audit Log and Current Memory tabs. */
import { useEffect, useRef, useState } from 'react';
import { Button, Input, Switch, StateDot } from '@deepseek-ai/dsh-client-ui-primitives';
import { AuditLog } from "./AuditLog.js";
import { MemoryView } from "./MemoryView.js";
import css from './Panel.module.css';
const EMPTY_AUDIT = {
    loading: false,
    error: false,
    items: [],
    sources: {},
};
function positiveInteger(value) {
    return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}
function WorkspacePanel({ workspaces, workspace, onSelectWorkspace, t, refresh, update, audit, auditActions, standalone, }) {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [activeTab, setActiveTab] = useState('audit');
    const [draft, setDraft] = useState();
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const openedRef = useRef(new Set());
    const memoryLoadedRef = useRef(new Set());
    const name = workspace.name || t('defaultWorkspace');
    const turns = draft?.turns ?? String(workspace.minTurns);
    const minutes = draft?.minutes ?? String(workspace.minMinutes);
    const conflict = draft !== undefined && draft.revision !== workspace.revision;
    const valid = positiveInteger(turns) && positiveInteger(minutes);
    const changed = Number(turns) !== workspace.minTurns || Number(minutes) !== workspace.minMinutes;
    const resultFailed = workspace.lastResult === 'failed' || workspace.error !== undefined;
    const failureKey = workspace.error === 'memory-invalid'
        ? 'invalidMarkers'
        : workspace.error === 'FS_SANDBOX_DENIED'
            ? 'permissionDenied'
            : 'failed';
    const auditState = audit ?? EMPTY_AUDIT;
    const auditCount = auditState.runs !== undefined ? auditState.runs.length : auditState.items.length;
    const memoryData = auditState.memory?.error ? undefined : auditState.memory?.data;
    const memoryCount = memoryData !== undefined ? memoryData.preferences.length + memoryData.facts.length : undefined;
    useEffect(() => {
        const key = String(workspace.workspaceId);
        if (audit === undefined && !openedRef.current.has(key)) {
            openedRef.current.add(key);
            void auditActions.open(workspace.workspaceId);
        }
        return () => {
            openedRef.current.delete(key);
        };
    }, [audit, auditActions, workspace.workspaceId]);
    useEffect(() => {
        const key = String(workspace.workspaceId);
        if (activeTab === 'memory' && audit?.memory === undefined && auditActions.loadMemory !== undefined && !memoryLoadedRef.current.has(key)) {
            memoryLoadedRef.current.add(key);
            void auditActions.loadMemory(workspace.workspaceId);
        }
        return () => {
            memoryLoadedRef.current.delete(key);
        };
    }, [activeTab, audit?.memory, auditActions, workspace.workspaceId]);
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
                setSettingsOpen(false);
        }
        finally {
            setSaving(false);
        }
    };
    const handleRefresh = () => {
        void refresh();
        void auditActions.open(workspace.workspaceId);
        if (activeTab === 'memory' || audit?.memory !== undefined) {
            void auditActions.loadMemory?.(workspace.workspaceId);
        }
    };
    const statusTone = !workspace.enabled
        ? css.statusDisabled
        : workspace.running
            ? css.statusRunning
            : resultFailed
                ? css.statusFailed
                : css.statusActive;
    const statusLabel = !workspace.enabled
        ? t('statusDisabled')
        : workspace.running
            ? t('statusRunning')
            : resultFailed
                ? t('statusFailed')
                : t('statusActive');
    const Heading = standalone ? 'h1' : 'h2';
    return _jsxs("div", { className: css.workspaceShell, "data-learning-workspace": workspace.workspaceId, children: [_jsxs("header", { className: css.topHeader, children: [_jsxs("div", { className: css.topIdentity, children: [_jsxs("div", { className: css.titleRow, children: [_jsx(Heading, { className: standalone ? css.pageTitle : css.heading, children: t('title') }), _jsxs("span", { className: `${css.statusBadge} ${statusTone}`, children: [_jsx("span", { className: css.statusDot, "aria-hidden": "true" }), statusLabel] })] }), _jsx("p", { className: css.description, children: t('description', { turns: workspace.minTurns, minutes: workspace.minMinutes }) })] }), _jsxs("div", { className: css.topControls, children: [workspaces.length > 1 ? _jsx("select", { className: css.workspaceSelect, "aria-label": t('workspaceLabel'), value: workspace.workspaceId, onChange: (event) => { onSelectWorkspace(event.target.value); }, children: workspaces.map(item => _jsx("option", { value: item.workspaceId, children: item.name || t('defaultWorkspace') }, item.workspaceId)) }) : _jsx("span", { className: css.workspacePill, children: name }), workspace.enabled && _jsx(Button, { size: "sm", "aria-expanded": settingsOpen, onClick: () => { setSettingsOpen(value => !value); }, children: t(settingsOpen ? 'collapse' : 'configure') }), _jsx(Switch, { checked: workspace.enabled, disabled: saving, label: t('toggle', { name }), onChange: (enabled) => { void save({ enabled }); } })] })] }), workspace.enabled && settingsOpen && _jsxs("section", { className: css.settingsDrawer, "aria-label": t('configure'), children: [_jsx("p", { className: css.help, children: t('help') }), _jsxs("form", { className: css.ruleForm, onSubmit: (event) => {
                            event.preventDefault();
                            if (valid && changed && !conflict)
                                void save({ minTurns: Number(turns), minMinutes: Number(minutes) });
                        }, children: [_jsxs("label", { className: css.field, children: [_jsx("span", { children: t('turns') }), _jsx(Input, { type: "number", min: 1, step: 1, value: turns, disabled: saving, onChange: (event) => {
                                            setDraft({ turns: event.target.value, minutes, revision: draft?.revision ?? workspace.revision });
                                        } })] }), _jsx("span", { className: css.orPill, children: t('or') }), _jsxs("label", { className: css.field, children: [_jsx("span", { children: t('minutes') }), _jsx(Input, { type: "number", min: 1, step: 1, value: minutes, disabled: saving, onChange: (event) => {
                                            setDraft({ turns, minutes: event.target.value, revision: draft?.revision ?? workspace.revision });
                                        } })] }), _jsx(Button, { type: "submit", variant: "primary", className: css.save, disabled: saving || !valid || !changed || conflict, children: t(saving ? 'saving' : 'save') })] }), conflict && _jsxs("div", { className: css.inlineError, role: "alert", children: [_jsx("span", { children: t('conflict') }), _jsx(Button, { size: "sm", onClick: () => { setDraft(undefined); setFailed(false); }, children: t('discard') })] }), !valid && _jsx("div", { className: css.inlineError, role: "alert", children: t('invalid') })] }), resultFailed && _jsxs("div", { className: css.errorBanner, role: "alert", children: [_jsx("strong", { children: t(failureKey) }), _jsx("span", { children: t('failedRetained') })] }), failed && _jsx("div", { className: css.errorBanner, role: "alert", children: t('saveError') }), _jsxs("div", { className: css.mainCard, children: [_jsxs("div", { className: css.tabBar, children: [_jsxs("div", { className: css.tabList, role: "tablist", "aria-label": t('title'), children: [_jsxs("button", { type: "button", role: "tab", "aria-selected": activeTab === 'audit', className: `${css.tabButton} ${activeTab === 'audit' ? css.tabButtonActive : ''}`, onClick: () => { setActiveTab('audit'); }, children: [_jsx("span", { children: t('audit.title') }), auditCount > 0 && _jsx("span", { className: css.tabCount, children: auditCount })] }), _jsxs("button", { type: "button", role: "tab", "aria-selected": activeTab === 'memory', className: `${css.tabButton} ${activeTab === 'memory' ? css.tabButtonActive : ''}`, onClick: () => {
                                            setActiveTab('memory');
                                            if (audit?.memory === undefined)
                                                void auditActions.loadMemory?.(workspace.workspaceId);
                                        }, children: [_jsx("span", { children: t('memory.tab') }), memoryCount !== undefined && _jsx("span", { className: css.tabCount, children: memoryCount })] })] }), _jsx(Button, { size: "sm", disabled: auditState.loading, onClick: handleRefresh, children: t('audit.refresh') })] }), _jsx("div", { className: css.tabPanel, role: "tabpanel", children: activeTab === 'audit' ? _jsx(AuditLog, { workspaceId: workspace.workspaceId, name: name, minTurns: workspace.minTurns, minMinutes: workspace.minMinutes, state: auditState, actions: auditActions, t: t }) : _jsx(MemoryView, { workspaceId: workspace.workspaceId, state: auditState, actions: auditActions, t: t }) })] })] });
}
/**
 * Render workspace-scoped continual-learning settings, Audit Log, and active AGENTS.local.md memory.
 * @param props - framework-bound catalog, actions, and dictionary.
 * @returns streamlined continual-learning panel.
 */
export function LearningPanel({ useLearning, useAudit, auditActions, refresh, update, t, standalone = false }) {
    const snapshot = useLearning(value => value);
    const audit = useAudit(value => value);
    const [selectedId, setSelectedId] = useState();
    const selected = snapshot.workspaces.find(item => item.workspaceId === selectedId) ?? snapshot.workspaces[0];
    const Heading = standalone ? 'h1' : 'h2';
    return _jsxs("section", { className: standalone ? css.pageContent : css.panel, "aria-label": t('title'), children: [selected === undefined && _jsxs(_Fragment, { children: [_jsx(Heading, { className: standalone ? css.pageTitle : css.heading, children: t('title') }), _jsx("p", { className: css.description, children: t('description', { turns: 10, minutes: 120 }) })] }), snapshot.loading && snapshot.workspaces.length === 0 && _jsx("div", { className: css.loading, role: "status", "aria-label": t('loading'), children: _jsx(StateDot, { state: "ongoing" }) }), snapshot.error && _jsxs("div", { className: css.errorBanner, role: "alert", children: [_jsx("span", { children: t('loadError') }), _jsx(Button, { size: "sm", onClick: () => { void refresh(); }, children: t('retry') })] }), !snapshot.loading && !snapshot.error && snapshot.workspaces.length === 0 && _jsx("p", { className: css.emptyHint, children: t('empty') }), selected !== undefined && _jsx(WorkspacePanel, { workspaces: snapshot.workspaces, workspace: selected, onSelectWorkspace: setSelectedId, t: t, refresh: refresh, update: update, audit: audit[selected.workspaceId], auditActions: auditActions, standalone: standalone }, selected.workspaceId)] });
}
//# sourceMappingURL=Panel.js.map