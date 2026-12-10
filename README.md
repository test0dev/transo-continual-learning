---
description: "Workspace learning, automation controls, audit history, and native trajectory receipts for Transo."
kind: "package-bundle"
---

# Transo continual learning

English | [中文](README.zh.md)

## Summary

Workspace learning for Transo Desktop and explicitly configured Harness Web profiles. Successful direct user turns accumulate across chats in a workspace. The background worker extracts durable preferences and workspace facts with the selected model, then updates only its managed section in `AGENTS.local.md`. User content outside that section is preserved.

## Table of Contents

- [Use this package](#use-this-package)
- [Persistence and audit](#persistence-and-audit)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Desktop includes this private package through its Transo plugin registry. In a Harness workspace, initialize this repository at `packages/biotech/transo-continual-learning`, run `pnpm install` and the host artifact build, then build this package with `pnpm --filter @deepseek-ai/dsh-transo-continual-learning run build`. The package is a bundle: add `@deepseek-ai/dsh-transo-continual-learning` to a Web profile's bundles, or pass its `cordis.patch.yml` as an explicit Web patch. Both paths mount the Host service and browser controls from the same package.

The learning panel provides a workspace switcher, enable switch, collapsible OR rule settings, and two tabs: **Audit log** (grouped background runs with status filters and permission-checked source excerpts) and **Current memory** (active bullets and managed Markdown slice from `AGENTS.local.md`). Defaults are 10 completed turns **or** 120 minutes, evaluated after each completed direct user turn when at least 1 new turn is pending. Config fields `minTurns`, `minMinutes`, `maxInputBytes`, `maxOutputTokens`, and `timeoutMs` control deployment defaults and call bounds. The page saves workspace-specific cadence with a revision check; disabling a workspace cancels its active worker and clears queued learning input.

Learning uses the existing filesystem and sandbox policy. Invalid memory markers, stale writes, denied writes, cancelled work, and model failures retain the unconsumed turns. A failed run is visible in the workspace status. Unloading cancels and awaits workers before closing storage.

<a id="persistence-and-audit"></a>
## Persistence and audit

Workspace counters and settings belong to the `continual_learning` SQLite domain. Session records use `plugin:transo-continual-learning/request`, `start`, `end`, and `memory-change`; they are ignorable plugin records and do not extend the released Session event map. Readers validate persisted record JSON before use. The trajectory shows lifecycle receipts; the audit log lists newly committed bullets with model route and permission-checked source excerpts. Source messages remain in their original chats and are not copied into the triggering chat's log.

`LICENSE` covers this package; `LICENSE.cursor` retains the license of the adapted memory rules.


## Model Experience

### Auxiliary learning request

#### What the model sees

Each eligible batch makes an independent bounded auxiliary model call without tools. Its system instructions, effective model configuration, existing memory, and redacted source references are logged before dispatch. The model output must cite provided message ids. The main chat receives no extra message from the worker; the normal agent-instructions plugin reads the updated `AGENTS.local.md` on its next request.

#### Token effect

Auxiliary calls consume tokens separately, bounded by `maxInputBytes` and `maxOutputTokens`. Updated workspace memory contributes tokens through the normal instruction loader.

#### KV Cache effect

The auxiliary call has separate history and does not rewrite the main chat's existing history. The instruction loader owns any later memory update visible to the main chat.

## Known Limitations and Deferred Work

- Plugin records have experimental retention semantics; a Session format migration may discard them. Missing or inaccessible source chats appear unavailable in audit details. The package does not import historical records from the earlier in-tree implementation. It requires the owning Harness workspace's compiler configuration and test infrastructure; it is not a standalone application.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers</summary>

None.

</details>
