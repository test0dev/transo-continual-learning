# Continual Learning

A workspace continual learning plugin for DeepSeek Harness that distills lasting preferences and workspace facts from chat history to improve future sessions.

## Features

- **Automatic Workspace Memory**: Summarizes completed user turns in the background to extract reusable preferences and workspace facts into the managed section of `AGENTS.local.md` without altering user-authored content.
- **Per-Workspace Controls**: Enable or disable learning per workspace and customize trigger thresholds (by turn count or elapsed time).
- **Current Memory View**: Inspect active preference and fact entries alongside the managed Markdown section for each workspace.
- **Audit Log & Traceability**: Review grouped background learning runs, run statuses, newly added entries, and redacted source excerpts.
