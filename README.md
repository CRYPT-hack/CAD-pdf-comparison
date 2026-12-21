# Readline Review

Build an Excel drawing register from title blocks, or compare PDF drawings, JPEGs or PNGs and print a change report. This pilot runs locally. No AI account, API key or server is required.

## Markup and takeoff

**Precision tools · 0.7.0**
Open **Markup → Properties**. A square indicates an endpoint, a triangle a midpoint and an X a crossing. Zoom in to separate nearby targets. Hold Alt to bypass, or clear **Snap to drawing**. The search uses straight PDF segments within eight screen pixels, capped at 80 drawing pixels. Curves, clipped geometry, dense hatching and very short lines may be missed. In a paired review, snapping uses visible positions on the previous drawing as a reference. New lines may require manual placement.

**Sheet scale** reads selectable scale text such as 1:100 and 1/4″ = 1′-0″. Check the page size and choose **Use printed** to apply a single suggestion. Check a second dimension before relying on it. No automatic application on load. Image-only scans, conflicting scales, NTS, do-not-scale instructions and aligned pairs require manual checks. Measurements use a single scale throughout the active layer. Use separate layers for different scales.

**Export editable PDF** in Properties writes the current sheet with individual standard PDF annotations. Single-page preview exports preserve the original page content as a PDF form. This can include hidden or cropped content. Existing comments are excluded. Comparison exports use the displayed raster. Review files are unencrypted. Measurements and count labels are static in outside readers. To resume editing in Readline, open the original view and select **Load layer** with the editable PDF. This checks the displayed raster and reads back supported geometry and calibration. External editors can strip the required metadata. Save a JSON layer for backup. Do not use the export for redaction.

### Manual tools

1. Select **Project → Open previous** for a single drawing. Its preview covers page 1. For a comparison, load both drawings, compare, then choose a sheet. Enable **Show sheets without flags** to include unchanged pages. In split view the markup surface is the aligned revised image.
2. Open **Markup → Calibrate**. Drag between two printed dimension ticks as far apart as practical. Hold Shift to constrain a horizontal or vertical drag. Enter a decimal length in mm, cm, m, ft or in. For 17 ft 6 in, enter 17.5 ft. Check a second known dimension across the other axis. The app uses one uniform scale per sheet. Do not use one calibration across details drawn at different scales. Warping, perspective, printer stretch and missing edges can invalidate measurements. Verify the source dimensions before estimating.
3. **Length** uses two endpoints. For **Path** and **Area**, click corners then press Enter. Backspace removes the most recent corner. Escape cancels. Area accepts a single simple boundary without holes. **Count** places a numbered marker for each click. Recalibrating recomputes existing measurements on the sheet.
4. Drag to draw an arrow, box, revision cloud, highlight or pen stroke. **Note** starts at the feature and ends at the text. Type a label and press Enter. Select a mark to move it, adjust a square handle, change color or weight, or delete it. Undo and redo are per sheet, up to 50 edits. The left strip also works with the ribbon collapsed.
5. **Save layer** writes an unencrypted JSON file for the current displayed image. **Load layer** checks that the raster matches exactly. Keep the original, view, resolution and rendering environment. Save a preview layer before replacing files or starting a comparison. Preview annotations do not automatically transfer to a registered review. In a comparison, review checkpoints and encrypted desktop snapshots also retain markups and calibration for the compared sheets.
6. **Markup → Flat PDF** flattens the active raster and annotations onto a copy. **Markup → CSV** lists each mark, label and quantity, including one row per count. **Export → Marked PDF** includes manual marks on all comparison rows. The flat exports do not preserve CAD geometry, original print scale, selectable text or editable PDF annotations. Keep the editable layer for revisions. Ordinary change reports and issue counts remain separate from manual marks.

## Review suggestions · 0.7.0 pilot

**Photo imports.** Crop to the sheet edges and match the orientation and aspect ratio. Drop a JPEG or PNG onto Previous or Revised. The app flattens the visible pixels onto white, caps the longer side at 6000 pixels and the area at 18 megapixels, and encodes a JPEG in a single-page PDF. The saved project keeps this conversion with the original filename plus .pdf. Keep the original for checking small marks. When either side is a photo, the comparison uses pixels on both sides. A photo has no reliable physical scale. The drawing register still requires PDFs.

