"""Local test only. Render public FDOT PDFs into a new directory of paired scans."""
from pathlib import Path
import argparse
import math
import subprocess
import io
from PIL import Image

# Index, sheet, horizontal and vertical stretch, horizontal shear, rotation (deg).
PROFILES = [
    ("546-001", 2, 1.009, .993, .004, .46),
    ("455-112", 2, .992, 1.006, -.005, -.51),
    ("415-001", 1, .995, 1.008, .003, .31),
    ("460-475", 1, 1.012, 1.001, -.003, -.27),
    ("521-002", 2, 1.003, .992, .005, .32),
    ("521-610", 1, .989, 1.004, .004, -.54),
    ("455-118", 2, 1.008, .997, -.004, .37),
    ("455-114", 2, .997, 1.009, .003, -.42),
    ("455-124", 2, 1.006, .993, -.005, .61),
    ("455-130", 2, .994, 1.007, .005, -.38),
]


def render(source, sheet):
    data = subprocess.check_output([
        "pdftoppm", "-singlefile", "-f", str(sheet), "-scale-to", "3000",
        "-png", str(source)
    ])
    return Image.open(io.BytesIO(data)).convert("RGB")


def distort(im, sx, sy, shear, angle):
    # Pillow maps destination centers back to the undistorted page.
    co, si = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    a, c = (co + si * shear / sy) / sx, (si - co * shear / sy) / sx
    b, d = -si / sy, co / sy
    x, y = im.width / 2, im.height / 2
    inv = (a, c, x - a * (x+7) - c * (y-5), b, d, y - b * (x+7) - d * (y-5))
    return im.transform(im.size, Image.Transform.AFFINE, inv,
                        Image.Resampling.BICUBIC, fillcolor="white")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("indices", nargs="*")
    args = p.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for index, sheet, *profile in PROFILES:
        if args.indices and index not in args.indices:
            continue
        for suffix, year in [("-25",25), ("-26",25), ("edit-26",26)]:
            img = render(args.source / f"{index}-{year}.pdf", sheet)
            if suffix != "-25":
                img = distort(img, *profile)
            name = f"d{index}-{sheet}{suffix}.pdf"
            with (args.output / name).open("xb") as stream:
                img.save(stream, "PDF", quality=95 if suffix=="-25" else 91, resolution=144)


if __name__ == "__main__":
    main()
