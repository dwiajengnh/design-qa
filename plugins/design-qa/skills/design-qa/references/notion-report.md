# Findings, screenshots, and Notion reporting

Detailed instructions for recording findings, capturing evidence, writing Notion entries, and reporting results.

### 3. Bug list
**Name** = one short plain phrase that says what's wrong and where, like a sentence without a full stop, e.g. "Offer card too short", "Title too small in hero", "WhatsApp button missing on mobile". **Never use a colon (:)** or "Section – issue" style in the Name.

Start from the bug-history bugs that still reproduce (same Names), then add the new ones. Save the full list straight away, before Notion: write it to `<scratch>/bugs.json` as a list of `{"name","device","type","section","check","actual","expected"}` (`check` = how to re-measure it, e.g. `"footer .widget-title fontFamily = Raleway"`, `"header search button rect ≥ 44×44"`) and run `python3 "<skill-dir>/scripts/bug_history.py" add "<staging url>" <scratch>/bugs.json`. Only if the user says a bug is wrong, forget it with `bug_history.py drop "<staging url>" "<name>"`.

For each bug, decide: Name, Page/section, Device (Desktop / Mobile / Both), Type (Bug / Improvement), actual on staging, and expected from Figma. Don't show it for approval; go straight on to screenshots and Notion. For size, spacing and font-size bugs, note the staging value and the Figma value; they go in the Notion body (see the writing rules). For an interaction issue from step 2b, mention the state in the Name, e.g. "Nav links have no hover state", "Mobile menu can't be closed"; hover issues are Device `Desktop`, and "expected" is the behaviour a user would expect, not a Figma value. UX review findings from step 2c work the same way, e.g. "Hero text hard to read on photo", "Primary CTA below the fold on mobile", "Two button styles for Book now".

### 4. Annotated staging screenshots
Write a spec JSON with one shot per bug and viewport, and run:
```bash
node <skill-dir>/scripts/capture.mjs <scratch>/spec.json
```
The helpers available in each shot's `script` are documented at the top of `capture.mjs`:
- `__mark(el,'label')` outlines an element in red with a label.
- `__box(x,y,w,h,'label')` draws a dashed box for a missing element.
- `__guide(x)` draws a cyan line marking the expected edge.
- `__abs(section,0)` sets the clip to the whole section.
- `__hideHeader()` hides a sticky header.

**Device = Both needs two of everything.** For every bug or improvement marked `Both`, capture TWO staging shots (one with `"viewport": "desktop"`, one with `"viewport": "mobile"`, each with its own label and measurements) and prepare TWO Figma images (the matching section from the desktop frame AND from the mobile frame). Never log a `Both` entry with only desktop images. `Desktop` bugs get desktop images only; `Mobile` bugs get mobile images only.

Put the measured numbers in the label, e.g. `'Card height 520px – Figma 580px'`. Open each output PNG and check it before uploading. Pair each staging shot with the matching Figma section image; crop that with `png_tools.py crop` if the section image covers more than one area.

Interaction issues (step 2b): `capture.mjs` only runs JS, so set the state up inside the shot's `script`:
- **Open menu:** click the toggle and wait before marking. The script may be async, e.g. `(async()=>{document.querySelector('.menu-toggle').click(); await new Promise(r=>setTimeout(r,600)); const m=document.querySelector('.mobile-menu'); __mark(m,'Menu cut off at the bottom'); return __abs(m,0)})()`. Don't call `__hideHeader()` when the menu lives inside the header.
- **Hover:** it can't be shown in headless Chrome. Mark the element in its normal state and put both states in the label, e.g. `'No change on hover'`.
- These entries have no Figma image. Upload only the staging shot.

UX review findings (step 2c) and responsive issues: mark the element(s) with `__mark` and put the measured value in the label, e.g. `'Contrast 2.8:1 – needs 4.5:1'`, `'Tap target 32×32px – min 44×44px'`, `'Text cut off (overflow hidden)'`. For "CTA below the fold", take a viewport-height shot from the top and use `__box` for where the fold is. UX review entries upload only the staging shot; responsive mismatches against the mobile frame get the Figma image as usual.

### 5. Notion
1. `notion-fetch` the database. Use its `collection://` id as `data_source_id` and its **exact** property names and options. Don't add columns without asking. If there's no Severity column, leave severity out.
   - **Row order:** new entries must appear at the bottom of the table, not in the middle. Fetch the view (the `v=` id in the database link, as `view://...`). If it isn't sorted by created time ascending, ask the user once whether to add a `Created time ↑` sort with `notion-update-view`. Without that sort, Notion places API-created rows anywhere.
     - Notion can only sort by an existing column. If the database has no created-time column, add one with `notion-update-data-source` → `ADD COLUMN "Created time" CREATED_TIME` (visible, not hidden), then `SORT BY "Created time" ASC`.
     - `SHOW` in `notion-update-view` replaces the whole list of visible columns. List every existing column, plus the new one.
   - Create the pages in the order of the bug list, so they read top to bottom the same way.