**Perspective and bow.** Compare full-page image-only PDFs or a photo pair using Auto and Standard detail. Leave the color filter off. The app checks gradual perspective and smooth curvature, including a stronger single-axis bend. Rendered page sizes must match, with up to 2% height mismatch allowed for photo imports. If **Scan rectified** appears, check the overlay at each corner and the center. Page alignment bypasses the fit.

**Read dimension.** On Compare, select Read dimension to open the first paired sheet. Click the number to zoom. Drag around one horizontal unsigned integer, decimal, proper fraction or mixed number with a white margin. Use Whole sheet to reposition. Repeat for B and verify both previews and units. For another paired sheet with changes, select its region and use Read dimension in this detail. Readings disappear when the dialog closes. Include the whole numerator, slash or fraction bar, denominator and any leading whole number. Exclude dimension lines and adjacent punctuation. Verify signs, vertically printed values and tolerances manually.

**Scanned sheets.** Auto checks full sheets without selectable text for small rotations up to 1.5° and can fit unequal horizontal and vertical stretch, rotation and shear together. The new fit limits principal stretches to roughly ±2%. If you see **Scale adjusted**, verify printed dimensions and check the overlay. Page alignment lets you review a possible real change in scale. Similar tinted backgrounds can trigger a lower ink threshold. At Standard quality, small regions on deskewed sheets get a second check at twice the resolution. When both sheets show nearby strokes or closely matching faint texture at every flagged pixel, the region can be excluded from the queue. Check the overlay for faint changes or marks next to existing lines. Repeat at sensitivity 8 or higher to bypass paper, soft-edge and stroke filtering, or choose Page to bypass automatic registration.

**Check dimensions.** The app reports page-size differences and scale adjustments even when no regions are found. For image-only scans, check the marked dimension against the original, since a global design change and a printer setting can produce the same image. Raster readings are manual prompts only and never replace a comparison result.

[Open the interactive scan lab](scan-lab.html) · [How the math works](SCAN-MATH.md) · [Repeat the structural and scan benchmarks](PLAN-CHECKS.md) · [Prepare training data](TRAINING.md)

Use two exported PDF sets. Check the issue dates, sheet numbers and drawing scales before comparing. Use common grid intersections to check alignment, then inspect the split views and overlay. Try [the E-201 exercise](examples/E-201/README.md) for additions, removals, a relocated light and a changed dimension.

1. Read **Suggested** and compare the previous and revised crops. The detector compares aligned ink and embedded text locally. It shows before and after values if the text positions match. An unchanged nearby reference can help locate a tag.
2. Choose **Reviewer classification** after checking the actual scope, then set the decision separately. A tag change might represent a substitution or a drafting edit. Each flag begins unreviewed. Nothing is confirmed, dismissed or priced automatically.
3. Check title blocks, legends and schedule changes independently. Inspect the entire sheet even when a region has no flags. Use the same issue ID for several regions belonging to one change. The number of flags is not an item count.
4. **Review CSV** and **Print review** include the suggested type, evidence and reviewer classification. Saved notes and desktop snapshots store the reviewer classification. Old notes with the same verified region layout load with that field blank. When the new detector finds additional regions, earlier checkpoints can fail the layout check. Retain the original PDFs and previous build for those reviews.

| Suggestion | What triggered it |
| --- | --- |
| Added, removed or mixed ink | The visible marks differ in one or both directions. Inspect nearby geometry and backgrounds. |
| Tag added or removed | A local identifier appears on one side with a dominant ink change. Verify actual quantities. |
| Tag, value, revision or text changed | One overlapping, unambiguous text pair differs. A second pass checks ink inside smaller text where geometric tolerance can hide an edit. |
| Component value changed | A value and package such as `220k/R0603` changed beside the same local component reference. Check both crops. |
| Part number changed | Overlapping package-labelled parts changed. Separated glyph edits can share one review flag. |
| Possible move | A tag shifts in a region with changes in both directions, or a removed and an added shape have identical changed pixels and unique matching dimensions among candidates. Confirm the object identity. |
| Diameter callout changed | The surrounding count and specification match. Check the original crop when a diameter glyph cannot be decoded. |
| Note added | A new parenthesized caption appears over changed ink. Check the rest of the detail for other edits. |
| Specification changed | A changed area overlaps a note with a new or removed standards reference and a shared citation. Read the entire note. |
| Dimension changed | Two aligned, unit-bearing PDF labels give different nominal lengths. Check each crop and drawing units. |
| Dimension notation | Equivalent nominal lengths are written differently. Check precision and tolerances. |
| Dimension range | A stacked fractional inch callout gained or lost an endpoint. Verify any unreadable glyph. |
| Scan coverage | Most affected pixels touch a page boundary after alignment. Inspect uncropped originals. |
| Dimension qualifier | The same measurement has a different Min. or Max. qualifier. |
| Label shifted | A small letter label moved locally. Check adjacent linework separately. |
| Plot date, plot time, footer date or issue year | A margin or footer field changed. Several pieces of the same field can share a flag. |
| Check alignment or uncertain | Widespread sparse differences, tiny marks or several competing text changes need inspection. |
| Sheet added or removed | One side of the sheet pairing is empty. Check the drawing register first. |

