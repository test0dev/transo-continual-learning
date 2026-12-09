/** Browser controls for workspace-scoped continual learning. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-schedule/client'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import remote from '@deepseek-ai/dsh-transo-continual-learning/remote'
import { createLearningSource } from './source.ts'
import { createAuditSource } from './audit-source.ts'
import { watchLearningChanges } from './watch-changes.ts'
import { LearningPanel, type LearningInjected } from './Panel.tsx'
import { registerLearningNavigation } from './navigation.tsx'
import { en, zh } from './locales.ts'
import { registerLearningTrajectory } from './trajectory-adapter.ts'

/** Client services required by the learning controls. */
export const inject = ['slots', 'locale', 'remote', 'remoteAccess']

/**
 * Register the workspace controls and their shared catalog.
 * @param ctx - client plugin context.
 */
function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('continualLearning', { en, zh }), 'continual-learning: dictionaries')
  ctx.inject(['uiConversation'], registerLearningTrajectory)
  const audit = createAuditSource({
    audit: async (request) => {
      const result = await ctx.remote.continualLearning.audit(request)
      if (!result.ok) throw result.error
      return result.value
    },
    auditSources: async (request) => {
      const result = await ctx.remote.continualLearning.auditSources(request)
      if (!result.ok) throw result.error
      return result.value
    },
    memorySnapshot: async (request) => {
      const result = await ctx.remote.continualLearning.memorySnapshot(request)
      if (!result.ok) throw result.error
      return result.value
    },
  })
  const catalog = createLearningSource({
    catalog: () => ctx.remote.continualLearning.catalog(),
    update: request => ctx.remote.continualLearning.update(request),
    subscribeChanged: listener => watchLearningChanges(ctx.remote, () => { listener(); audit.invalidate() }, (error) => { console.error('continual-learning: change subscription failed', error) }),
    subscribeReset: listener => ctx.on('connection/reset', () => { audit.invalidate(); listener() }),
  })
  const injectControls = (): LearningInjected => ({
    hooks: { learning: catalog.source, audit: audit.source },
    auditActions: audit.actions, refresh: catalog.refresh, update: catalog.update,
  })
  ctx.remoteAccess.whenAccess('continualLearning/catalog', function* () {
    yield* registerLearningNavigation(ctx, injectControls)
    yield ctx.slots.inject('schedule.manager.extensions', () => ctx.slots.register({
      name: 'schedule.manager.extensions', id: 'continual-learning', locale: 'continualLearning', inject: injectControls,
    }, LearningPanel))
  })
}

/**
 * Mount the typed Remote and its workspace controls for the plugin lifetime.
 * @param ctx - client plugin context.
 * @returns disposer that removes the controls before their Remote.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const unmountRemote = await ctx.remote.$mount(remote)
  const ui = ctx.inject(['remote.continualLearning', 'slots', 'locale', 'remoteAccess'], registerUi)
  try {
    await ui
  } catch (error) {
    await ui.dispose()
    await unmountRemote()
    throw error
  }
  return async () => {
    await ui.dispose()
    await unmountRemote()
  }
}