2. Create **all** bug pages in ONE `notion-create-pages` call (pages array in bug-list order; properties only).
   - **Staging URL column** (`Page URL`, or `Page` in older databases) = the staging URL, exactly as the user gave it (the same URL for Desktop, Mobile and Both bugs). Don't add the section.
   - **`Figma` column = the exact Figma frame name** (the root node's `name` from `get_metadata`, copied character for character). Use the desktop frame's name for Desktop and Both bugs, and the mobile frame's name for Mobile bugs. If `get_metadata` is too large to read the name, ask the user for the frame name. Skip this if the database has no `Figma` column.
3. Upload the images (a `Both` entry has 4: staging desktop, staging mobile, Figma desktop, Figma mobile). Make all `notion-create-file-upload` calls in parallel in one message, one per image (each upload attaches only once, so reused Figma images need their own upload). Write a manifest with lines `upload_url token file`, then run `bash scripts/notion_upload.sh manifest.txt`. Each upload URL works once; re-running gives 401, so check the first run's output.
4. Set every page body with `notion-update-page` → `replace_content` (all calls in parallel in one message), using **exactly this format**: Actual first, then Expected. No Severity line, no Links section.
   ```
   ### Actual (Staging)
   - <what is wrong, short>
   <image src="file-upload://STAGING_UPLOAD_ID"></image>
   ### Expected (Figma)
   - <how it should look, short>
   <image src="file-upload://FIGMA_UPLOAD_ID"></image>
   ```
   For a **`Both`** entry, show each viewport under a small label, desktop first. Leave an **empty line after the last bullet**, otherwise Notion glues the **Desktop** label onto that bullet:
   ```
   ### Actual (Staging)
   - <what is wrong, short>

   **Desktop**
   <image src="file-upload://STAGING_DESKTOP_ID"></image>
   **Mobile**
   <image src="file-upload://STAGING_MOBILE_ID"></image>
   ### Expected (Figma)
   - <how it should look, short>

   **Desktop**
   <image src="file-upload://FIGMA_DESKTOP_ID"></image>
   **Mobile**
   <image src="file-upload://FIGMA_MOBILE_ID"></image>
   ```
   If the size differs per viewport, put both in the bullets, e.g. "Title 28px desktop, 20px mobile".
   Writing rules for the body:
   - Short bullet points, not sentences. Use 1–3 bullets per section.
   - Plain words first, e.g. "Title too small", "Text not aligned with the image", "Wrong font", "WhatsApp button missing".
   - **Size bugs must give the size.** When the bug is about a size, spacing/gap, padding or font size, put the staging value in Actual and the **Figma value in Expected**, in px, e.g. "Card 320×520px" / "Card 320×580px", "Gap between cards 16px" / "Gap between cards 24px", "Title 28px" / "Title 36px". Use the Figma value from `get_metadata` or `get_variable_defs`, not a guess.
   - **Interaction issues (step 2b) and UX review findings (step 2c):** use the heading `### Expected (UX)` instead of `### Expected (Figma)`, with bullets only and no image. For 2c give the number where there is one, e.g. "Text contrast 2.8:1" / "Text contrast at least 4.5:1", "Tap target 32×32px" / "Tap target at least 44×44px". For 2b name the state, e.g. "Nav links don't change on hover" / "Visible change on hover, like the buttons", "Menu stays open after tapping a link" / "Menu closes after tapping a link".
   - Still no hex codes or token names. For colour bugs, use plain words ("Text too light", "Wrong button colour").
   - Example:
     ```
     ### Actual (Staging)
     - Title too small: 28px
     - Card height 520px
     - Text starts too far left
     ### Expected (Figma)
     - Title 36px
     - Card height 580px
     - Text aligned with the image above
     ```
5. Re-fetch one page to confirm the images rendered (they show as `notion-file-block://...`). If there's a `Both` entry, re-fetch that one and check it has 4 images.

### 6. Report back
If some bugs were skipped as duplicates, say how many and that they're still live in Notion; the rest were newly logged. If bug-history bugs were left out because they're fixed on staging, name them.
Give a short summary: how many entries were created, grouped by Type/Device and by area (Visual / Responsive / UX); anything that couldn't be verified; and the database link.

## Default Notion schema (only when creating a new database and the user has none)
`Name` (title), `Page` (text), `Device` (multi-select: Both / Desktop / Mobile), `Type` (multi-select: Bug / Improvement / Content).
