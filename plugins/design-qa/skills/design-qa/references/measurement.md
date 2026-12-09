# Design and implementation measurement

Detailed workflow for reading the Figma source, measuring staging, checking responsive behavior, testing interactions, and conducting the basic UX review.

### 1. Figma: structure, tokens, section screenshots
- `get_metadata(fileKey, nodeId)` on each frame. Note the **frame name** (the root node's `name`, for the Notion `Figma` column), the top-level section node IDs, and their x/y/width/height; these are the expected sizes.
  - If `get_metadata` fails because the response is too large (long pages), skip it: take one full-frame `get_screenshot` at native size (`maxDimension` = frame height), then `png_tools.py slice` it and `png_tools.py crop` each section by y range.
- `get_variable_defs` on the frame gives the type scale, colour tokens and shadows (e.g. `Paragraph/16 = Lato 16/26`, `Neutral/600 = #575757`). Compare staging against these.
- **Fast path (same images):** take ONE `get_screenshot` of the whole frame with `maxDimension` = the frame height, download it, and check its pixel size with `png_tools.py`. If it came back at full size (width = frame width), crop each section from it with `png_tools.py crop` using the section y/height from `get_metadata`. If it came back smaller (downscaled), don't use it; fall back to the per-section call below, so images stay sharp.
- Fallback: `get_screenshot(fileKey, sectionNodeId, maxDimension=1440)` for each section. Download it with the curl the tool prints, into `<scratch>/figma/sNN_<name>.png`.
  - Don't screenshot a whole 10,000px frame at full size; it gets downscaled. For a tall mobile frame, fetch it at native width, then run `png_tools.py slice`.
  - To get an exact colour from Figma pixels, use `python3 -I scripts/png_tools.py color img.png x0,y0,x1,y1`. It returns the darkest pixel, which is the text colour on a light background.

### 2. Staging: walk the page at the same viewports
**2.0 Bug history first.** Run `python3 "<skill-dir>/scripts/bug_history.py" list "<staging url>"`. Each saved bug has a `check` (what to measure and the expected value). Re-measure **every** one of them during this step (fold the checks into the measuring script), whatever Notion currently holds. Still wrong → it's on this run's bug list with the same Name, Device and Type. Now correct → leave it out and list it as "fixed on staging" in the report.

- **Fixed coverage (every run, every viewport), so results don't depend on what catches the eye:** the header, every section in `main`, any forms, and the **footer**. In the measuring script, collect the computed `fontFamily` + `fontWeight` + `fontSize` of **every** visible text element (headings, paragraphs, labels, links, buttons, list items, footer titles and links, form labels and inputs), grouped by unique style, and compare each group against the Figma type tokens (wrong family, e.g. Lato where Figma uses Raleway; weight 700 where Figma says SemiBold 600). Also read: text-column and image widths / left edges per section vs Figma (narrow or shifted columns), the order of image vs text on mobile vs the mobile frame, `textDecorationLine` of inline links vs Figma, form label weight and required-marker contrast, and floating elements (WhatsApp, back-to-top) vs Figma.
- Desktop is 1440×900. Mobile is 390×844 (or whatever the Figma frame width is). Reset the browser viewport when you're done.
- List the sections with their top/height, then compare them one by one against the Figma sections:
  ```js
  [...document.querySelectorAll('main section, article section')].map(e=>[e.className.split(' ')[0], Math.round(e.getBoundingClientRect().top+scrollY), e.offsetHeight])
  ```
- **Numbers first, images only for suspects (speed rule).** Find problems from the measured JSON vs `get_metadata` / `get_variable_defs`, not by looking at pictures. Don't cut the staging page or the Figma frame into slices to compare them by eye, and don't open every section image. Open an image (Figma section or staging view) **only for a section the numbers flag as suspect**, or for a thing numbers can't judge (e.g. a wrong icon or logo, text on a photo). Budget: about **8 images per viewport** for this whole step (2, 2b and 2c together); go over it only to confirm a specific suspected bug. The budget limits images only, never the measuring: the fixed coverage above and the bug-history checks always run in full.
- **Measure in one go:** per viewport, run ONE script that first scrolls to the bottom and back (so lazy-loaded parts render), then returns JSON for every section and its key children. Compare from that JSON; only make extra calls to re-check a suspected bug.
- Measure the real values with `getBoundingClientRect` and `getComputedStyle`. Don't rely on screenshots for numbers. Read at least:
  - **Text:** `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, `textAlign`, `color`.
  - **Box:** rect, `padding`, `margin`, `gap`, `backgroundColor`, `backgroundImage`, `borderWidth` / `borderStyle` / `borderColor`, `borderRadius`, `boxShadow`, `filter`, `opacity`.
  - **Images** (`img`, `picture`, `video`, and elements with a `background-image`): rendered rect, `naturalWidth` / `naturalHeight`, `objectFit`, `objectPosition`, `backgroundSize` / `backgroundPosition`.
  - **Buttons and links styled as buttons:** rect (height and width), `padding`, `borderRadius`, `border*`, `backgroundColor`, `color`, `fontSize`, `fontWeight`, `boxShadow`.
- **Visual comparison checklist** (per section, vs Figma `get_metadata` / `get_variable_defs`):
  - Typography: family, size, weight, line-height (and letter-spacing if Figma sets one).
  - Spacing: section padding, gaps between items, margins between heading / text / button.
  - Alignment and positioning: left edges line up with the grid / the element Figma aligns them to; centring; element order.
  - Colours and backgrounds: text, section backgrounds, card backgrounds, overlays and gradients vs tokens.
  - Images: box size and **aspect ratio** of the image frame (`rect.width / rect.height` vs the Figma frame), and **cropping**: `objectFit` should be `cover` / `contain` as Figma shows; the image must not be stretched (with `objectFit: fill`, rendered ratio ≠ natural ratio by more than ~3%) or cut in a way that hides the subject. Ignore which picture is used.
  - Buttons: height, width (or padding), radius, border, fill, text style; all buttons of one style look the same across the page.
  - Details: border radius, borders, shadows (`boxShadow` vs the Figma effect), dividers, icons.
- Check for elements present in Figma but missing on staging, e.g. floating buttons, icons and badges.
- If `scrollTo` doesn't repaint in the built-in browser, do one real `computer` scroll and then take the screenshot.

**Responsive review** (mobile viewport, whenever a mobile Figma frame is given; also do the overflow checks on desktop):
- **Layout adaptation:** columns stack the way the mobile frame shows; section order and spacing match the mobile frame, not a squeezed desktop layout.
- **Horizontal scroll:** `document.documentElement.scrollWidth === innerWidth`. If not, find the culprit: elements whose `rect.right > innerWidth + 1` or `rect.left < -1`.
- **Text overflow:** for text elements, report when `el.scrollWidth > el.clientWidth + 1` or `el.scrollHeight > el.clientHeight + 1` while `overflow` is `hidden` / `clip` (text cut off), when `textOverflow` is `ellipsis` on a heading or button label that Figma shows in full, when a long word or URL sticks out of its container, or when text overlaps a neighbouring element (rects intersect).
- **Image behaviour:** images fit the viewport width, keep their aspect ratio, aren't stretched or squashed, and the crop on mobile still shows the subject. No image wider than its container.
- **Element positioning:** nothing off-screen or overlapping (sticky header / floating buttons covering content or each other); fixed elements leave the main CTA visible.
- **Button usability:** tap targets at least **44×44px** (measure the clickable rect, including padding); at least **8px** between neighbouring tap targets; form inputs with `fontSize` under 16px (iOS zooms in on focus); buttons too wide for the screen or with wrapping labels.

### 2b. Interaction check: hover, open menu (UX)
**Don't check keyboard focus** (Tab / focus rings / `:focus-visible`) and don't report focus issues; the user removed that check.
Do this after the static pass, per viewport. Hover is desktop only.

**This is a UX check, not a Figma comparison.** Don't look for hover / menu frames in Figma and don't ask the user for them. The question is only: does each interaction behave the way a user would expect?

- **What to test:** one of each kind, not every repeated item: a main nav link, each button style, a linked card, a form field, the menu toggle (hamburger), and any dropdown, language switcher or search overlay.
- **Hover:** JS can't trigger `:hover`. Before hovering, save the computed styles of the element **and its children** (`color`, `backgroundColor`, `borderColor`, `boxShadow`, `textDecorationLine`, `opacity`, `transform`, height). Move the real pointer onto it with `computer` hover, wait about 600ms, then read the same values in the next JS call and diff them. Check `el.matches(':hover')` is true, otherwise the pointer missed. Often only a child changes (an overlay fades in, text slides), so reading the element alone gives a false "no change". Move the pointer away afterwards.
- **Open menu / overlay:** open it the way a user would. After the animation, read the panel's rect, `document.documentElement.scrollWidth`, `getComputedStyle(document.body).overflow` and `document.activeElement`. Then close it (close button, then `Escape` on a second try) and read them again. Close everything before you carry on.

**Report these:**
- *Hover:* a clickable element gives no feedback at all (nothing changes on it or its children); hover makes text unreadable; hover moves or resizes neighbouring content; two elements of the same kind behave differently; information that only appears on hover has no way to be seen on mobile.
- *Menu / overlay:* it doesn't open, or can't be closed; it's cut off or causes horizontal scroll; the page behind still scrolls while it's open; after closing, the page stays locked or the menu still covers something.

**Don't report:** taste (which colour or animation the hover uses), a missing hover on something that isn't clickable, or anything you only saw in a screenshot and couldn't confirm from the values.

Type is `Improvement`, or `Bug` when something doesn't work at all (menu won't open or close, page stays locked). These entries have no Figma reference; see steps 4 and 5 for how to log them.

### 2c. UX review
Do this once per viewport, after 2b, mostly from the JSON you already measured. Take **at most one browser screenshot per viewport** for the whole UX review (a first-screen view, for above-the-fold CTA and hierarchy); use measured values for everything else, and images you already opened in step 2. **This is a UX check, not a Figma comparison:** it also covers problems that exist in Figma itself. Be selective: report only clear problems a user would notice, backed by a measured value or an obvious visual fact, not taste. Aim for the few that matter most (usually 0–6 per page), not a long list.

- **Visual hierarchy:** each section has one clear heading that is bigger or heavier than its body text; the page's main heading (H1 / hero title) is the most prominent text; headings follow the same scale across sections (no H2 that is smaller than another section's H3); secondary content doesn't compete with primary content.
- **Content readability:** colour contrast of text against its real background, measured with the WCAG formula — at least **4.5:1** for body text and **3:1** for large text (≥24px, or ≥18.66px bold) and for button / input borders and icons. Walk up the ancestors to find the first non-transparent `backgroundColor`; if the text sits on an image or gradient, judge it from the screenshot and mark "verify with designer". Also flag body text under 14px on mobile (16px recommended), line-height under 1.3× the font size for body text, lines longer than ~90 characters on desktop (`rect.width / (fontSize × 0.5)`), and long centred or justified paragraphs.
- **Navigation clarity:** the current page is marked in the nav; nav labels are visible (not icon-only without a label or `aria-label`); the logo links home; the mobile menu toggle is easy to find; important nav items aren't hidden only in a hover menu.
- **CTA visibility and consistency:** the primary CTA is visible in the first screen (above the fold) at both viewports; it stands out from secondary actions (fill vs outline, size, contrast); the same action uses the same button style and label everywhere on the page; no two equally strong CTAs fighting in one section; links look clickable (underline or clear colour difference from body text).
- **Layout consistency:** content width / container edges are the same across sections; section vertical padding follows one rhythm (flag outliers that differ by more than ~25% from the rest, if Figma doesn't do the same); cards in one row have equal heights and aligned buttons; repeated components (cards, list items) use the same spacing and style.
- **Potential usability problems:** small tap targets (see responsive review); clickable things that don't look clickable, or non-clickable things that look like buttons; form fields without a visible label (placeholder only); missing feedback (no hover, see 2b); content hidden behind sticky / floating elements; carousels with no visible controls or indicators; important text baked into images.

Contrast helper (paste into the measuring script):
```js
const L=c=>{const[r,g,b]=c.match(/[\d.]+/g).slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
const bgOf=el=>{for(let e=el;e;e=e.parentElement){const b=getComputedStyle(e).backgroundColor;if(!/rgba\(.*,\s*0\)|transparent/.test(b))return b}return 'rgb(255,255,255)'};
const contrast=el=>{const a=L(getComputedStyle(el).color),b=L(bgOf(el));return +((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)};
```

Logging UX review findings: Type `Improvement` (or `Bug` when it blocks the user, e.g. CTA hidden behind another element, text unreadable at under 3:1). Device is where you saw it. Use `### Expected (UX)` with the expected behaviour in plain words, no Figma image. If Figma shows the same problem, add the bullet "Also in Figma, verify with designer".
