/** Sidebar navigation to the workspace learning settings. */
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { IconThinkOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { LearningPanel, type LearningInjected, type LearningPanelProps } from './Panel.tsx'
import css from './Panel.module.css'

const PANEL_ID = 'transo-continual-learning' as MainPanelId

function LearningIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return <IconThinkOutlineRegular size={size} />
}

function LearningPage(props: LearningPanelProps) {
  return <div className={css.page}><LearningPanel {...props} standalone /></div>
}

/**
 * Connect the sidebar launcher to its main page while catalog access is granted.
 * @param ctx - client plugin context.
 * @param injectControls - catalog and audit bindings shared with the automation page.
 * @yields disposers for the main page and sidebar entry.
 */
export function* registerLearningNavigation(ctx: Context, injectControls: () => LearningInjected) {
  const t = ctx.locale.bind('continualLearning')
  yield ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: PANEL_ID, locale: 'continualLearning', inject: injectControls,
  }, LearningPage))
  yield ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL_ID, order: 11, locale: 'continualLearning', label: () => t('title'),
  }, LearningIcon))
}