When the document number and sheet ordinal resolve to a unique orientation with a clear majority of upright text, comparison turns a sideways schematic to match the printed title block. The sheet card shows each applied turn. Verify the pairing and orientation before adding notes. See the [schematic checks](FIELD-CHECKS.md#schematic-checks--042).

Scanned or outlined text may produce only ink suggestions. Selectable text, masking, raster resolution and offset labels affect results. Test on approved examples from each drawing source before relying on a workflow. The included examples are synthetic and cannot establish field accuracy.

## Desktop workspace

Start with **Compare sample**, or load files with **Open previous** and **Open revised**. The initial thumbnails show each input’s first sheet. They switch to the reviewed sheets after comparison. Check **Show sheets without flags** to include unchanged sheets. Under **?**, the original workshop sample remains available for older review checkpoints.

Drag a side panel divider to resize it. Double-click it to reset. In the drawing, use the mouse wheel to zoom and **H** to pan. **V** returns to selection. **0** fits the sheet, **W** fits its width and **Ctrl + F1** toggles the command ribbon. Zoom percentages are relative to the fitted sheet and do not represent the printed scale.

Use **L** for the change list. Filter by decision and select a row to move to that region. Use Left and Right to move between regions when outside a form or ribbon tab. In the inspector, compare the two crops and record your decision. A suggested classification always needs human verification.

## Estimator ribbon

**Project** opens the drawing sets, sample, register and manual saves. **Compare** checks sheet matches and alignment. **Review** shows each pair, flag and decision. **Estimate** records the pricing state and reference for the selected region. **Export** previews counts and produces plain reports. Use Left and Right on the tab row or Home and End. Collapse the tools for more drawing space. The footer keeps review and pricing queues separate.

Try the [E-204 lighting project](examples/E-204/README.md). Both versions contain 24 light fittings. Compare the plans, inspect the schedule and check each substitution against the sample BOQ. All example rates are fictional.

Readline Review is the display name. File names, the local library folder, package ID and saved data formats retain the earlier spelling for compatibility.

## Look up BOQ lines offline

After confirming a change, choose **Estimate → Check BOQ → Open CSV**. Select the reference and unit rate columns, then search by room, item or line. **Blank rates only** filters the whole CSV independently of the drawing review. Check which line belongs to the selected region. Duplicate or missing references cannot be linked. **Link as pending** keeps the region in the pricing queue. **Link as priced** requires a positive decimal rate and, if a Status or Pricing status column is present, a Priced value. The estimator still checks quantities, totals and scope. Manual decisions remain available outside this lookup.

Use comma-separated UTF-8 with unique headers, up to 2 MiB, 64 columns and 10,000 data rows. Export a single Excel worksheet as CSV first. Use a decimal point. Prices containing currency symbols or formulas need manual review. Source rows stay in memory until removed, replaced, a new comparison begins or the app closes. Linked references and decisions follow the existing review export rules. Reopen the CSV to check a restored review.

Run the E-204 offline check with Playwright Core installed and a Chromium executable in `BROWSER` using `node --test engine.test.js boq.test.cjs`. Set `BUILD` to test a custom offline file.

## Desktop project library

The [Linux desktop pilot](desktop/README.md) saves encrypted snapshots of both drawing PDFs, review decisions and estimate references. Each snapshot can be reopened from the local library after unlocking. It is a single-user prototype. Test with sample data first. The browser build remains available.

### Did each confirmed change reach the quote?

Choose **Confirmed**, then **Priced** and write the estimate line, or **No cost impact** and record why. **Next pricing gap** finds confirmed regions missing that decision or reference. **Next unresolved** visits unreviewed regions and those marked **Needs check**. These are separate queues. A reference records what the reviewer entered. The tool cannot verify a spreadsheet or certify the estimate.

**Review counts** previews the exact numeric JSON before export, including skipped rows, open decisions, missing issue IDs and pricing gaps. No text from the project is included. **Review CSV** includes per-region pricing details for confirmed changes and requires confidential handling. **Issue CSV** combines related regions and leaves out pricing fields. [Research and pilot design](RESEARCH.md) explain the choice of workflow.

## Try the offline build

The editable writer is bundled from pdf-lib 1.17.1 with its transitive license notices in `vendor/`. To regenerate the cached writer only, run `node bundle-pdf.cjs` with locally installed pdf-lib 1.17.1, @pdf-lib/standard-fonts 1.0.0, @pdf-lib/upng 1.0.1, tslib 1.14.1 and pako 1.0.11. The normal build reads the cached writer without npm.

Run `python3 build.py` in this directory with Python 3.10 or newer and an internet connection. The builder downloads jsPDF 4.2.1, PDF.js 6.5.438 and ExcelJS 4.4.0 from npm, verifies the pinned SHA-512 digests and embeds their scripts and license texts. To build offline, supply `--cache DIRECTORY` containing the archives named `jspdf.tgz`, `pdfjs-dist.tgz` and `exceljs.tgz`.

Open **Redline-Review.html** in a current Chromium browser. Choose **Compare sample** to compare two synthetic workshop plans. Look for a removed bench, a new circular fixture and a longer office desk. The single file works offline. The development version in `index.html` still loads its libraries from a CDN and needs the adjacent JavaScript files.

## Build a drawing register

Open **Drawing register → Try six sheets**. Two sheets have the same BR-103 ID with different revisions, and BR-105 has no revision. Turn on **Exceptions only** to inspect those three rows. Download the example with **Sample PDF**. The set is fictional.

1. Use **Open PDFs** to select a consistent batch, or **Use loaded PDFs** for the current comparison files. There is no need to supply two revisions to make a register.
2. Choose a field and drag around the value alone. Repeat for up to four fields. Use the name box to adjust column headings. The first box is the drawing identifier used for duplicate checks. Leave out any fields you do not need.
3. Choose **Read all pages**. The same relative rectangles apply on every page. Click a page or cell to preview the original. Check all rows. Repeated IDs are flagged within each set, including different editions. A repeated ID may be intentional. Keep the original rows.
4. Edit cells directly. Excel and CSV include every page even with the filter on. Both record changed field names and exceptions. Excel preserves codes such as 01 as text. Import CSV code columns as text to preserve leading zeros. Download before reloading the app or replacing a set. Register edits are separate from comparison notes.
5. For the loaded A and B files, **Use IDs to match sheets** applies the first column to the pairing table. It resets pairing choices and clears the previous comparison after confirmation. Check the proposed matches. Blank or repeated IDs within a set block this shortcut.

This reads whole runs of selectable text. Split labels, clipped words, rotations, scans and different title block layouts can give incomplete or incorrect results. Aspect ratio changes and missing fields are flagged. A title block can move without changing the page size. Review the source pages even when no rows are flagged. Process each layout separately. No automatic OCR or revision precedence is assumed.

## Review a drawing set

1. Load A and B. Open **Sheet matching** and verify the proposed drawing numbers. Use the dropdowns to correct pairs. Selecting a page already in use swaps the assignments. A-only rows mean removed sheets and unused B pages appear as additions. Confirm uncertain matches before comparing. The **Rows** box selects table rows, including additions, using All, 1-3 or 1,4.
2. Start with **High** detail, sensitivity 6 and **Auto**. **Page** preserves identical plot positions. Check the **Overlay** for doubled lines. Teal indicates previous-only ink and red indicates revised-only ink.
3. For misalignment, set three well-separated, non-collinear matching anchors on the first paired row. **Manual** applies the same relative transform to every sheet. Use **Select compare window** to limit review to one relative area across the set. Only ignore red and orange markup if those colors cannot carry design information.
4. Use **Next** and **Previous** to inspect the same location in each PDF. Confirm the source drawings, choose a decision and add a short note. Check possible alignment drift against the full sheet.
5. Give related regions the same issue ID on a sheet. **Print issues** creates a register with paired detail views, source pages, region references, decisions and notes. Choose Save as PDF in the print dialog. **Issue CSV** provides the same groups in a spreadsheet. Both omit flags marked Noise or lacking an ID. An ID alone will include an unreviewed flag. Read the decisions and check the excluded count before handoff.
6. Keep **Review CSV** as the full record of regions, including notes, decisions, coordinates in rendered pixels, settings and candidate text tags. **Print review** provides paired crops per region. Print limits are 100 issues or 100 regions per report. **Marked PDF** exports the drawing visuals or overlay with a source reference strip, without the decisions.

## Resume a review

In the browser, **Save notes** downloads a local JSON file with notes, estimate details, references, decisions, settings and page pairs. The desktop labels the same export **Export notes · plain JSON**. Save it before changing PDFs or closing the tab. Nothing is autosaved. Keep it private along with the original PDFs. The JSON contains no PDF bytes.

Reopen the offline HTML or an HTTPS deployment, load both identical files in the same order, recreate the pairings and settings, then compare. Choose **Restore notes** and select the JSON file. A SHA-256 check covers both originals, comparison settings, pairings, alignment and region geometry. A changed file or different rendering can prevent a match. A mismatch leaves the current notes intact. Keep the CSV as a readable backup. The check verifies compatibility, not the author of the notes.

## What sheet matching can infer

Each page is checked for an explicit PDF label resembling a drawing number, then for a single unambiguous number in its selectable text. Examples include E-201, A101 and M-102.1. An ID must occur on exactly one page in each set to pair automatically. Duplicate IDs and ambiguous references are left unresolved. A lone cross-reference can be mistaken for a drawing number. Check all pairs. If neither set supplies IDs the initial proposal uses page order. Single-page inputs default to comparing the one pair. Manual assignments override the suggestions.

For a reviewed handoff, record related flags under IDs such as R01 and R02, add a note to explain each finding, and retain the unfiltered CSV. The issue reference is case-insensitive. Grouped rows preserve the underlying region numbers and all distinct review decisions. Reviewers decide whether findings belong together. Save both exports before closing the file.

## Limits

The tool compares rendered ink, with a three-pixel component grid and two-pixel minimum ink count. At sensitivity 6–7 the matching tolerance is one pixel at Standard and two pixels at High or Ultra. At sensitivity 8–10 it is one pixel throughout. Full sheets at Standard and sensitivity 6 or above receive a second check at twice the resolution if there are 1–12 tiny uncertain regions. Long lines have a separate, larger tolerance. Possible layout drift stays in the review queue. Small movements can disappear and a single edit can create several regions. Detected regions are prompts for human review.

No DWG object matching or OCR is performed. Text tag extraction is approximate, especially on rotated sheets. Complex scans, uncommon fonts or encodings may render incorrectly. Check original PDFs in a separate viewer. Large sets use substantial memory. Work in small batches. Treat exports as confidential when the inputs are confidential. The tool cannot certify completeness, dimensions or engineering safety.

## Verification

See the [public drawing checks](FIELD-CHECKS.md) for measured changes and limitations.

Run `node --test engine.test.js classify.test.cjs` to exercise the detector and register functions. Tests cover tiny marks, shifts, sensitivity, window bounds, drift flags, invalid row ranges, sheet matching, ambiguous IDs, manual swaps, grouped issues, CSV quoting, field boundaries, coordinate transforms and register exceptions.

For the optional end-to-end check, build the HTML, make `playwright-core@1.66.0` available to Node, then run `BROWSER=/path/to/chromium node browser.test.cjs`. Pass the HTML path as the first argument for a custom output location. The isolated offline test checks navigation, identical, added, reordered and removed sheets, source references, grouped reports, sample reload, note recovery and mismatch rejection.

Run `BROWSER=/path/to/chromium node --test --test-concurrency=1 boq.test.cjs revision.test.cjs` for the offline pricing and classification exercises. Set `BUILD` to the path of a custom offline build. The tests compare E-204 in both directions and against itself, check the E-201 label changes and generate a PDF pair with a small numeric edit.

## Pilot evaluation

Ask a design office for one approved, non-confidential pair with a known revision list. Compare their normal review with an assisted pass on comparable unseen examples. Track time per sheet, missed known edits and false flags. Have a qualified reviewer reconcile both lists before quoting a paid trial. Keep all customer PDFs, exports and comments out of this repository.
