"""Rasterize true dimension crops from local published sheets for reader tests."""
from pathlib import Path
import argparse
import base64
import io
import json
import re
import subprocess
from PIL import Image


def crops(folder):
    # Select up to five distinct multi-digit inch values per sheet in PDF order.
    # Text provides the reference and rectangle only. Test inference gets pixels.
    sheets = [("521-002", n) for n in (1, 3, 4, 5, 7, 8)]
    sheets += [("460-475", 1), ("520-001", 1), ("520-001", 2),
               ("521-610", 1), ("521-610", 2)]
    pattern = (r'<word xMin="([\d.]+)" yMin="([\d.]+)" '
               r'xMax="([\d.]+)" yMax="([\d.]+)">(\d+(?:\.\d+)?)&quot;')
    for index, page in sheets:
        src, n = str(folder / (index + "-26.pdf")), str(page)
        txt = subprocess.check_output([
            "pdftotext", "-bbox", "-f", n, "-l", n, src, "-"
        ]).decode()
        picks = {}
        for x, y, r, b, value in re.findall(pattern, txt):
            x, y, r, b = map(float, (x, y, r, b))
            if r-x < 1.55*(b-y) or y > 740 or len(value) < 2:
                continue
            picks.setdefault(value, [int(x*3)-4, int(y*3)-9, int(r*3)+4, int(b*3)+5])
            if len(picks) >= 5:
                break
        if not picks:
            continue
        image = Image.open(io.BytesIO(subprocess.check_output([
            "pdftoppm", "-png", "-f", n, "-scale-to", "3672", "-singlefile", src
        ])))
        for value, box in picks.items():
            buf = io.BytesIO()
            image.crop(box).save(buf, format="JPEG", quality=89)
            yield [index+"/"+n, value, box, base64.b64encode(buf.getvalue()).decode()]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    samples = list(crops(args.folder))
    with args.output.open("x") as out:
        json.dump(samples, out)
