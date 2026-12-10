# Design and implementation measurement

Detailed workflow for reading the Figma source, measuring staging, checking visual fidelity and responsive behavior.

### 1. Figma: structure, tokens, section screenshots
- `get_metadata(fileKey, nodeId)` on each frame. Note the **frame name** (the root node's `name`, for the Notion `Figma` column), the top-level section node IDs, and their x/y/width/height; these are the expected sizes.
  - If `get_metadata` fails because the response is too large (long pages), skip it: take one full-frame `get_screenshot` at native size (`maxDimension` = frame height), then `png_tools.py slice` it and `png_tools.py crop` each section by y range.
- `get_variable_defs` on the frame gives the type scale, colour tokens and shadows (e.g. `Paragraph/16 = Lato 16/26`, `Neutral/600 = #575757`). Compare staging against these.
- **Images:** one whole-frame `get_screenshot` per frame (desktop `maxDimension` 3400, mobile `maxDimension` = frame height), fetched in round 1 (see step 2). These feed the side-by-side images and the evidence crops. Per-section `get_screenshot` (`maxDimension=1440`) is only a fallback for a crop too blurry to read.
  - To get an exact colour from Figma pixels, use `python3 -I scripts/png_tools.py color img.png x0,y0,x1,y1`. It returns the darkest pixel, which is the text colour on a light background.

### 2. Staging: one script run, not the browser pane
**Time budget: the whole QA should take about 3–4 minutes.** Every tool round costs model time, so the run is built from a few big parallel rounds. Don't walk the staging page in the built-in browser; don't resize the pane, scroll it or take pane screenshots. Use the pane only for the launcher form.

**Round 1, one message, all in parallel:** `bug_history.py list`, `get_metadata` for both frames, `get_variable_defs`, `get_screenshot` of the **whole** desktop frame (`maxDimension` 3400; a downscaled image is fine here) and the whole mobile frame (`maxDimension` = frame height), `notion-fetch` of the database, and the Notion duplicate check (`notion-query-data-sources` for live rows with this staging URL). If tools are deferred, load every tool the run needs (Figma, Notion query/create-pages/create-file-upload) in ONE `ToolSearch` before this round.

**Round 2, one Bash call:** curl both Figma images into `<scratch>/fig/`, write `<scratch>/run.json`, and run `node "<skill-dir>/scripts/qa_run.mjs" <scratch>/run.json` (about 10–20 s). Its header documents run.json:
- `checks` = the bug-history checks (2.0), as `{"<name>": "<JS expression>"}`.
- `figma.desktop` / `figma.mobile` = the PNG path, the Figma frame `width` (the PNG's original width before downscaling, as `get_screenshot` reports it), and `sections` = the top-level sections from `get_metadata` (`name`, `y`, `h`, with y relative to the frame).

In headless Chrome, all in parallel, it:
- measures desktop 1440×900 and mobile 390×844 with `measure.js` (sections, children, the font style list, overflow, clipped text, fixed elements, check results) and prints the JSON;
- runs the **full-height check** at 1440×700 and 390×667 and prints the first section's height at both window heights;
- builds **side-by-side images** `side_<vp>_<n>.jpg`: Figma on the left (blue lines = Figma sections), staging on the right (red lines = staging sections with their heights), animations finished and lazy images loaded.

**Round 3:** open all the `side_*.jpg` images in ONE message (parallel Reads). Find the visual bugs by comparing left and right section by section, the way a person would. Confirm sizes from the measure JSON and the `get_metadata` numbers, which are already in context. Make an extra headless or JS call only if a number you need is missing. Then go straight to the bug list (step 3).

**Figma evidence images:** crop them from the whole-frame PNGs you already have (`png_tools.py crop`). In the `figma` shot, set `"scale"` = PNG width ÷ Figma frame width, so the boxes use Figma coordinates. Fetch a per-section `get_screenshot` only when the crop is too blurry to read the labelled detail.

**2.0 Bug history first.** Run `python3 "<skill-dir>/scripts/bug_history.py" list "<staging url>"`. Each saved bug has a `check`. Put the saved bugs into run.json `checks` (`{"<bug name>": "<JS expression>"}`; use the `check` itself when it is already a JS expression, otherwise write one). `qa_run.mjs` measures them at both viewports and prints the results under `checks` in each measure JSON. Still wrong → it's on this run's bug list with the same Name, Device and Type. Now correct → leave it out and list it as "fixed on staging" in the report.

- **Visual sweep (every run, every viewport):** using the `measure.js` JSON, compare the header, each section, forms, and footer against the matching Figma frame: section order, padding and gaps, widths and left edges, mobile stacking, images, buttons. For repeated components, compare one representative; expand to the rest only if it differs.
- **Font style check (every run, every viewport):** compare each row of the `fonts` list with the Figma type tokens from `get_variable_defs`: report a wrong family (e.g. Lato where Figma uses Raleway) or wrong weight (e.g. 700 where Figma says SemiBold 600), then find the affected elements from the example. Sizes off by more than 5px count too, unless the row is a heading that Figma sizes differently per viewport.
- **Full-height check (see rules):** read the `full height` lines that `qa_run.mjs` prints (first section at 900/700 and 844/667 window heights). If the full-height section isn't the first one, check it with one extra headless call.
- **Numbers first, images only for suspects.** Find problems from the JSON vs `get_metadata` / `get_variable_defs`, not by looking at pictures. Open an image only for a section the numbers flag as suspect, or for a thing numbers can't judge (a wrong icon or logo, text on a photo).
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

**Responsive review** (mobile viewport, whenever a mobile Figma frame is given; also do the overflow checks on desktop):
- **Layout adaptation:** columns stack the way the mobile frame shows; section order and spacing match the mobile frame, not a squeezed desktop layout.
- **Horizontal scroll:** `document.documentElement.scrollWidth === innerWidth`. If not, find the culprit: elements whose `rect.right > innerWidth + 1` or `rect.left < -1`.
- **Text overflow:** for text elements, report when `el.scrollWidth > el.clientWidth + 1` or `el.scrollHeight > el.clientHeight + 1` while `overflow` is `hidden` / `clip` (text cut off), when `textOverflow` is `ellipsis` on a heading or button label that Figma shows in full, when a long word or URL sticks out of its container, or when text overlaps a neighbouring element (rects intersect).
- **Image behaviour:** images fit the viewport width, keep their aspect ratio, aren't stretched or squashed, and the crop on mobile still shows the subject. No image wider than its container.
- **Element positioning:** nothing off-screen or overlapping (sticky header / floating buttons covering content or each other); fixed elements leave the main CTA visible.
- **Button usability:** buttons too wide for the screen or with wrapping labels. **Don't check or report tap-target size (44×44px) or input font size (16px)**; the user removed those checks.

