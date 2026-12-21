"""Build reviewed inch crops from local drawings, without embedding PDF text."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess


def crops(folder):
    # The published font maps the half-inch glyph incorrectly. Use it only
    # as a position marker. Labels were checked against each printed crop.
    sheets = ["546-001-26", "455-118-25", "455-112-25", "455-114-25",
              "455-124-25", "455-130-25"]
    for name in sheets:
        path = folder / (name + ".pdf")
        text = subprocess.check_output([
            "pdftotext", "-bbox", "-f", "2", "-l", "2", path, "-"
        ]).decode()
        hits = re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" [^>]+>ƀ&quot;', text)
        offsets = [(-2, "1/2")]
        if name.startswith("546"):
            offsets.insert(0, (-23, "1/4"))
        if len(hits) != (3 if name.startswith("546") else 1):
            raise ValueError(f"Unexpected text anchors in {name}. Check the original sheet.")
        for x, y in hits:
            for offset, label in offsets:
                rect = [str(round(v * (6000 / 1224)))
                        for v in (float(x) + offset, float(y) - 4, 15, 14)]
                data = subprocess.check_output([
                    "pdftoppm", "-f", "2", "-singlefile", "-scale-to", "6000",
                    "-x", rect[0], "-y", rect[1], "-W", rect[2], "-H", rect[3],
                    "-png", path
                ])
                yield [name, label, rect, base64.b64encode(data).decode()]


    # Tight manual rectangles at the same 6000 px render width. Exclude
    # nearby dimension rules and the comma after the fourth callout.
    for page, whole, x, y, width in [
        (1, 1, 816, 268, 99),
        (2, 2, 4069, 2204, 84),
        (2, 1, 2628, 200, 99),
        (2, 2, 5048, 3286, 84),
        (2, 2, 4744, 3334, 87),
        (3, 9, 1951, 60, 99),
        (3, 2, 4027, 2784, 87),
    ]:
        rect = [str(x), str(y), str(width), "51"]
        data = subprocess.check_output([
            "pdftoppm", "-f", str(page), "-singlefile", "-scale-to", "6000",
            "-x", rect[0], "-y", rect[1], "-W", rect[2], "-H", rect[3],
            "-png", folder / "521-610-26.pdf"
        ])
        yield [f"521-610-26-{page}", f"{whole} 1/2", rect,
               base64.b64encode(data).decode()]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    samples = list(crops(args.folder))
    with args.out.open("x") as out:
        json.dump(samples, out)
