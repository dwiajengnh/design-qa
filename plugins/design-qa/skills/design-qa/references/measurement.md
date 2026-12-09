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
**2.0 Bug history first.** Run `python3 "<skill-dir>/scripts/bug_history.py" list "<staging url>"`. Each saved bug has a `check` (what to measure and the expected value). Re-measure each saved bug using its recorded check before the general visual sweep. Still wrong → it's on this run's bug list with the same Name, Device and Type. Now correct → leave it out and list it as "fixed on staging" in the report.

- **Fast visual sweep (every run, every viewport):** compare the header, each section, forms, and footer against the matching Figma frame. First use section boundaries and a quick page scan to identify likely mismatches. Don't collect computed styles for every visible text element. Measure only the affected element, its nearest relevant container, and the matching Figma value. For repeated components, measure one representative; expand to the rest only if it differs. Confirm section order, major widths, alignment, and mobile stacking against the frame.
- **Font style check (every run, every viewport, one script):** read every visible text element (header, `main`, forms, footer) but return only the **unique** combinations of `fontFamily` (first name) + `fontWeight` + `fontSize` + `lineHeight`, each with a count and one example selector/text, e.g. `Raleway 600 32/38 ×12 (h2.title "Choose...")`. This is usually 10–20 rows. Compare each row with the Figma type tokens from `get_variable_defs`: report a wrong family (e.g. Lato where Figma uses Raleway) or wrong weight (e.g. 700 where Figma says SemiBold 600), then find the affected elements from the example selector. Sizes off by more than 5px count too, unless the row is a heading that Figma sizes differently per viewport.
  ```js
  const m={};for(const e of document.querySelectorAll('header *,main *,footer *,form *')){if(!e.offsetHeight||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;const s=getComputedStyle(e),k=[s.fontFamily.split(',')[0].replace(/["']/g,''),s.fontWeight,parseFloat(s.fontSize)+'/'+(parseFloat(s.lineHeight)||'normal')].join(' ');(m[k]??={n:0,ex:e.tagName.toLowerCase()+(e.className&&typeof e.className=='string'?'.'+e.className.trim().split(/\s+/)[0]:'')+' "'+e.textContent.trim().slice(0,25)+'"'}).n++}JSON.stringify(Object.entries(m).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>`${k} ×${v.n} (${v.ex})`))
  ```
- Desktop is 1440×900. Mobile is 390×844 (or whatever the Figma frame width is). Reset the browser viewport when you're done.
- List the sections with their top/height, then compare them one by one against the Figma sections:
  ```js
  [...document.querySelectorAll('main section, article section')].map(e=>[e.className.split(' ')[0], Math.round(e.getBoundingClientRect().top+scrollY), e.offsetHeight])
  ```
- **Numbers first, images only for suspects (speed rule).** Find problems from the measured JSON vs `get_metadata` / `get_variable_defs`, not by looking at pictures. Don't cut the staging page or the Figma frame into slices to compare them by eye, and don't open every section image. Open an image (Figma section or staging view) **only for a section the numbers flag as suspect**, or for a thing numbers can't judge (e.g. a wrong icon or logo, text on a photo). Budget: aim for no more than **3 images per viewport**; take more only when needed to confirm a specific suspected mismatch. The budget limits images only, never the measuring: the page-level visual sweep and saved bug checks still cover the full page.
- **Measure only what helps decide:** per viewport, run one lightweight script to reveal lazy-loaded content and collect section boundaries plus page overflow. Then measure only elements flagged by the sweep, saved bugs, or obvious candidates. Do not dump every child element into JSON.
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

