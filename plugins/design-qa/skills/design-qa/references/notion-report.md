# Findings, screenshots, and Notion reporting

Detailed instructions for recording findings, capturing evidence, writing Notion entries, and reporting results.

### 3. Bug list
**Name** = one short plain phrase that says what's wrong and where, like a sentence without a full stop, e.g. "Offer card too short", "Title too small in hero", "WhatsApp button missing on mobile". **Never use a colon (:)** or "Section – issue" style in the Name.

Start from the bug-history bugs that still reproduce (same Names), then add the new ones. Save the full list straight away, before Notion: write it to `<scratch>/bugs.json` as a list of `{"name","device","type","section","check","actual","expected"}` (`check` = a JS expression that returns the measured value, so the next run can pass it to `window.__qaChecks`, e.g. `"getComputedStyle(document.querySelector('footer h3')).fontFamily"`; plain words only when no expression fits, e.g. `"footer .widget-title fontFamily = Raleway"`, `"mobile section.pillar-card paddingBottom = 80px"`) and run `python3 "<skill-dir>/scripts/bug_history.py" add "<staging url>" <scratch>/bugs.json`. Only if the user says a bug is wrong, forget it with `bug_history.py drop "<staging url>" "<name>"`.

For each bug, decide: Name, Page/section, Device (Desktop / Mobile / Both), Type (Bug / Improvement), actual on staging, and expected from Figma. Don't show it for approval; go straight on to screenshots and Notion. For size, spacing and font-size bugs, note the staging value and the Figma value; they go in the Notion body (see the writing rules).

### 4. Annotated staging screenshots
**One Bash call for steps 3–4 (no extra rounds):** in the same command, write `bugs.json`, run `bug_history.py add`, crop the Figma evidence images (`png_tools.py crop`), write `spec.json` (staging shots AND `figma` shots), and run `capture.mjs` in the foreground (about 15–30 s). `capture.mjs` grows each shot so every mark and label fits, so there's no fix-and-reshoot round. Don't open `ok` shots and don't "spot-check" images; open a shot only if it prints `CHECK` or `FAIL`.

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

Put the measured numbers in the label, e.g. `'Card height 520px – Figma 580px'`. `capture.mjs` takes the shots in parallel tabs and checks each one: open only the shots it prints as `CHECK` or `FAIL`, fix their script, and re-run just those. Don't open the `ok` shots. Pair each staging shot with the matching Figma section image; crop that with `png_tools.py crop` if the section image covers more than one area.

**Mark the Figma image too, like the staging shot.** Every Figma image that goes into Notion gets a red box around the same element (or area) and a label with the Figma value, e.g. `Card 320×400px`, `Bottom padding 80px`, `Raleway SemiBold 18px`, `WhatsApp button 48×48px`. Add it as a shot in the same spec (it runs in parallel with the staging shots): `{"key":"<bug>_m","figma":{"image":"<abs path to the cropped Figma PNG>","boxes":[{"x":16,"y":216,"w":320,"h":400,"label":"Card 320×400px"}]}}`. x/y/w/h are the element's Figma position **relative to that image** (from `get_metadata`: node x/y minus the crop's top-left); set `"scale"` when the image isn't 1 image px per Figma px. For a spacing bug, box the gap itself. Upload the output `figma_<key>.png`, not the plain crop.

Responsive visual mismatches: mark the affected element with `__mark` and include the measured value in the label. Capture mobile and desktop evidence as needed, pairing each staging shot with the matching Figma frame.

### 5. Notion
1. `notion-fetch` the database. Use its `collection://` id as `data_source_id` and its **exact** property names and options. Don't add columns without asking. If there's no Severity column, leave severity out.
   - **Row order:** new entries must appear at the bottom of the table, not in the middle. Fetch the view (the `v=` id in the database link, as `view://...`). If it isn't sorted by created time ascending, ask the user once whether to add a `Created time ↑` sort with `notion-update-view`. Without that sort, Notion places API-created rows anywhere.
     - Notion can only sort by an existing column. If the database has no created-time column, add one with `notion-update-data-source` → `ADD COLUMN "Created time" CREATED_TIME` (visible, not hidden), then `SORT BY "Created time" ASC`.
     - `SHOW` in `notion-update-view` replaces the whole list of visible columns. List every existing column, plus the new one.
   - Create the pages in the order of the bug list, so they read top to bottom the same way.
**Fast order (3 rounds, the result is the same):** upload the images first, then create every page with its properties AND body in ONE call. Never create the pages and fill the bodies in separate rounds. Run the duplicate check (`notion-query-data-sources` on the staging URL) in round 1 together with the Figma calls.
2. **Round A:** all `notion-create-file-upload` calls in ONE message, one per image (a `Both` entry has 4: staging desktop, staging mobile, Figma desktop, Figma mobile). Each upload attaches only once, so a reused Figma image needs its own upload.
3. **Round B:** write the manifest in the **short form**, one line per image: `<token> <file>`. The token is the authorization value without "Bearer "; the script reads the upload URL from the token. Then run `bash scripts/notion_upload.sh manifest.txt` (uploads run in parallel). Each upload works once, and re-running gives 401, so check the first run's output.
   - **Columns:**
     - **Staging URL column** (`Page URL`, or `Page` in older databases) = the staging URL, exactly as the user gave it (the same URL for Desktop, Mobile and Both bugs). Don't add the section.
     - **`Figma` column = the exact Figma frame name** (the root node's `name` from `get_metadata`, copied character for character). Use the desktop frame's name for Desktop and Both bugs, and the mobile frame's name for Mobile bugs. Skip this if the database has no `Figma` column.
4. **Round C:** create **all** bug pages in ONE `notion-create-pages` call. Put the pages array in bug-list order, and give each page its properties AND its `content` (the body below, with the `file-upload://` ids from round B).
   Page body (the `content`), **exactly this format**: Actual first, then Expected. No Severity line, no Links section.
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
Give a short summary: how many entries were created, grouped by Type/Device and area (Visual / Responsive); anything that couldn't be verified; and the database link.

## Default Notion schema (only when creating a new database and the user has none)
`Name` (title), `Page` (text), `Device` (multi-select: Both / Desktop / Mobile), `Type` (multi-select: Bug / Improvement / Content).
