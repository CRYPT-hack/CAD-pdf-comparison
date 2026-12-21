# Structural and scan checks · 0.4.9

## Real revisions

[Florida DOT's revision log](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/fy2025-26revisionlog.pdf) identifies the intended changes. Auto compared the original exported PDFs using their printed sheet IDs, full sheets and sensitivity 6.

- On 455-112 and 455-114 sheet 2, both Standard and High show the revised 0.52 and 0.62 inch strand callouts. The first old fraction extracts as a corrupted character. Verify the old value on the drawing. It is not inferred from a table.
- On 460-475, Standard flags the new anchor option notes in seven locations across sheets 1–4. Two captions span two lines. Other regions remain in the queue.

Download these pairs under the indicated names in a private test directory.

- [455-112-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/455-112.pdf?sfvrsn=1617d46b_1) and [455-112-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/455-112.pdf?sfvrsn=4a3a5519_1)
- [455-114-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/455-114.pdf?sfvrsn=c4b91c95_1) and [455-114-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/455-114.pdf?sfvrsn=d461ba15_1)
- [460-475-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/460-475.pdf?sfvrsn=ac470836_1) and [460-475-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/460-475.pdf?sfvrsn=d9950bd9_1)

## Controlled scan trials

Real source sheets were used to generate matched test PDFs with known differences. The controls introduce only translation, rotation and JPEG resampling. Each corresponding positive adds one black L-shaped mark at the same relative position. These are development tests, not independent proof of field accuracy. The five historical originals are digitized architectural plans. Neither the two residential drawings nor the scans are pairs of real design revisions.

At Standard with Auto and sensitivity 6, count a hit when an Added ink or Mixed ink box overlaps the expected box at intersection over union ≥ 0.30 and the same control has no such hit. A whole-sheet warning cannot count as a hit. A region on a control counts as a false flag, including warnings. Region size and type vary.

| Original | Rotation | 0.4.2 control flags | 0.4.3 control flags | 0.4.4 control flags | 0.4.5 control flags | 0.4.6 control flags |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Notre-Dame du Port · [scan17.jpg](https://upload.wikimedia.org/wikipedia/commons/f/f9/F08.N.-D._du_Port.Grundriss.jpg) | 0.55° | 4 | 0 | 0 | 0 | 0 |
| Saint-Julien, Avallon · [scan5.jpg](https://upload.wikimedia.org/wikipedia/commons/8/8d/Plan_of_former_Church_of_Saint_Julien_in_Avallon%2C_Yonne_%2811058267876%29.jpg) | -0.35° | 8 | 0 | 0 | 0 | 0 |
| Cluny · [scan18.jpg](https://upload.wikimedia.org/wikipedia/commons/9/9a/Cluny_Grundriss.jpg) | 0.7° | 1 | 2 | 1 | 1 | 1 |
| Saint-Martin, Tours · [scan7.jpg](https://upload.wikimedia.org/wikipedia/commons/f/f4/Basilique_de_Saint-Martin_%28de_Tours%29%2C_%C3%A0_la_fin_du_18e_si%C3%A8cle._Plan_d%27ensemble_au_niveau_du_dallage_de_l%27Eglise._Echelle_de_0m.002_pour_m%C3%A8tre_-_btv1b8445454n.jpg) | -0.48° | 7 | 16 | 2 | 1 | 0 |
| Bercy · [scan8.jpg](https://upload.wikimedia.org/wikipedia/commons/0/06/Eglise_ex%C3%A9cut%C3%A9e_%C3%A0_Bercy_%28Seine%29_-_M._Chatillon_archit.e_%3B_Thierry%2C_sc._-_btv1b84448821.jpg) | 0.42° | 1 | 14 | 6 | 1 | 0 |
| Casa Guerrero, paired details · [casa.pdf](https://raw.githubusercontent.com/rbrenes2005/casa-guerrero-residential-construction-drawings/1657e339a7fb2f86b89db14b470cdf2810d580b7/CASA_GUERRERO_RAFAEL_BRENES.pdf) | 0.36° | 20 | 0 | 0 | 0 | 0 |
| AutoCAD residential plan · [house.pdf](https://raw.githubusercontent.com/marelaa/Architectural-plan-of-a-house/f11aa1a5c9e1ae80f510e708ab6ecc1991a3fee7/Design.pdf) | -0.55° | 10 | 5 | 0 | 0 | 0 |

Version 0.4.2 localized 1 of 7 inserted marks and returned 51 false flags. Version 0.4.3 localized 7 of 7 and returned 37 false flags. Version 0.4.4 localized 7 of 7 and returned 9 false flags. Version 0.4.5 localized 7 of 7 and returned 3 false flags. Version 0.4.6 localized 7 of 7 and returned 1 false flag on Cluny. These are development controls with a single type of inserted mark. They do not measure recall for arbitrary drawing changes. Fine lines over shading remain difficult. Always inspect the original sheets. Try sensitivity 8 to check faint detail, or Page alignment for a second pass without automatic correction.

## Reproduce

Use Playwright Core and a Chromium executable as described in README.md. Save the original images and PDFs linked above in a fresh directory outside Git. The Casa Guerrero test renders a region of its large drawing layout. The generator writes new files only and fails on collisions. No PDF or image data is transmitted by the test.

```sh
repo="$PWD"
export PLAN_PDFS=/absolute/path/to/private-fixtures
export BUILD="$repo/Redline-Review.html"
export BROWSER=/absolute/path/to/chromium
(
  cd "$PLAN_PDFS" || exit 1
  pdftoppm -scale-to 2400 -singlefile -png house.pdf house
  pdftoppm -scale-to 28000 -x 7660 -y 8920 -W 3100 -H 1680 -singlefile -png casa.pdf casa
  node "$repo/make-plan-fixtures.cjs"
)
node --test --test-name-pattern="FDOT structural" field.test.cjs
```

Rendering changes across browser and Poppler versions can change counts. Keep all derivatives from the same source in a single split if authorized for training.

## Fine marks and reverse comparisons

To run a second trial, put the same seven original images in a fresh directory. Use the same app and browser settings. The generator reverses the angle and multiplies its magnitude by 1.17. A gray cross with four-pixel strokes is placed off center on the drawing before rotation. Compare each control, then compare the edited version in both directions.

```sh
export FINE_PDFS=/absolute/path/to/fresh-fixtures
(cd "$FINE_PDFS" && FINE_MARKS=1 node "$repo/make-plan-fixtures.cjs")
node --test --test-name-pattern="Fine scan marks" field.test.cjs
```

Count a directional hit only if the mark has the correct ink direction, the region is at most 40 × 40 Standard pixels, its center is within 10 pixels on each axis of the expected center, and there is no nearby control flag. The score measures localization, not how much of the cross was recovered.

| Test on the seven source sheets | 0.4.4 | 0.4.5 | 0.4.6 |
| --- | ---: | ---: | ---: |
| Unchanged regions flagged at the new angles | 12 | 5 | 1 |
| Added and removed crosses localized | 14/14 | 14/14 | 14/14 |

Cluny returned a partial cross. The angles differ from the initial trial, but the source sheets are shared. This is a robustness check on the development set. Validate against independent jobs before estimating customer error rates.

## Combined rotation, scale and translation

Use a third fresh directory with the same seven source images. The generator uses the fine-mark test with uniform resizing about the center. Scale factors are 1.009 for scan17, 0.993 for scan5, 1.012 for scan18, 0.986 for scan7, 1.005 for scan8, 0.990 for casa and 1.016 for house. Reverse comparisons use the reciprocal factor.

```sh
export MIXED_PDFS=/absolute/path/to/fresh-mixed-fixtures
(cd "$MIXED_PDFS" && MIXED_SCANS=1 node "$repo/make-plan-fixtures.cjs")
node --test --test-name-pattern="Mixed rotation" field.test.cjs
```

The test checks the exported scale to within 0.1 percentage points of the known transform in both directions and requires the scale warning. The localization test uses the fine-mark rule with the transformed cross center. See [the method and controlled results](SCAN-MATH.md) for the baseline comparison, remaining false flag on the edited Cluny page and scope limits.

## Distorted professional drawings

Readline Review 0.4.7, Standard, Auto, sensitivity 6, full sheets. The [FDOT revision log](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/fy2025-26revisionlog.pdf) was used to select engineering changes. Four additional published pairs were checked as original PDFs. Index 546-001 sheet 2 now shows three dimension range changes in place of generic added ink at Standard and High. The extracted high limit is unreadable, so check the crop. At Standard the three additional 455 sheets expose the 0.52″ and 0.62″ values. The corrupted old glyph is left for review.

Separately, rasterize the earlier sheet, then create two distorted scans, one from the same original and one from the actual later issue. Apply a known affine mapping, shift by (+7, −5) at 3000 pixels wide, and re-encode with JPEG. No new engineering marks are drawn into these fixtures. Crop loss at the page frame is intentional.

| Index / sheet | Earlier flags on unchanged copy | Current warnings on unchanged copy | Selected real change locations found |
| --- | ---: | ---: | --- |
| 546-001 / 2 | 6 | 0 | 3 of 3 height ranges |
| 415-001 / 1 | 1 | 1 | 2 of 2 radius removals |
| 455-112 / 2 | 11 | 1 | Strand block |
| 455-114 / 2 | 13 | 1 | Strand block |
| 455-118 / 2 | 1 | 0 | Strand block |
| 455-124 / 2 | 1 | 1 | Strand block |
| 455-130 / 2 | 1 | 1 | Strand block |
| 460-475 / 1 | 6 | 0 | Anchor note |
| 521-002 / 2 | 16 | 0 | Minimum qualifier |
| 521-610 / 1 | 1 | 2 | Specification paragraph |
| **Total** | **57** | **7** | **13 of 13** |

All seven current warnings on the controls are at cropped edges. They are counted. A single large warning in the earlier version sometimes covered nearly the entire page. A hit requires a non-drift region covering the target point within three Standard pixels, subject to size limits in field.test.cjs. One strand block counts once. The comparison measures localization rather than reading numbers in scans. It does not measure precision across all changes, and the same publisher and repeated details limit generalization. The 521-610 sheet still generated two boundary warnings.

### Repeat locally

Combine the earlier pairs listed above and in [field checks](FIELD-CHECKS.md) with the following sources in a local folder. Use the index followed by -25.pdf or -26.pdf. Install Pillow, Poppler, Chromium and Playwright Core. The generator uses exclusive file creation and requires a fresh output directory.

- [546-001-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/546-001.pdf?sfvrsn=2c132f6a_1) and [546-001-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/546-001.pdf?sfvrsn=9a6f37a4_1)
- [455-118-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/455-118.pdf?sfvrsn=c406abc7_1) and [455-118-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/455-118.pdf?sfvrsn=5d3f662b_1)
- [455-124-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/455-124.pdf?sfvrsn=3d820708_1) and [455-124-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/455-124.pdf?sfvrsn=90588993_1)
- [455-130-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/455-130.pdf?sfvrsn=86cc5345_1) and [455-130-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/455-130.pdf?sfvrsn=8b9370f5_1)

```sh
export CALLOUT_PDFS=/absolute/path/to/originals
export DISTORTION_PDFS=/absolute/path/to/new-scan-folder
python3 make-distortion-fixtures.py "$CALLOUT_PDFS" "$DISTORTION_PDFS"
node --test --test-name-pattern="Distorted professional|Printed range" field.test.cjs
```

Use the same BUILD and BROWSER environment settings as above. An independent browser test in revision.test.cjs changes PDF size by 1.2% with four cases. Keeping 1200 mm yields no region, 1250 mm changes length, 120 cm changes notation and 1200 mm Min. changes the qualifier. All four trigger a page-size warning.

## Perspective, shallow paper bow and numeric crops · 0.4.8

Nine original drawing sheets were each rendered at 2880 pixels wide and padded to 3000. A second copy of each was transformed at a grid of control points and encoded as JPEG. The generator applies an inverse projective denominator and a parabolic bend with a small fourth-order term. It also shifts the image. The same transformation was applied to the later published issue for each sheet. There are no inserted test symbols.

| Original sheet | Simulated distortion | 0.4.7 flags on unchanged copy | 0.4.8 flags on unchanged copy |
| --- | --- | ---: | ---: |
| FDOT 460-475 sheet 2 | Perspective | 29 | 0 |
| FDOT 460-475 sheet 3 | Bow | 16 | 0 |
| FDOT 460-475 sheet 4 | Both | 28 | 0 |
| FDOT 520-001 sheet 3 | Perspective | 34 | 0 |
| FDOT 521-002 sheet 6 | Bow | 23 | 0 |
| FDOT 521-610 sheet 3 | Both | 1 | 0 |
| ST MB1136 sheet 3 | Perspective | 23 | 0 |
| BeagleBone Black sheet 5 | Bow | 47 | 0 |
| ST MB1136 sheet 4 | Both | 33 | 0 |
| **Total** | | **234** | **0** |

Auto, Standard, full sheets, sensitivity 6, color filter off. The three 460-475 control sheets also produced zero flags on High. On the corresponding three distorted revisions, Standard localized all six revised screw-anchor note locations. A qualifying region must contain the reference point for the changed caption, be under 560 × 75 pixels and have no drift warning. This is a localization check. It does not verify every other edit, measure character recognition, or imply zero customer errors. A single drift flag can cover much of a page. The synthetic bends and perspectives are close to the fitted family. Real camera photographs, folds and severe curvature need independent validation.

### Reading test

A development set of 26 selected callout crops guided the narrow-digit rules. A separate check used 18 JPEG crops from seven other FDOT sheets with printed two-digit inch values. The crop generator uses text positions for test selection and reference labels. Only rendered pixels enter the reader. Fifteen returned the correct numeral and three were declined. One of those fifteen did not include a legible unit and requires unit verification. The small set repeats several numbers and does not measure full-sheet search or precision on arbitrary scans. The browser test also selects a 10-inch callout on the raster-only bridge sheet, and checks that the synthetic fraction 1/4 is declined.

### Reproduce the new checks

Use local originals named 460-475, 520-001, 521-002 and 521-610 with the -25.pdf and -26.pdf suffixes described above and in FIELD-CHECKS.md. Include the existing ST Nucleo MB1136 revisions C-03 and C-04 as st-25.pdf and st-26.pdf and the existing BeagleBone Black pair as bbb-25.pdf and bbb-26.pdf. The suffixes indicate test order for electronics. No drawings are included with the installer.

```sh
export WARP_PDFS=/absolute/path/to/empty-warp-folder
export DIGIT_CROPS=/absolute/path/to/new-crops.json
python3 make-warp-fixtures.py "$ORIGINALS" "$WARP_PDFS"
python3 make-digit-fixtures.py "$ORIGINALS" "$DIGIT_CROPS"
node --test optics.test.cjs digits.test.cjs
node --test --test-name-pattern="Perspective and bowed" field.test.cjs
```

Set ORIGINALS, BUILD, BROWSER and the Playwright module path first. Run on the same machine when comparing exact counts, since font rasterization, Poppler and browser versions can affect small glyphs. Keep the generated crops private.

## Strong paper curvature and fractions · 0.4.9

The nine professional drawings listed in the 0.4.8 table were rendered again. A synthetic circular projection applied relative depth variation of 2–4%, center-to-edge rise of 31–47 pixels at Standard and JPEG compression. Each sheet has one unchanged control and one published revision. Settings were Auto, Standard, full sheet, sensitivity 6, color filter off.

| Check | Result |
| --- | --- |
| Unchanged controls, severe bend | 50 flagged regions in 0.4.8, zero in 0.4.9 on the same nine inputs |
| Published bridge revisions with severe bend | All six reference notes localized on three sheets using the region limits above |
| Earlier perspective and shallow bow suite | All nine controls clear and all six reference notes localized |
| Selectable FDOT 460-475 sheet 2 versus simulated JPEG without extra margin | One cropped-edge warning remained on the unchanged drawing. Both note locations found on the revision |
| Selected fraction crops | 18 correct readings including inch marks across nine sheets from seven FDOT documents |
| Prior numeric crop check | 15 correct, three declined out of 18 |

These are development checks on real drawings with simulated distortion. No real camera photograph was available. The severe bend controls guided parameter selection. A large region can represent many individual differences. Other regions on the revisions have not all been labeled, so these counts cannot establish overall precision or recall.

The mixed PDF/JPEG check initially produced 47 regions on the unchanged sheet. Matching the sampling of fine strokes left the boundary warning at the top where the projection clipped the frame. That warning is intentional. The synthetic image file import check also compares one JPEG and one PNG completely offline.

The fraction examples include three 1/4, eight 1/2 and seven mixed values with half-inch fractions. They are hand-selected tight crops. Wider selections containing adjacent lines or punctuation often failed. The reader also has synthetic checks for 3/8, 5/16, stacked rows, exact equivalence and malformed selections. Results do not measure recognition of arbitrary photographs or automatic discovery of dimensions.

### Reproduce locally

Use the same originals and environment as the preceding section. Set CALLOUT_PDFS to a directory containing 546-001-26.pdf, 521-610-26.pdf and 455-112, 455-114, 455-118, 455-124 and 455-130 with the -25.pdf suffix. Use a fresh output directory and a new JSON path. The generators use Pillow and Poppler tools.

```sh
export BEND_PDFS=/absolute/path/to/empty-bend-folder
export FRACTION_CROPS=/absolute/path/to/new-fractions.json
python3 make-bend-fixtures.py "$ORIGINALS" "$BEND_PDFS"
python3 make-fraction-fixtures.py "$CALLOUT_PDFS" "$FRACTION_CROPS"
node --test optics.test.cjs digits.test.cjs
node --test --test-name-pattern="Strong cylindrical bow|Perspective and bowed|Selectable PDF versus" field.test.cjs
```

### Next camera check

Keep a flat reference and phone captures of the same sheet with the edges visible. Photograph a second issue in the same position with known edits. Record lost details, coverage warnings, extra regions, incorrect reads and declined reads separately. Repeat under side lighting and with a curl across each axis. Keep these originals outside the repository.

## 0.6.0 · Local markup and takeoff checks

The offline browser test used the residential AutoCAD PDF and a raster detail from Casa Guerrero identified above. It used specified screen locations on a 1536 × 960 viewport. No automatic dimension recognition or camera capture was involved.

| Residential plan | Reference | Measured on final run |
| --- | ---: | ---: |
| Calibration | 50 ft horizontal | 50 ft entered |
| Independent vertical dimension | 31 ft printed | 31.032 ft |
| Rectangle from those two spans | 1,550 ft² calculated | 1,551.581 ft² |

The area is a test rectangle, not a certified floor area. The endpoint selection, raster resolution and display size affect the last digits. Use a long reference line, zoom in, and check a second known span. A single uniform scale cannot correct for local stretching or handle several detail scales at once.

On the same inputs the browser test exercised path measurement, zoom, vertex adjustments, deletion, undo and redo, a counted pair, cloud, arrow, highlight, pen and note. It checked that a saved layer reopened on the original image and was rejected on a different sheet. It also restored a workshop comparison checkpoint with two marks and matched them to the revised side in split view. Native checks used an isolated library and synthetic files. A count marker survived save, lock and reopen. The temporary workspace test ran without a library connection.

The separate comparison suite localized 7 of 7 inserted marks on the five historical scans and two residential drawings. The unchanged Cluny scan still raised one flag. The synthetic additions were not client revisions, and this small development set does not provide an overall accuracy estimate.

Run locally with the offline BUILD, PLAN_PDFS, BROWSER and Playwright module path set. MARK_OUTPUT is optional and must be a private directory for screenshots and exports.

```sh
node --test markup.test.cjs desk.test.cjs
node --test --test-name-pattern="FDOT structural sheets and scan controls" field.test.cjs
```

## 0.7.0 · Snap and PDF checks

The same 1536 × 960 pointer sequence calibrated against the 50 ft printed dimension, then measured the independent 31 ft span on the AutoCAD residential sheet. Values below are rounded as shown in the application.

| Check | Snapping off | Snapping on |
|---|---:|---:|
| 31 ft printed span | 31.032 ft | 30.998 ft |
| Absolute error on that span | 0.032 ft | 0.002 ft |

The snapped rectangle measured 1,549.88 ft² against 1,550 ft² computed from those two spans. This single reference check does not establish a general error rate.

A separate offline run exercised 14 additional views. Seven were cropped vector details from Casa Guerrero covering elevations, plans and framing. Seven were local SVG plans rendered as vector PDF using librsvg and Cairo for testing. These included Schloss Kalkum, Sankt Alban Taubenbach, Santa María del Castillo in Buitrago, the Girolamini complex in Naples, Notre-Dame in Chamant, the Evangelical church in Medebach and the former residence of Yu Qiaqin. A pointer probe found at least one snap target on each view. The index ranged from 274 to 5,304 segments. This was a coverage check. Individual target coordinates were not independently surveyed. No clear scale was applied on these sheets. The image-only Cluny sheet offered neither vector snapping nor a scale.

Synthetic PDFs tested 1:100 and quarter-inch architectural notation, Alt bypass, scale undo, conflicting labels and do-not-scale instructions. Real plans with unambiguous selectable scale labels still need independent verification. The structural and scan regression localized all seven inserted changes. One unchanged Cluny control still raised a false region.

The browser exported and reloaded six house marks, four plumbing marks and two comparison marks. A separate pypdf check changed one comment and removed one annotation in each file and verified the saved values after reopening. Poppler rendered the drawing and individual annotations. Hiding annotations restored the unmarked house view. Compatibility with other commercial editors is unverified.

Run the following with local fixtures, Playwright Core, BROWSER and BUILD set. PLAN_PDFS points at the original test folder and PRECISION_PLANS at the local detail PDFs. Both sets stay outside the package.

```sh
node --test precision.test.cjs markup.test.cjs desk.test.cjs
node --test --test-name-pattern="FDOT structural sheets and scan controls" field.test.cjs
xvfb-run -a /usr/bin/python3 desktop/smoke_precision.py "$BUILD"
```
