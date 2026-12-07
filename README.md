# Transo continual learning

Workspace learning for Transo Desktop and explicitly configured Harness Web profiles. Successful direct user turns accumulate across chats in a workspace. The background worker extracts durable preferences and workspace facts with the selected model, then updates only its managed section in `AGENTS.local.md`. User content outside that section is preserved.

Desktop includes this private package through its Transo plugin registry. In a Harness workspace, initialize this repository at `packages/experimental/transo-continual-learning`, run `pnpm install` and the host artifact build, then build this package with `pnpm --filter @deepseek-ai/dsh-transo-continual-learning run build`. The package is a bundle: add `@deepseek-ai/dsh-transo-continual-learning` to a Web profile's bundles, or pass its `cordis.patch.yml` as an explicit Web patch. Both paths mount the Host service and browser controls from the same package.

The automation page shows each workspace's switch, completed-turn count, cadence, progress, and audit log. Defaults are ten completed turns and 120 minutes. Config fields `minTurns`, `minMinutes`, `maxInputBytes`, `maxOutputTokens`, and `timeoutMs` control deployment defaults and call bounds. The page saves workspace-specific cadence with a revision check; disabling a workspace cancels its active worker and clears queued learning input.

Learning uses the existing filesystem and sandbox policy. Invalid memory markers, stale writes, denied writes, cancelled work, and model failures retain the unconsumed turns. A failed run is visible in the workspace status. Unloading cancels and awaits workers before closing storage.

## Persistence and audit

Workspace counters and settings belong to the `continual_learning` SQLite domain. Session records use `plugin:transo-continual-learning/request`, `start`, `end`, and `memory-change`; they are ignorable plugin records and do not extend the released Session event map. Readers validate persisted record JSON before use. The trajectory shows lifecycle receipts; the audit log lists newly committed bullets with model route and permission-checked source excerpts. Source messages remain in their original chats and are not copied into the triggering chat's log.

## Model Experience

Each eligible batch makes an independent bounded auxiliary model call without tools. Its system instructions, effective model configuration, existing memory, and redacted source references are logged before dispatch. The model output must cite provided message ids. The main chat receives no extra message from the worker; the normal agent-instructions plugin reads the updated workspace file on its next request. Auxiliary calls consume tokens separately and do not change the main chat's cached history.

## Known Limitations and Deferred Work

Plugin records have experimental retention semantics; a Session format migration may discard them. Missing or inaccessible source chats appear unavailable in audit details. The package does not import historical records from the earlier in-tree implementation. It requires the owning Harness workspace's compiler configuration and test infrastructure; it is not a standalone application.

`LICENSE` covers this package; `LICENSE.cursor` retains the license of the adapted memory rules.
