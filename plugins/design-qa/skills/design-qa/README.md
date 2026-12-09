# design-qa skill

Claude Code skill that compares a staging page with its Figma frames and logs visual bugs to Notion. Each bug gets an Expected (Figma) screenshot and an Actual (Staging) screenshot.

## Install
Unzip or copy this folder to one of these locations:
- `~/.claude/skills/design-qa/`: available in all your projects
- `<project>/.claude/skills/design-qa/`: only that project (you can commit it to the repo for the team)

## Needs
- Figma connector (official Figma MCP), signed in
- Notion connector, with access to your QA page or database
- Google Chrome and Node 22 or newer (for `scripts/capture.mjs`)
- python3, curl

## Use
In Claude Code, type:

```
/design-qa
```

A form opens in Claude's built-in browser panel beside the chat (Claude desktop app), and shows the QA progress there. Where that isn't available it opens in the chat itself; only in a terminal does it open in your browser. Fill in:
- Notion database (only the first time; after that it's remembered)
- Staging page URL
- Figma frame link, desktop
- Figma frame link, mobile

Click Start QA. Claude compares each section and creates one Notion entry per bug, then shows the form again so you can QA the next page.

The workflow entry point is `SKILL.md`. Detailed launcher, QA rules, measurement, and Notion reporting guidance is in `references/`.
