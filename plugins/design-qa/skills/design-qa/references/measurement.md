# Design and implementation measurement

Detailed workflow for reading the Figma source, measuring staging, checking visual fidelity and responsive behavior.

### 1. Figma: structure, tokens, section screenshots
- `get_metadata(fileKey, nodeId)` on each frame. Note the **frame name** (the root node's `name`, for the Notion `Figma` column), the top-level section node IDs, and their x/y/width/height; these are the expected sizes.
  - If `get_metadata` fails because the response is too large (long pages), skip it: take one full-frame `get_screenshot` at native size (`maxDimension` = frame height), then `png_tools.py slice` it and `png_tools.py crop` each section by y range.
- `get_variable_defs` on the frame gives the type scale, colour tokens and shadows (e.g. `Paragraph/16 = Lato 16/26`, `Neutral/600 = #575757`). Compare staging against these.
- **Fast path (same images):** take ONE `get_screenshot` of the whole frame with `maxDimension` = the frame height, download it, and check its pixel size with `png_tools.py`. If it came back at full size (width = frame width), crop each section from it with `png_tools.py crop` using the section y/height from `get_metadata`. If it came back smaller (downscaled), don't use it; fall back to the per-section call below, so images stay sharp.
- Fallback: `get_screenshot(fileKey, sectionNodeId, maxDimension=1440)` for each section. Download it with the curl the tool prints, into `<scratch>/figma/sNN_<name>.png`.
  - Don't screenshot a whole 10,000px frame at full size; it gets downscaled. For a tall mobile frame, fetch it at native width, then run `png_tools.py slice`.
  - To get an exact colour from Figma pixels, use `python3 -I scripts/png_tools.py color img.png x0,y0,x1,y1`. It returns the darkest pixel, which is the text colour on a light background.

### 2. Staging: walk the page at the same viewports
**Speed rules (they don't change what is checked):**
- **Order:** do the whole desktop pass first (measure, decide, note bugs), then switch to mobile **once**. Don't switch viewports back and forth; if the viewport resets by itself, set it again and re-run the measuring script.
- **One measuring call per viewport:** read `<skill-dir>/scripts/measure.js` once and paste the whole file into the browser JS tool. In one call it scrolls the page (lazy content), then returns: section boxes with padding/margin/background and their key children (text, images with natural size and fit, buttons, links, radius, shadow), the **font style list** (unique family + weight + size/line-height with a count and an example), overflow culprits, clipped text, fixed elements, and your saved-bug checks. Compare everything from that JSON. Make an extra JS call only to look closer at one suspected bug.
- **Images:** at most 3 per viewport. Before opening a Figma image, crop it to the suspect area with `png_tools.py crop`; never open a whole-frame image to "look around".

**2.0 Bug history first.** Run `python3 "<skill-dir>/scripts/bug_history.py" list "<staging url>"`. Each saved bug has a `check`. Before running `measure.js`, set `window.__qaChecks = {"<bug name>": "<JS expression>"}` for the saved bugs of this viewport (use the `check` itself when it is already a JS expression, otherwise write one), so they are measured in the same call. Still wrong → it's on this run's bug list with the same Name, Device and Type. Now correct → leave it out and list it as "fixed on staging" in the report.

- **Visual sweep (every run, every viewport):** using the `measure.js` JSON, compare the header, each section, forms, and footer against the matching Figma frame: section order, padding and gaps, widths and left edges, mobile stacking, images, buttons. For repeated components, compare one representative; expand to the rest only if it differs.
- **Font style check (every run, every viewport):** compare each row of the `fonts` list with the Figma type tokens from `get_variable_defs`: report a wrong family (e.g. Lato where Figma uses Raleway) or wrong weight (e.g. 700 where Figma says SemiBold 600), then find the affected elements from the example. Sizes off by more than 5px count too, unless the row is a heading that Figma sizes differently per viewport.
- **Full-height check (see rules):** after `measure.js` at each viewport, for any section that is 750px tall in the desktop frame (or one screen tall in the mobile frame), resize to the second height (1440×700 / 390×667), run one small call — `[innerHeight, el.offsetHeight, getComputedStyle(el).height, getComputedStyle(el).minHeight, getComputedStyle(el).maxHeight]` — then set the viewport back. This is the only extra viewport change allowed.
- Desktop is 1440×900. Mobile is 390×844 (or whatever the Figma frame width is). Reset the browser viewport when you're done.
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
- If `scrollTo` doesn't repaint in the built-in browser, do one real `computer` scroll and then take the screenshot.

**Responsive review** (mobile viewport, whenever a mobile Figma frame is given; also do the overflow checks on desktop):
- **Layout adaptation:** columns stack the way the mobile frame shows; section order and spacing match the mobile frame, not a squeezed desktop layout.
- **Horizontal scroll:** `document.documentElement.scrollWidth === innerWidth`. If not, find the culprit: elements whose `rect.right > innerWidth + 1` or `rect.left < -1`.
- **Text overflow:** for text elements, report when `el.scrollWidth > el.clientWidth + 1` or `el.scrollHeight > el.clientHeight + 1` while `overflow` is `hidden` / `clip` (text cut off), when `textOverflow` is `ellipsis` on a heading or button label that Figma shows in full, when a long word or URL sticks out of its container, or when text overlaps a neighbouring element (rects intersect).
- **Image behaviour:** images fit the viewport width, keep their aspect ratio, aren't stretched or squashed, and the crop on mobile still shows the subject. No image wider than its container.
- **Element positioning:** nothing off-screen or overlapping (sticky header / floating buttons covering content or each other); fixed elements leave the main CTA visible.
- **Button usability:** buttons too wide for the screen or with wrapping labels. **Don't check or report tap-target size (44×44px) or input font size (16px)**; the user removed those checks.

