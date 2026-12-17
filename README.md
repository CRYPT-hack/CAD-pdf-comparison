# Redline Review

Compare two PDF drawing sets, inspect matching close-ups and hand off a review register. This pilot uses local image processing. No AI account, API key or server is required.

## Try the offline build

Run `python3 build.py` in this directory with Python 3.10 or newer and an internet connection. The builder downloads jsPDF 4.2.1 and PDF.js 6.5.438 from npm, verifies the pinned SHA-512 digests and embeds their scripts and license texts. To build without networking, supply `--cache DIRECTORY` containing those archives named `jspdf.tgz` and `pdfjs-dist.tgz`.

Open **Redline-Review.html** in a current Chromium browser. Choose **Try sample drawings** to compare two synthetic workshop plans. Look for a removed bench, a new circular fixture and a longer office desk. The single file works offline. The development version in `index.html` still loads its libraries from a CDN and needs the adjacent JavaScript files.

## Review a drawing set

1. Check page order. Sheet 1 is compared with sheet 1, even if pages were inserted or reordered. Load A and B. Choose All, a range such as 1-3 or a list such as 1,4.
2. Start with **High** detail, sensitivity 6 and **Auto**. **Page** preserves identical plot positions. Check the **Overlay** for doubled lines. Teal indicates previous-only ink and red indicates revised-only ink.
3. For misalignment, set three well-separated, non-collinear matching anchors on page one. **Manual** applies the same relative transform to every sheet. Use **Select compare window** to limit review to one relative area across the set. Only ignore red and orange markup if those colors cannot carry design information.
4. Use **Next** and **Previous** to inspect the same location in each PDF. Confirm the source drawings, choose a decision and add a short note. Check possible alignment drift against the full sheet.
5. Export before leaving. **Print review** includes decisions, notes and paired crops for up to 100 regions. Choose Save as PDF in the print dialog. **Review CSV** includes region coordinates in rendered pixels, settings and candidate text tags. **Marked PDF** exports the drawing visuals or the overlay. It omits decisions. Edits live in memory only.

## Limits

The tool compares rendered ink, with a three-pixel component grid and two-pixel minimum ink count. At sensitivity 6 the normal matching tolerance is two pixels. Sensitivity 8–10 lowers it to one. Long lines have a separate, larger tolerance. Possible layout drift stays in the review queue. Small movements can disappear and a single edit can create several regions. Detected regions are prompts for human review.

No DWG object matching or OCR is performed. Text tag extraction is approximate, especially on rotated sheets. Complex scans, uncommon fonts or encodings may render incorrectly. Check original PDFs in a separate viewer. Large sets use substantial memory. Work in small batches. Treat exports as confidential when the inputs are confidential. The tool cannot certify completeness, dimensions or engineering safety.

## Verification

Run `node engine.test.js` to exercise the same detector loaded by the browser. Tests cover tiny marks, shifts, sensitivity, window bounds, drift flags, invalid page ranges and CSV quoting.

For the optional end-to-end check, build the HTML, make `playwright-core@1.66.0` available to Node, then run `BROWSER=/path/to/chromium node browser.test.cjs`. Pass the HTML path as the first argument for a custom output location. The test uses an isolated offline context, opens the sample, navigates, checks exports, replaces the PDFs and verifies identical, added and removed sheets.

## Pilot evaluation

Ask a design office for one approved, non-confidential pair with a known revision list. Compare their normal review with an assisted pass on comparable unseen examples. Track time per sheet, missed known edits and false flags. Have a qualified reviewer reconcile both lists before quoting a paid trial. Keep all customer PDFs, exports and comments out of this repository.
