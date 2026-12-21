# Training Readline Review

The 0.4.9 app runs deterministic comparisons locally. Its double-resolution scan check is independent of the experimental Python ranker. The app never learns from uploaded files.

## Verify original files before labeling

Keep an inventory under the private data directory with one row per pair. Run `python3 training/intake.py /private/inventory.csv`. This check uses only the Python standard library and reads originals without rendering them.

```csv
pair_id,discipline,group,review,split,title,creator,license,license_url,rights_source,file_a,sha256_a,source_a,version_a,file_b,sha256_b,source_b,version_b
```

Use relative file paths, full SHA-256 digests, original URLs, release IDs or upload times, and the source of each license. Record the collection license and, when present, include file-specific license and license_url columns with _a and _b suffixes. Respect each original notice. The verifier checks for supported Creative Commons deed links, file integrity, duplicate and reversed pairs, and exact originals or groups leaking between active splits. It cannot establish ownership, assess visible differences, or detect every near duplicate. Inspect the source and terms first. Retain all credits and any file-specific notices.

New pairs start with both review and split set to pending. A valid inventory row is not an answer key. Keep published plan illustrations, electrical schematics and other disciplines separate in reports. Group related revisions by author and project before accepting any split. Keep simulated noise out of the real-pair count.

## Run the offline experiment

Use Python 3.10+ and Pillow. Keep data and weights outside the repository.

```sh
python3 -m unittest discover -s training
python3 training/ranker.py fit /private/samples.csv /private/model.json --augment
python3 training/ranker.py score /private/model.json /private/P001/A.png /private/P001/B.png
```

Use this CSV header. Paths are relative to the CSV directory. Each input is an opaque 128 × 128 RGB PNG in the same coordinate frame.

```csv
pair_id,group,split,before,after,label,review,license,source
```

- Assign related projects, authors, revisions and crops to the same group and split (train, val or test). The loader rejects group, pair ID, source and identical crop leakage across splits. Check near duplicates yourself.
- Use label 1 for a visible drawing change and 0 for a confirmed nuisance flag. Use visual for a visual screen or expert for professional review. Keep unreviewed examples out.
- Record a stable source identifier and keep the evidence of rights alongside the dataset. Supported license entries are CC BY or CC BY-SA 3.0 or 4.0, CC0 and permission. Use permission only for documented authorization covering training. The script checks fields and cannot verify rights.
- With --augment, each positive gets a second copy with a one-pixel shift and JPEG compression. Two negative controls use only the previous crop with a shift or shift plus JPEG. Omit this flag for a fully labeled dataset with both classes in every split.

The logistic model compares raw differences with differences outside a 3 × 3 neighborhood. Training alone supplies normalization and class weights. The validation threshold sits between the hardest positive and negative when separable, otherwise it keeps every validation positive. A score sets review priority only. TP and FP count high-priority edits and nuisances. FN and TN count low-priority edits and nuisances.

## First local experiment

50 distinct Wikimedia Commons architectural plan histories provided one visually screened difference each. 34 pairs were used for fitting, 9 for validation and 7 for testing, grouped by uploader. This collection includes changes to labels, framing, line weights and colors. Two uploaders account for half the pairs. These are illustrations with no expert change inventory or assurance of construction significance.

The ranker prioritized 6/7 original test edits and 6/7 corresponding noisy edits. It prioritized 0/14 synthetic negatives. The threshold method was refined during development, so treat this set as a pilot. Obtain separate untouched projects and real false alarms before any deployment. Keep attribution and modification records under the applicable [reuse terms](https://creativecommons.org/faq/#what-are-the-limits-on-how-cc-licensed-works-can-be-used-in-the-development-of-new-technologies-such-as-training-of-artificial-intelligence-software).

## Construction validation plan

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
