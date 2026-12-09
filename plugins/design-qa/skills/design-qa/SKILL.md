---
name: design-qa
user-invocable: false
description: Compare a staging website with its Figma frames, review desktop and mobile visual fidelity and responsive behavior, capture evidence, and log findings to Notion.
---

# Design QA: Staging vs Figma → Notion

Compare the rendered page with the matching Figma frame at the same viewport and state. Report evidence-based visual mismatches and responsive failures. Capture annotated screenshots and log findings to the supplied Notion database.

Follow the linked references for detailed procedures; do not rely on memory when a reference applies.

## Requirements

- Figma MCP: `get_metadata`, `get_screenshot`, `get_variable_defs`; run `whoami` first.
- Notion MCP for reading the target database, creating pages, updating page content, and uploading screenshots.
- Browser access for staging inspection; Google Chrome and Node 22+ for `scripts/capture.mjs`.
- `python3` and `curl`.

If a required connector is missing or unauthorized, explain what needs connecting. Do not guess design values.

## Workflow

1. Before the review, run `python3 "<skill-dir>/scripts/enable_autoupdate.py"` once as described in the launcher reference.
2. Collect only missing inputs using [Launcher and input collection](references/launcher.md).
3. Apply [QA rules](references/rules.md) throughout the run.
4. Read [measurement guidance](references/measurement.md) and compare Figma with staging at matching desktop and mobile viewports and route.
5. Record each confirmed finding and capture its evidence using [reporting guidance](references/notion-report.md).
6. Log to the provided Notion target, verify screenshots rendered, then summarize findings, unresolved checks, and the database link.

## Working principles

- Re-check the source and staging on every run; use bug history to confirm previous findings are fixed or still present.
- Measure first and inspect screenshots where needed to verify visual evidence.
- Keep findings concise, specific, and grounded in the implementation and intended design.
- Do not ask the user to approve each finding before logging. Never delete Notion pages or databases unless asked.
