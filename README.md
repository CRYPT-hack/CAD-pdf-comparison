# Redline Review

Build an Excel drawing register from title blocks, or compare two PDF drawing sets and print a change report. This pilot runs locally. No AI account, API key or server is required.

## Desktop project library

The [Linux desktop pilot](desktop/README.md) saves encrypted snapshots of both drawing PDFs, review decisions and estimate references. Each snapshot can be reopened from the local library after unlocking. It is a single-user prototype. Test with sample data first. The browser build remains available.

### Did each confirmed change reach the quote?

Choose **Confirmed**, then **Priced** and write the estimate line, or **No cost impact** and record why. **Next pricing gap** finds confirmed regions missing that decision or reference. **Next unresolved** visits unreviewed regions and those marked **Needs check**. These are separate queues. A reference records what the reviewer entered. The tool cannot verify a spreadsheet or certify the estimate.

**Review counts** previews the exact numeric JSON before export, including skipped rows, open decisions, missing issue IDs and pricing gaps. No text from the project is included. **Review CSV** includes per-region pricing details for confirmed changes and requires confidential handling. **Issue CSV** combines related regions and leaves out pricing fields. [Research and pilot design](RESEARCH.md) explain the choice of workflow.

## Try the offline build

Run `python3 build.py` in this directory with Python 3.10 or newer and an internet connection. The builder downloads jsPDF 4.2.1, PDF.js 6.5.438 and ExcelJS 4.4.0 from npm, verifies the pinned SHA-512 digests and embeds their scripts and license texts. To build offline, supply `--cache DIRECTORY` containing the archives named `jspdf.tgz`, `pdfjs-dist.tgz` and `exceljs.tgz`.

Open **Redline-Review.html** in a current Chromium browser. Choose **Try sample drawings** to compare two synthetic workshop plans. Look for a removed bench, a new circular fixture and a longer office desk. The single file works offline. The development version in `index.html` still loads its libraries from a CDN and needs the adjacent JavaScript files.

## Build a drawing register

Open **Build register → Try six sheets**. Two sheets have the same BR-103 ID with different revisions, and BR-105 has no revision. Turn on **Exceptions only** to inspect those three rows. Download the example with **Sample PDF**. The set is fictional.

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

The tool compares rendered ink, with a three-pixel component grid and two-pixel minimum ink count. At sensitivity 6 the normal matching tolerance is two pixels. Sensitivity 8–10 lowers it to one. Long lines have a separate, larger tolerance. Possible layout drift stays in the review queue. Small movements can disappear and a single edit can create several regions. Detected regions are prompts for human review.

No DWG object matching or OCR is performed. Text tag extraction is approximate, especially on rotated sheets. Complex scans, uncommon fonts or encodings may render incorrectly. Check original PDFs in a separate viewer. Large sets use substantial memory. Work in small batches. Treat exports as confidential when the inputs are confidential. The tool cannot certify completeness, dimensions or engineering safety.

## Verification

Run `node engine.test.js` to exercise the detector and register functions. Tests cover tiny marks, shifts, sensitivity, window bounds, drift flags, invalid row ranges, sheet matching, ambiguous IDs, manual swaps, grouped issues, CSV quoting, field boundaries, coordinate transforms and register exceptions.

For the optional end-to-end check, build the HTML, make `playwright-core@1.66.0` available to Node, then run `BROWSER=/path/to/chromium node browser.test.cjs`. Pass the HTML path as the first argument for a custom output location. The isolated offline test checks navigation, identical, added, reordered and removed sheets, source references, grouped reports, sample reload, note recovery and mismatch rejection.

## Pilot evaluation

Ask a design office for one approved, non-confidential pair with a known revision list. Compare their normal review with an assisted pass on comparable unseen examples. Track time per sheet, missed known edits and false flags. Have a qualified reviewer reconcile both lists before quoting a paid trial. Keep all customer PDFs, exports and comments out of this repository.
