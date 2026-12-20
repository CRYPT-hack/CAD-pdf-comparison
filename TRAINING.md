# Training Readline Review

0.4.3 uses deterministic image and text comparison. It does not train on uploaded files. These are proposed collection targets for a first experiment.

1. **Get permission.** Start with 50 genuine before/after pairs from at least five projects. Include unchanged pairs, different plotting scales, scanned sheets and difficult revisions. Use only material approved for local model training. Keep PDFs, labels, extracts and client identities out of public Git.
2. **Build the answer key independently.** Ask a drawing reviewer to compare the original issues before seeing the software flags. Record one box per real change, including missed changes. Have a second reviewer check disagreements and critical dimensions. Mark unchanged pairs explicitly.
3. **Scale to 500 pairs across 20+ projects** once labeling is consistent. Reserve entire projects for validation and testing before generating crops or simulated scans. Keep all revisions and augmentations of the same sheet together. Aim for 70% training, 15% validation and 15% test by project.
4. **Train a small local classifier first.** Use aligned previous, revised and difference crops to rank flags by likelihood of a real change. Include reviewed false alarms and hard negatives such as stamps and rescan noise. A classifier cannot find changes the detector missed. Track misses separately and use them to improve candidate detection.
5. **Compare with the frozen baseline.** Match predicted regions to verified changes one to one. Report recall, precision, false flags per unchanged sheet and review time by discipline and scan type. Review critical misses individually. Do not silently dismiss low-ranked flags.

## Private working files

Use anonymous project and pair IDs. Save originals in separate read-only storage. Use reference-sheet pixels after orientation and alignment, with the origin at the upper left. Record page numbers starting at 1. Store the transform or the aligned page images so the coordinates remain reproducible.

```csv
project_id,pair_id,discipline,source_type,previous_pdf,page_a,revised_pdf,page_b,width_px,height_px,split,training_rights,review_status
```

Use `review_status` values pending, verified_changes or verified_unchanged. Only use pairs with documented approval and completed review.

```csv
pair_id,change_id,x_px,y_px,width_px,height_px,category,critical,reviewer_id,verified
```

Categories can include geometry_added, geometry_removed, moved, dimension, note, part, metadata and other. Keep false detections in the exported review CSV, separate from the answer key. No row of changes is needed for a verified unchanged pair. Never interpret an unreviewed sheet with no rows as unchanged.
