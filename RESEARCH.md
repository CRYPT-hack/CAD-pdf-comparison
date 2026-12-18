# After the overlay

Product research · 18 December 2026

**Test this question with a small electrical estimating team.** A fitting changes type. The total count stays the same. Where can the estimator see whether the new type made it into the quote?

One discussion among [estimators about addenda](https://www.reddit.com/r/estimators/comments/1uphbdo/how_do_you_all_track_addenda_and_bid_doc_changes/) describes the value of a change log linked to where the change was priced. It is an anecdote. Demand, savings and willingness to pay are still unknown.

## What existing products cover

| Existing capability | Implication for Redline |
| --- | --- |
| Revu already offers [document comparison and overlays](https://support.bluebeam.com/revu/features/compare-documents-vs-overlay-pages.html). [Batch Slip Sheet](https://support.bluebeam.com/revu/how-to/transfer-markups-with-batch-slip-sheet.html) carries markups across revisions. | A marked PDF alone is a weak reason to change a working process. |
| [Revu Offline](https://support.bluebeam.com/revu/resources/offline-introduction.html) supports isolated machines under its own licensing arrangement. [Smart Overlay](https://support.bluebeam.com/revu/resources/smart-overlay-review-faq.html) separately processes uploads for review in Bluebeam on web. | Ask which workflow the team actually uses. Some teams can already stay offline. |
| Revu supports [custom columns, status and filters](https://support.bluebeam.com/revu/how-to/track-and-manage-markups-using-markups-list.html) and [Quantity Link](https://support.bluebeam.com/revu/how-to/tips-and-tricks/improve-takeoffs-with-quantity-link.html) sends measured totals to Excel. | Test against a configured Revu workflow and the team's spreadsheet. A new status field is easy to reproduce. |
| [PolyPDF](https://www.polypdf.com/compare-pdf-drawings/) demonstrates revision overlays and callouts. [Revision Lens](https://github.com/akapoor308/revision-lens) offers offline set matching and overlays. | Local comparison is already available from multiple sources. |
| [Pelles](https://www.pelles.ai/drawing-compare) describes set pairing and trade-specific differences. [Mirage](https://miragemetrics.com/construction/plan-revision-comparison) describes quantity differences for measured elements. | Do not promise automatic scope detection or takeoff from image differences. |

Vendor pages document advertised capabilities. This was a documentation review. There is no independent side-by-side accuracy or speed result yet.

## The narrower opportunity

Try a self-contained review that an estimator can operate without sending drawings to another person. On each confirmed region Redline asks for an estimate line or a reason the price stays unchanged. **Next pricing gap** finds incomplete answers. **Review counts** shows how many mapped rows were skipped and how much follow-up remains without including the drawings or free text. The estimator can save a private snapshot and return to it.

This is a workflow hypothesis. Existing tools may already cover it through configuration. The test is whether a small team can finish a reliable check faster with less setup. A firm that prohibits third-party software still needs its own approval process.

## A fair pilot

1. Ask five estimators how they handled the last late revision and what could still slip through. Ask about approved software and operating systems. Do not collect customer files.
2. Use two equivalent fictional sets. Include a quantity-neutral substitution, a relocation, a deletion, a skipped sheet and one deliberate omission from a mock estimate. Keep the answer key separate.
3. Have each participant use their usual setup on one set and Redline on the other. Alternate the order. Record minutes, overlooked changes, false alarms, missing estimate references found and whether they can resume unaided the next day.
4. Continue if two teams report the specific problem and one requests a pilot. Require no increase in misses before treating faster review as an improvement. Small samples guide design. They cannot establish accuracy.
5. If the bottleneck is moving work out of Revu, test a local importer for an approved synthetic Markups List CSV first. If customers require Windows, verify deployment requirements before expanding this Linux prototype.

## Current limits

A reviewer supplies the estimate reference. The software cannot read the estimator's spreadsheet, validate the line or check that the price changed. Counts are per flagged region. One physical edit can generate multiple flags, and an important edit can be missed. A zero count cannot certify a bid. See the [desktop privacy notes](desktop/README.md) before testing.
