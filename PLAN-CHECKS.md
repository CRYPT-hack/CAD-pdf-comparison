# Structural and scan checks · 0.4.5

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

| Original | Rotation | 0.4.2 control flags | 0.4.3 control flags | 0.4.4 control flags | 0.4.5 control flags |
| --- | ---: | ---: | ---: | ---: | ---: |
| Notre-Dame du Port · [scan17.jpg](https://upload.wikimedia.org/wikipedia/commons/f/f9/F08.N.-D._du_Port.Grundriss.jpg) | 0.55° | 4 | 0 | 0 | 0 |
| Saint-Julien, Avallon · [scan5.jpg](https://upload.wikimedia.org/wikipedia/commons/8/8d/Plan_of_former_Church_of_Saint_Julien_in_Avallon%2C_Yonne_%2811058267876%29.jpg) | -0.35° | 8 | 0 | 0 | 0 |
| Cluny · [scan18.jpg](https://upload.wikimedia.org/wikipedia/commons/9/9a/Cluny_Grundriss.jpg) | 0.7° | 1 | 2 | 1 | 1 |
| Saint-Martin, Tours · [scan7.jpg](https://upload.wikimedia.org/wikipedia/commons/f/f4/Basilique_de_Saint-Martin_%28de_Tours%29%2C_%C3%A0_la_fin_du_18e_si%C3%A8cle._Plan_d%27ensemble_au_niveau_du_dallage_de_l%27Eglise._Echelle_de_0m.002_pour_m%C3%A8tre_-_btv1b8445454n.jpg) | -0.48° | 7 | 16 | 2 | 1 |
| Bercy · [scan8.jpg](https://upload.wikimedia.org/wikipedia/commons/0/06/Eglise_ex%C3%A9cut%C3%A9e_%C3%A0_Bercy_%28Seine%29_-_M._Chatillon_archit.e_%3B_Thierry%2C_sc._-_btv1b84448821.jpg) | 0.42° | 1 | 14 | 6 | 1 |
| Casa Guerrero, paired details · [casa.pdf](https://raw.githubusercontent.com/rbrenes2005/casa-guerrero-residential-construction-drawings/1657e339a7fb2f86b89db14b470cdf2810d580b7/CASA_GUERRERO_RAFAEL_BRENES.pdf) | 0.36° | 20 | 0 | 0 | 0 |
| AutoCAD residential plan · [house.pdf](https://raw.githubusercontent.com/marelaa/Architectural-plan-of-a-house/f11aa1a5c9e1ae80f510e708ab6ecc1991a3fee7/Design.pdf) | -0.55° | 10 | 5 | 0 | 0 |

Version 0.4.2 localized 1 of 7 inserted marks and returned 51 false flags. Version 0.4.3 localized 7 of 7 and returned 37 false flags. Version 0.4.4 localized 7 of 7 and returned 9 false flags. Version 0.4.5 localized 7 of 7 and returned 3 false flags. These are development controls with a single type of inserted mark. They do not measure recall for arbitrary drawing changes. The two aged-paper plans still generate noise, especially where fine lines cross shading. Always inspect the original sheets. Try sensitivity 8 to check faint detail, or Page alignment for a second pass without automatic correction.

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

| Test on the seven source sheets | 0.4.4 | 0.4.5 |
| --- | ---: | ---: |
| Unchanged regions flagged at the new angles | 12 | 5 |
| Added and removed crosses localized | 14/14 | 14/14 |

Cluny returned a partial cross. The angles differ from the initial trial, but the source sheets are shared. This is a robustness check on the development set. Validate against independent jobs before estimating customer error rates.
