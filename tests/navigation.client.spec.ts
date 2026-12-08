// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { resolveSlotLabel, type PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import { expect, it, vi } from 'vitest'
import { registerLearningNavigation } from '../src/client/navigation.tsx'
import type { LearningInjected } from '../src/client/Panel.tsx'
import { en, zh } from '../src/client/locales.ts'

it('joins the sidebar entry to its page without the automation slot and removes both on unload', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SlotRegistry).await()
    const locale = new LocaleRuntime(ctx)
    ctx.provide('locale', locale)
    locale.register('continualLearning', { en, zh })
    locale.setLocale('zh')
    const injectControls = vi.fn<() => LearningInjected>()
    const dispose = ctx.effect(() => registerLearningNavigation(ctx, injectControls), 'learning sidebar')
    ctx.slots.register({
      name: 'root',
      children: { main: { kind: 'keyed', scope: 'root' }, 'sidebar.panellist': { kind: 'list', scope: 'root' } },
    }, ({ renderSlot }: PropsRenderSlots<'main' | 'sidebar.panellist'>) => [
      renderSlot('sidebar.panellist', { size: 16, active: true }),
      renderSlot('main', {}, { entryKey: 'transo-continual-learning' }),
    ])

    const [launcher] = ctx.slots.entries('sidebar.panellist')
    expect(launcher?.options.id).toBe('transo-continual-learning')
    expect(resolveSlotLabel(launcher?.options.label)).toBe(zh.title)
    locale.setLocale('en')
    expect(resolveSlotLabel(launcher?.options.label)).toBe(en.title)
    const [page] = ctx.slots.entries('main')
    expect(page?.options.key).toBe(launcher?.options.id)
    expect(page?.inject).toBe(injectControls)

    await dispose()
    expect(ctx.slots.entries('main')).toHaveLength(0)
    expect(ctx.slots.entries('sidebar.panellist')).toHaveLength(0)
  } finally {
    await ctx.fiber.dispose()
  }
})
