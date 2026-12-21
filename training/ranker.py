"""Offline experiment for ranking reviewed 128px drawing patches. No app integration."""
import argparse
import csv
import hashlib
import io
import json
import math
from pathlib import Path
from statistics import fmean, pstdev

from PIL import Image, ImageChops, ImageFilter

LICENSES = {"CC BY-SA 4.0", "CC BY-SA 3.0", "CC BY 4.0", "CC BY 3.0", "CC0", "permission"}
SIZE = (128, 128)


def patch(path):
    with Image.open(path) as im:
        if im.size != SIZE or im.mode != "RGB" or im.format != "PNG":
            raise ValueError("Expected opaque RGB 128x128 PNG crops")
        return im.copy()


def features(a, b):
    # Compare each pixel to the local range on the other sheet, in both
    # directions. A one-pixel translation should leave little evidence.
    def outside(x, y):
        lo = y.filter(ImageFilter.MinFilter(3))
        hi = y.filter(ImageFilter.MaxFilter(3))
        return ImageChops.lighter(ImageChops.subtract(lo, x), ImageChops.subtract(x, hi))

    def stats(im):
        r, g, b = im.split()
        h = ImageChops.lighter(r, ImageChops.lighter(g, b)).crop((2, 2, 126, 126)).histogram()
        return [math.log1p(sum(h[t:])) for t in (16, 48, 112)]

    raw = ImageChops.difference(a, b)
    robust = ImageChops.lighter(outside(a, b), outside(b, a))
    return stats(raw) + stats(robust)


def artifact(im):
    buf = io.BytesIO()
    ImageChops.offset(im, 1, -1).save(buf, "JPEG", quality=77, subsampling=0)
    buf.seek(0)
    with Image.open(buf) as dec:
        return dec.convert("RGB")


def dataset(csv_path, augment=False):
    root = csv_path.resolve().parent
    folds = {"train": [], "val": [], "test": []}
    owners, seen = {}, set()
    with csv_path.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            split = row["split"]
            if (split not in folds or row["license"] not in LICENSES
                    or row["review"] not in ("visual", "expert")
                    or row["label"] not in ("0", "1")
                    or any(not row[k].strip() for k in ("pair_id", "group", "source"))):
                raise ValueError("Missing permission, review, group, label or split")
            paths = [(root / row[k]).resolve() for k in ("before", "after")]
            if any(not p.is_relative_to(root) for p in paths):
                raise ValueError("Crops must be inside the dataset")
            a, b = map(patch, paths)
            fingerprints = tuple(hashlib.sha256(im.tobytes()).digest() for im in (a, b))
            keys = [(k, row[k]) for k in ("group", "pair_id", "source")]
            keys.extend(("image", fp) for fp in fingerprints)
            if any(owners.setdefault(k, split) != split for k in keys):
                raise ValueError("Source or crop crosses splits")
            if fingerprints in seen:
                raise ValueError("Duplicate training pair")
            seen.add(fingerprints)
            label = int(row["label"])
            if label and fingerprints[0] == fingerprints[1]:
                raise ValueError("Identical crops labeled changed")
            rows = folds[split]
            rows.append((features(a, b), label, "original"))
            if augment and label:
                # Add noise to both classes, always within this fold.
                rows.append((features(a, artifact(b)), 1, "noisy_edit"))
                rows.append((features(a, artifact(a)), 0, "rescan"))
                rows.append((features(a, ImageChops.offset(a, -1, 1)), 0, "shift"))
    for split, rows in folds.items():
        if {y for _, y, _ in rows} != {0, 1}:
            raise ValueError(f"Both labels required in {split}")
    return folds


def linear(model, x):
    return [1.0] + [(v - m) / s for v, m, s in zip(x, model["mean"], model["scale"])]


def sigmoid(weights, x):
    z = sum(w * v for w, v in zip(weights, x))
    return 1 / (1 + math.exp(-max(-40, min(40, z))))


def score(model, x):
    return sigmoid(model["weights"], linear(model, x))


def fit(folds):
    cols = list(zip(*(x for x, _, _ in folds["train"])))
    model = dict(mean=list(map(fmean, cols)), scale=[max(pstdev(c), 0.01) for c in cols])
    w = model["weights"] = [0.0] * (len(cols) + 1)
    train = [(linear(model, x), y) for x, y, _ in folds["train"]]
    counts = [sum(y == k for _, y in train) for k in (0, 1)]
    for _ in range(400):
        grad = [0.0] * len(w)
        for x, y in train:
            error = (sigmoid(w, x) - y) / (2 * counts[y])
            for i, v in enumerate(x):
                grad[i] += error * v
        for i, g in enumerate(grad):
            w[i] -= 0.15 * (g + (0.01 * w[i] if i else 0))
    # Choose a review threshold on validation only, keeping all known edits there.
    low_positive = min(score(model, x) for x, y, _ in folds["val"] if y)
    high_negative = max(score(model, x) for x, y, _ in folds["val"] if not y)
    model["threshold"] = min(low_positive, (low_positive + high_negative) / 2)
    return model


def evaluate(model, rows):
    counts = dict(tp=0, fp=0, fn=0, tn=0)
    for x, y, _ in rows:
        high = score(model, x) >= model["threshold"]
        counts[("t" if high == bool(y) else "f") + ("p" if high else "n")] += 1
    return counts


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    train = sub.add_parser("fit")
    train.add_argument("csv", type=Path)
    train.add_argument("model", type=Path)
    train.add_argument("--augment", action="store_true")
    predict = sub.add_parser("score")
    for key in ("model", "before", "after"):
        predict.add_argument(key, type=Path)
    args = ap.parse_args()
    if args.cmd == "fit":
        data = dataset(args.csv, args.augment)
        model = fit(data)
        report = {k: evaluate(model, rows) for k, rows in data.items()}
        report["test_by_kind"] = {
            k: evaluate(model, [r for r in data["test"] if r[2] == k])
            for k in sorted({r[2] for r in data["test"]})
        }
        args.model.write_text(json.dumps(model, indent=2) + "\n")
        print(json.dumps(report, indent=2))
    else:
        model = json.loads(args.model.read_text())
        value = score(model, features(patch(args.before), patch(args.after)))
        print(json.dumps(dict(score=value, high_priority=value >= model["threshold"])))
