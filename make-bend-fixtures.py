"""Controlled cylindrical projections from the same local sheets as make-warp-fixtures.py."""
from pathlib import Path
import argparse
import io
import math
import subprocess
import runpy
from PIL import Image

base = runpy.run_path(str(Path(__file__).with_name("make-warp-fixtures.py")))
# Half-arc angles in radians, relative edge depth, vertical center-to-edge
# displacement (px at 3000 wide). A camera viewing an extruded bent page.
CASES = [
    ("bridge2", .31, .020, 62),
    ("bridge3", .38, .033, -76),
    ("bridge4", .41, .038, 90),
    ("curb", .30, .026, -64),
    ("barrier", .36, .030, 82),
    ("wall", .35, .035, -72),
    ("board", .38, .035, 76),
    ("logic", .33, .023, -80),
    ("cpu", .42, .040, 94),
]


def bent(im, angle, depth, rise):
    w, h = im.size
    r = w/2

    def sample(x, y):
        target = (x-r-3)/r
        u = target
        for _ in range(8):
            arc = (1-math.cos(angle*u))/(1-math.cos(angle))
            u += target - math.sin(angle*u)/angle/(1+depth*arc)
        arc = (1-math.cos(angle*u))/(1-math.cos(angle))
        # Translate the projection to keep the curved frame on the sheet.
        return (r+r*u, h/2+(y-h/2+rise*.46)*(1+depth*arc)-rise*arc)

    tiles = []
    for y in range(0, h, 40):
        for x in range(0, w, 40):
            right, bottom = min(w, x+40), min(h, y+40)
            tiles.append(((x,y,right,bottom), sample(x,y)+sample(x,bottom)
                          +sample(right,bottom)+sample(right,y)))
    return im.transform(im.size, Image.Transform.MESH, tiles,
                        Image.Resampling.BICUBIC, fillcolor="white")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    parser.add_argument("out",type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    for name, *profile in CASES:
        index, n = next(t[1:3] for t in base["CASES"] if t[0] == name)
        for year in [25,26]:
            im = base["page"](args.folder / f"{index}-{year}.pdf", n)
            if year == 25:
                with (args.out / f"{name}-25.pdf").open("xb") as stream:
                    im.save(stream, "PDF", quality=95, resolution=144)
            suffix = "-26" if year == 25 else "edit-26"
            with (args.out / f"{name}{suffix}.pdf").open("xb") as stream:
                bent(im,*profile).save(stream, "PDF", quality=92, resolution=144)
        print(name, flush=True)

    # Keep the original PDF text layer and simulate an unpadded photo.
    # A narrow strip at the top falls outside the projected image.
    for year in [25, 26]:
        src = args.folder / f"460-475-{year}.pdf"
        if year == 25:
            if (args.out / "original-2.pdf").exists():
                raise FileExistsError("original-2.pdf")
            subprocess.run(["pdfseparate", "-f", "2", "-l", "2", src,
                            args.out / "original-%d.pdf"], check=True)
        data = subprocess.check_output(["pdftoppm", "-singlefile", "-f", "2",
                                        "-scale-to", "3000", "-png", src])
        with (args.out / f"mixed-{year}.jpg").open("xb") as stream:
            bent(Image.open(io.BytesIO(data)), .31, .020, 62).save(
                stream, "JPEG", quality=95)
