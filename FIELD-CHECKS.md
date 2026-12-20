# Public plan checks · 0.4.1

These checks compare PDF exports from Florida DOT’s [FY 2024–25](https://www.fdot.gov/design/standardplans/2025/standard-plans---fy-2024-25) and [FY 2025–26](https://www.fdot.gov/design/standardplans/2026/standard-plans-fy-2025-26) standard plans. The [revision log](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/fy2025-26revisionlog.pdf) identifies the intended engineering edits. Coordinates and text were checked in the drawings.

## What changed since 0.4.0

| Index and sheet | Earlier review | New review |
| --- | --- | --- |
| 415-001 sheet 1 | Standard missed the two radius removals on Types 14 and 15. High detected both. | Both modes flag both locations as removed ink. Standard checks each again at 2× detail. High distinguishes the shifted B label. |
| 520-001 sheet 1 | High split three metadata fields into seven regions. | Three distinct fields remain. Standard also shows only these three fields on each of sheets 1–3. |
| 521-002 sheet 2 | High found the text change and listed the revised measurement as an added tag. | The change from `10'-9"` to `10'-9" Min.` is a dimension qualifier. |
| 521-610 sheet 1 | High flagged a large block of mixed ink. The prior matcher could read D8444 as a sheet code. | The printed index and sheet identify the pair. The note calls out added ASTM D8444. Review the whole block for other changes. |

The earlier runs used verified page order. The new runs use printed sheet IDs. Both use Auto alignment, full sheets, sensitivity 6 and no colour filter. Each result begins unreviewed.

These six sheet pairs were used during development. They cover one publisher and a specific title-block layout. They cannot establish an overall accuracy rate or performance on scanned sheets, other CAD exporters or native DWG files. A tighter tolerance can surface extra noise. Check alignment and compare the source sheets before signing off.

## Repeat locally

Save the eight PDFs in a separate directory under the filenames below. No publisher PDFs are bundled.

| Index | Earlier PDF | Revised PDF |
| --- | --- | --- |
| 415-001 | [415-001-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/415-001.pdf?sfvrsn=de9876b7_1) | [415-001-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/415-001.pdf?sfvrsn=cb1c3c88_1) |
| 520-001 | [520-001-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/520-001.pdf?sfvrsn=d9639d08_1) | [520-001-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/520-001.pdf?sfvrsn=4fb7cf7e_1) |
| 521-002 | [521-002-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/521-002.pdf?sfvrsn=f26aa02f_1) | [521-002-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/521-002.pdf?sfvrsn=c4aa0d1d_1) |
| 521-610 | [521-610-25.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2025/idx/521-610.pdf?sfvrsn=55cf9714_1) | [521-610-26.pdf](https://fdotwww.blob.core.windows.net/sitefinity/docs/default-source/design/standardplans/2026/idx/521-610.pdf?sfvrsn=fecd8620_1) |

Build the offline HTML as described in [README](README.md). With Playwright Core and Chromium available, run

```sh
FDOT_PDFS=/path/to/pdfs BROWSER=/path/to/chromium BUILD=Redline-Review.html node --test field.test.cjs
```

The browser runs offline and checks exported review rows. Without `FDOT_PDFS` the optional test skips. A publisher update, PDF renderer change or different font environment may require verifying the source material again.
