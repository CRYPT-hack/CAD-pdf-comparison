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

## Schematic checks · 0.4.2

The offline browser compared PDF exports from two additional publishers. The tests exercise full sheets at sensitivity 6 with automatic alignment. All suggested changes remain unreviewed.

| Check | What the reviewer should see |
| --- | --- |
| BeagleBone Black, Rev C and its [rotation-only update](https://github.com/beagleboard/beaglebone-black/commit/722ecd616cdbb10d13e3bcee641135b194571b5f) | Version 0.4.1 paired only one of 11 by ID. Comparing sheet 2 in verified page order reported 139 added and 139 removed tags. Version 0.4.2 pairs all 11 by printed document number and ordinal. Standard reports zero differences on all 11. |
| BeagleBone Black, [Rev B to C](https://github.com/beagleboard/beaglebone-black/commit/8028596b687f3932ec5b182ad4b284d64d717cad) | Standard finds `MEM_MNAND_2GB` changing to `MEM_MNAND_4GB` on sheet 8. Sheet 2 has only revision and date flags. |
| Olimex ESP32-EVB, Rev K to K1 | High identifies R52 changing from `220k/R0603` to `100k/R0603`. A different `220k/R0603` label stays unchanged. Two fragments for the VDA2710NTA to HX7027 substitution become one part-number flag. The revision suffix is identified as a revision. |
| Olimex ESP32-EVB, Rev K to K2 | High still identifies both changes. The sheet contains 108 regions, including tiny marks and changes to drawing notes. The individual regions have not all been adjudicated. |

The schematic check uses 11 B/C pairs, 11 rotations of the same C sheets and two single-sheet comparisons. These are targeted regression checks, not 24 independent projects. They measure selected behaviors, not overall precision or recall. The printed-title-block check depends on selectable text, a distinct document number and a sheet count. Scans and other templates can require manual verification. A changed region layout or sheet mapping can invalidate earlier checkpoints.

### Repeat the schematic checks

Save the files below in one directory. The numeric filename suffixes are fixture identifiers, not release years. The repository contains no copies of the publisher PDFs.

| Source | Earlier file | Later file |
| --- | --- | --- |
| BeagleBoard | [bbb-25.pdf](https://raw.githubusercontent.com/beagleboard/beaglebone-black/b477ac74a82ee3a1ed4bb30c0b4315b17c676c13/BBB_SCH.pdf) | [bbb-26.pdf](https://raw.githubusercontent.com/beagleboard/beaglebone-black/8028596b687f3932ec5b182ad4b284d64d717cad/BBB_SCH.pdf) |
| BeagleBoard rotation | Reuse bbb-26.pdf | [rotate-26.pdf](https://raw.githubusercontent.com/beagleboard/beaglebone-black/722ecd616cdbb10d13e3bcee641135b194571b5f/BBB_SCH.pdf) |
| Olimex | [ev-25.pdf](https://raw.githubusercontent.com/OLIMEX/ESP32-EVB/a3ec2f448109cb8f35ce7cb21a027bb7c837ab61/HARDWARE/REV-K/ESP32-EVB_Rev_K.pdf) | [ev-26.pdf](https://raw.githubusercontent.com/OLIMEX/ESP32-EVB/a3ec2f448109cb8f35ce7cb21a027bb7c837ab61/HARDWARE/REV-K1/ESP32-EVB_Rev_K1.pdf) |
| Olimex | Reuse ev-25.pdf | [ev2-26.pdf](https://raw.githubusercontent.com/OLIMEX/ESP32-EVB/a3ec2f448109cb8f35ce7cb21a027bb7c837ab61/HARDWARE/REV-K2/ESP32-EVB_Rev_K2.pdf) |

```sh
SCHEMATIC_PDFS=/path/to/schematics BROWSER=/path/to/chromium BUILD=Redline-Review.html node --test field.test.cjs
```

Set `FDOT_PDFS` as well to run both collections.
