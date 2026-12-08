import { jsx as _jsx } from "react/jsx-runtime";
import { IconThinkOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives';
import { LearningPanel } from "./Panel.js";
import css from './Panel.module.css';
const PANEL_ID = 'transo-continual-learning';
function LearningIcon({ size }) {
    return _jsx(IconThinkOutlineRegular, { size: size });
}
function LearningPage(props) {
    return _jsx("div", { className: css.page, children: _jsx(LearningPanel, { ...props, standalone: true }) });
}
/**
 * Connect the sidebar launcher to its main page while catalog access is granted.
 * @param ctx - client plugin context.
 * @param injectControls - catalog and audit bindings shared with the automation page.
 * @yields disposers for the main page and sidebar entry.
 */
export function* registerLearningNavigation(ctx, injectControls) {
    const t = ctx.locale.bind('continualLearning');
    yield ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main', key: PANEL_ID, locale: 'continualLearning', inject: injectControls,
    }, LearningPage));
    yield ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: PANEL_ID, order: 11, locale: 'continualLearning', label: () => t('title'),
    }, LearningIcon));
}
//# sourceMappingURL=navigation.js.map