# Kesato Claude Code plugins

## Install
In Claude Code:

```
/plugin marketplace add dwiajengnh/design-qa
/plugin install design-qa@kesato-plugins
```

Update later with `/plugin marketplace update kesato-plugins`.

## design-qa
Compares a staging page with its Figma frames (desktop and mobile) and logs each issue to a Notion database, with an Actual (Staging) and an Expected (Figma) screenshot. Each QA covers a visual comparison (typography, spacing, alignment, colours, images, buttons, radius, shadows), a responsive review (layout, text overflow, images, horizontal scroll, tap targets) and a UX review (hierarchy, readability and contrast, navigation, CTAs, layout consistency, usability), logged with an Expected (UX) note instead of a Figma image.

**Start a QA:** type `/design-qa`. The form opens right in the chat where you called it (in a terminal, where there's no chat form, it opens in your browser): enter the Notion database link (only the first time), the staging URL, and the Figma desktop and mobile frame links, then click **Start QA**. Claude starts right away and writes every bug to Notion with screenshots.

**You need:**
- Figma and Notion connected in your Claude account
- Google Chrome and Node 22 or newer (for screenshots)
- python3 and curl
- Access to your team's Notion QA database

The rules (ignore dummy content, entry format, and so on) are in `plugins/design-qa/skills/design-qa/SKILL.md`.
