"""Create image-only PDF controls from local drawing sets. No downloads."""
import argparse
from pathlib import Path
from PIL import Image
import subprocess
import io

# Perspective offsets in thousandths, vertical bow in pixels at 3000 width.
CASES = [
    ("bridge2", "460-475", 2, 7, -4, 0),
    ("bridge3", "460-475", 3, 0, 0, 14),
    ("bridge4", "460-475", 4, -6, 5, -11),
    ("curb", "520-001", 3, -7, -3, 0),
    ("barrier", "521-002", 6, 0, 0, -13),
    ("wall", "521-610", 3, 5, -5, 10),
    ("board", "st", 3, 6, 3, 0),
    ("logic", "bbb", 5, 0, 0, 12),
    ("cpu", "st", 4, -6, 4, 12),
]

def page(path, n):
    raw = subprocess.check_output(["pdftoppm", "-singlefile", "-f", str(n),
                                   "-scale-to", "2880", "-png", str(path)])
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    if im.height > im.width:
        im = im.transpose(Image.Transpose.ROTATE_90)
    if im.width != 2880:
        im = im.resize((2880,round(im.height*2880/im.width)))
    padded = Image.new("RGB", (3000, 2 * round(im.height / .96 / 2)), "white")
    padded.paste(im, (60, (padded.height - im.height) // 2))
    return padded

def distort(im, px, py, bow):
    w, h = im.size
    def sample(x, y):
        u, v = x-w/2, y-h/2
        f = 1 + (px*u + py*v) / (500*w)
        # Reverse mapping. Include a quartic departure from a parabolic arc.
        t = 2*u/w
        return (w/2 + u/f - 4, h/2 + v/f + 3 - bow*(t*t + .065*t**4))
    tiles = []
    for y in range(0, h, 90):
        for x in range(0, w, 90):
            r, b = min(w, x+90), min(h, y+90)
            tiles.append(((x,y,r,b),sample(x,y)+sample(x,b)+sample(r,b)+sample(r,y)))
    return im.transform(im.size, Image.Transform.MESH, tiles, Image.Resampling.BICUBIC, fillcolor="white")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    parser.add_argument("out",type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    for name, index, n, *profile in CASES:
        a = page(args.folder / f"{index}-25.pdf", n)
        b = page(args.folder / f"{index}-26.pdf", n)
        for label, im in [("-25",a),("-26",distort(a,*profile)),("edit-26",distort(b,*profile))]:
            with (args.out / f"{name}{label}.pdf").open("xb") as f:
                im.save(f, "PDF", quality=95 if label=="-25" else 92, resolution=144)
        print(name, a.size,flush=True)
