# Why an unchanged wall can move

Open [Scan Lab](scan-lab.html) locally. With zero rotation, set the print scale to 101%. A point 600 pixels from the center shifts by 6 pixels. Now add a wall in room D. Correcting the scale should remove the double edges while leaving the new wall visible.

## 1. What a scanner measures

A printed line spreads slightly through the optics and sensor. Each pixel integrates light over a small area. Sampling, brightness changes and JPEG encoding can move a faint edge across the cutoff for ink. A second interpolation can further soften thin lines on just one side of a comparison. A simple model is

    pixel = quantize(gain × sampled_blurred_page + offset + noise)

Real scanners have additional nonlinear effects. A PDF rasterizer has its own sampling and antialiasing. No correction can reliably recover a stroke the scanner never resolved. See the [FADGI digitization guidelines](https://www.digitizationguidelines.gov/guidelines/digitize-technical.html), [Dori and colleagues on engineering drawing interpretation](https://dovdori.technion.ac.il/wp-content/uploads/2022/05/InterpretationOfEngineeringDrawings.pdf) and [Pluim et al. on interpolation artifacts](https://doi.org/10.1006/cviu.1999.0816).

## 2. Fit the sheet before comparing it

The new fit estimates two shifts, a rotation and one uniform scale. For a reference point p, sheet center c, translation t, rotation R and scale s, its predicted position in the revised scan is

    q = c + t + s R(θ) (p − c)

With translation removed, a point at radius r moves by

    d = r √((s cos θ − 1)² + (s sin θ)²)

This is a [2D similarity transform](https://itk.org/ITKSoftwareGuide/html/Book2/ITKSoftwareGuide-Book2ch3.html). Its single scale preserves angles and aspect ratio. The app reports the estimated scale from A to B. It renders B using the inverse mapping back to A.

**How the fit is chosen.** On full-page Auto comparisons with no selectable text, the existing edge search first tries translation and rotation. With substantial residual error, the engine searches rotation, horizontal shift, vertical shift and log scale jointly, from coarse steps to fine ones. Using log scale gives equal bounds for a size change and its reciprocal. The fit uses a capped mean of nearest-edge distances in both directions, following the principle of [Borgefors' chamfer matching](https://people.eecs.berkeley.edu/~malik/cs294/borgefors88.pdf). Distances use an eight-neighbor grid. The implementation searches parameter steps on one image grid.

**When it can change scale.** The extra fit searches within ±1.5° and ±0.02 in log scale, roughly 98.02% to 102.02%. It must improve held-out edge error by at least 35% over the best prior alternative, reach at most 0.65 pixels of capped mean error, and improve at least three of four page quadrants. A corner detail alone should not move the page. The earlier bounding-box alignment remains a separate fallback. These thresholds are engineering choices.

**Why the warning matters.** A global design resize can look exactly like printer scaling. If the app reports a scale adjustment, verify two widely separated grid intersections, the scale bar and a printed dimension. Repeat with Page alignment when scale itself matters. The correction does not determine a real-world measurement. Camera perspective, page curl and unequal horizontal and vertical stretch remain difficult.

## 3. Preserve overlap edits

For an accepted skew or scale fit, the app requests a fresh render of B in A's coordinates. This removes a separate bitmap warp when the direct render succeeds. Rendering at twice the display resolution checks suspicious small differences. It cannot add information missing from a source scan.

A cross over an existing wall can thicken it without moving the nearest ink far enough to trigger a binary difference. For a 5 × 5 window, define Δ as old grayscale minus new grayscale. Darker new pixels contribute positively.

    net change = ΣΔ / 255
    directional agreement = |ΣΔ| / Σ|Δ|

A line shifted inside the window tends to have gains and losses that cancel. Thickening tends to produce gains on one side of zero. For example, ten pixels going from 245 to 95 add 1500 / 255 ≈ 5.88 black-pixel equivalents. This is an image intensity proxy, not a calibrated physical area.

On Standard scans with an accepted scale fit, sensitivity 6 or 7 and the markup filter off, previously unflagged pixels can be recovered when the center differs by at least 60 gray levels, one side is 155 or darker, the net magnitude reaches four black-pixel equivalents and agreement reaches 0.85. The center and neighborhood must agree on direction. A recovered pixel protects its region from the second-pass stroke filter. This rule is an experiment. Local contrast shifts can still trigger it.

## 4. What changed in testing

Same seven underlying sheets, controlled rescans with translation, rotation, JPEG changes and a 0.5–1.6% size difference. Each edited sheet contains one inserted gray cross tested in both directions.

| Implementation | False regions on 7 unchanged sheets | Localized edits in 14 directions |
| --- | ---: | ---: |
| 0.4.5 | 90 | 2 |
| Joint alignment | 4 | 13 |
| Plus direct PDF rendering | 0 | 13 |
| Plus local coverage check, 0.4.6 | 0 | 14 |

The last step recovered a partially obscured cross in the reverse Cluny comparison. That edited comparison also had one unrelated flag on a faint top line. The separate unchanged-sheet count excludes this extra flag. A qualifying detection can cover only part of the cross.

Seven additional architectural illustrations from the local Commons inventory yielded 130 → 0 false regions on unchanged controls and 2 → 14 localized edits out of 14 directions. The seven originals were distinct from the first set. The simulated changes used the same recipe. This tests robustness across drawings, not accuracy on independently issued revisions.

[Reproduce the main checks](PLAN-CHECKS.md). The next useful evidence is blind labeling of genuine size changes, dimension edits and unchanged rescans from independent jobs. Keep the model offline until those results are available.

## 5. Unequal stretch and shear in 0.4.7

A roller feeding paper slightly too fast can stretch one axis relative to the other. A skewed feed can change the angle between the axes. These are possible explanations for a measured transformation. The transformation alone cannot identify the cause.

The new stage fits one [affine transformation](https://docs.itk.org/projects/doxygen/en/v4.2.0/classitk_1_1AffineTransform.html) across the sheet. It starts from the similarity solution when that solution still has substantial error. It alternates the horizontal and vertical equations at five resolutions, scoring both directions. It never bends individual walls or moves isolated annotations.

    u = a(x − cx) + c(y − cy) + cx + tx
    v = b(x − cx) + d(y − cy) + cy + ty

The displayed X and Y factors are the lengths of the two transformed unit vectors. Shear is the signed deviation of the angle between them from 90°. A single average can hide a 1% horizontal expansion and a 1% vertical contraction. To bound the stretch along *every* direction, use the two singular values of the orientation-preserving linear part.

    mean = hypot(a + d, b − c) / 2
    gap  = hypot(a − d, b + c) / 2
    principal stretches = mean ± gap
    rotation = atan2(b − c, a + d)

Accept the new fit only if both stretches fall between exp(−0.02) and exp(0.02), gap ≥ 0.001, absolute rotation ≤ 1.5°, and absolute shear ≤ 0.65°. Mean held-out edge error must be ≤ 0.60 pixels and improve by at least 35% over the strongest simpler fit. At least three quadrants must improve. These are conservative test settings, not instrument specifications. The legacy bounding-box fit is separate. A change over 0.2% in an axis on that path now displays an extent warning.

At Standard quality with enough pixel budget the revised scan is rendered at twice the resolution before area reduction. This limits spurious losses on thin lines. With a fitted scan transform, if at least 80% of a region's difference pixels are within 1.5 pixels of either page boundary or beyond it, the app retains the region as **Scan coverage**. White padding is insufficient evidence of removal.

## 6. Which dimensions actually changed?

For selectable text, match unique overlapping PDF runs and require visible ink evidence. Convert supported metric and imperial lengths to millimetres, allowing only floating-point roundoff. Equal length with altered notation differs from a changed minimum or maximum. The original strings remain visible. Unitless values stay generic. A stacked fraction can establish a range change without decoding a corrupt endpoint.

The renderer fits both PDFs to a common pixel width. A PDF page size change can therefore disappear visually. A difference exceeding 0.002 in absolute log width or height now produces a warning in the summary, sheet card and CSV, including a comparison with no regions. Check the page size and printed scale before using the overlay for measurements.

With only images, a true global resize and an identical printer resize are mathematically indistinguishable. Use a known unchanged datum or a printed scale reference and check changed callouts independently. Perspective, curl and local stretch remain outside this fit. See [the new trial](PLAN-CHECKS.md#distorted-professional-drawings).

## 7. Perspective and curled sheets in 0.4.8

A tilted camera makes parallel edges converge. A straight line stays straight in a projective image of a flat sheet. Bending the paper can curve a line. A single affine fit cannot account for either effect across an entire page.

Readline estimates a mapping from the previous scan to the revised scan. It combines a planar perspective model with two smooth terms for shallow bow. For pixel coordinates relative to the page center, let r be half the longer side. Set u = x/r and v = y/r. Each parameter p has units of comparison pixels.

    z  = 1 + (p6 u + p7 v)/r
    x' = (x + p0 + p1 u + p2 v)/z + p8 v²
    y' = (y + p3 + p4 u + p5 v)/z + p9 u²

The curvature terms approximate the leading departure of a shallow arc from a tangent. They give an image displacement, not a physical curvature or camera calibration. The fit cannot reconstruct a crease, an obscured note or detail outside the page.

**Estimation.** Start with coarse half-resolution images and work toward full resolution. Use grayscale gradients of the reference scan to approximate how the residual will change after a small update. At each iteration solve damped normal equations for ten parameters. A pixel with intensity error e gets weight 1 / (1 + (e / 55)²). This reduces the influence of genuine insertions and removals. There is one shared transform for the sheet. There are no free control points over individual dimensions.

**Acceptance.** Only full-sheet, equally sized raster comparisons in Auto with the color filter off qualify. Reserve roughly a fifth of spatial tiles for evaluation. Require at least 45 reference probes per participating quadrant. Compare against identity and the existing alignment. At least three quadrants must improve by more than 24% and have capped mean absolute intensity error no greater than 40. No participating quadrant may worsen by more than four levels. A 5 × 5 grid checks that the mapping preserves orientation and local principal stretches stay between 0.94 and 1.06. At 1500 pixels on the longer side, displacement may not exceed 32 pixels at those grid points and modeled bow may not exceed 15 pixels. These are empirical limits. Adjacent sample neighborhoods are correlated.

**Sampling.** For each output pixel, look up the matching point in the original revised raster and interpolate its four neighbors. The Standard path can use a 2× intermediate when the pixel budget permits. Coverage warnings and the independent 2× stroke check use the same coordinates. The summary and CSV signal accepted corrections. Compare again with Page alignment if a real design resize, bend or perspective change is plausible. The reference scan can itself be distorted.

## 8. Reading numbers locally

The reader re-renders a selected section of each original PDF. It does not pass the overlay, PDF text or file to a service. At three grayscale thresholds it separates connected components, checks spacing and baseline, and normalizes the shapes to a 12 × 18 grid. It compares each against digit templates generated from installed fonts and drafting strokes. Straight diagonal strokes are screened before matching so a slash is less likely to become a 1. It requires two acceptable readings and agreement among all parsed results. A number alone does not establish the unit.

These readings are prompts for visual review. They cannot automatically dismiss an edit, update a price or confirm a decision. Local fonts, resolution, faded decimal points and adjacent ink affect results. Avoid signs, rotated text, qualifiers and dimensions with mixed units. Use the original PDF to verify the complete annotation.

## 9. Stronger cylindrical bends in 0.4.9

A cylinder seen across its bend compresses apparent distance with the sine of its arc angle. Its depth varies with one minus the cosine. Expanding these terms around the page center motivates an odd cubic term for compression, an even fourth-order refinement for bow, and a cross term for the depth-dependent apparent scale. For a bend across the sheet width, extend the mapping in section 7 by

    x' += p10 u³
    y' += p11 v u² + p12 u⁴

For the other orientation, exchange u with v and x with y. The model matches relative positions in two images. It cannot recover the paper's radius, camera pose or metric scale uniquely.

The lower-order fit gets the first attempt. If it fails, search coarse starting poses for each axis and refine the 13 coefficients across resolutions. Require at least three qualifying quadrants with held-out mean capped intensity error at most 40 and more than 36% improvement over the better of the original and prior alignment. No tested quadrant may worsen by more than four levels. The absolute error allowance accommodates real added notes in the evaluation tiles.

For the stronger fit, sample the Jacobian over an 11 × 11 grid. Reject orientation reversal, principal stretches outside 0.74 to 1.32, or displacement over 95 pixels. Modeled edge bow must be 14 to 60 pixels and the fourth-order contribution at the edge at most 16 pixels. Limits scale with the longer side relative to 1500 pixels. These are empirical checks at sampled locations. Sharp folds, multiple waves, glare and missing paper can invalidate the result. Review warnings and inspect the Page alignment too.

### Image imports and fractional callouts

On Standard detail, when the pixel budget allows, compare both photo and PDF inputs using a double-resolution render followed by area reduction. This reduces disagreements from snapping thin vector lines to the pixel grid. For a photo comparison there is no paired text layer, so text-based change suggestions are disabled. Keep any scan coverage warnings even when the rest of the image matches.

For a single forward slash, check stroke direction and distinguish inline digits from offset numerator and denominator groups. For a horizontal rule, require centered rows above and below it. Reject incomplete parts, extra separators and fractions outside the proper range. Compare a mixed number by forming its integer numerator and denominator and cross-multiplying with the other reading. A decimal uses a power of ten as its denominator. This preserves exact equality between 1 1/2 and 1.50 without rounding 1/3 to 0.3333. The reader cannot decide whether the units agree.
