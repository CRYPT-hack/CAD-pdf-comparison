"""Verify an offline pair inventory. Never render, train on, or upload the originals."""
import argparse
from collections import Counter, defaultdict
import csv
import hashlib
from pathlib import Path
from urllib.parse import urlsplit

LICENSES = {
    "CC BY 4.0": "licenses/by/4.0",
    "CC BY 3.0": "licenses/by/3.0",
    "CC BY-SA 4.0": "licenses/by-sa/4.0",
    "CC BY-SA 3.0": "licenses/by-sa/3.0",
    "CC BY-SA 3.0 US": "licenses/by-sa/3.0/us",
    "CC0": "publicdomain/zero/1.0",
}


def check_license(row):
    # License and attribution must be documented for both versions.
    # The file owner still needs to confirm the source actually grants these rights.
    # An individual drawing may have a more specific notice than its repository.
    for suffix in ("", "_a", "_b"):
        if suffix and not any(k + suffix in row for k in ("license", "license_url")):
            continue
        deed = urlsplit(row["license_url" + suffix])
        if (deed.scheme != "https" or deed.netloc != "creativecommons.org"
                or deed.path.strip("/") != LICENSES.get(row["license" + suffix])):
            raise ValueError("unknown or mismatched license")
    if not row["creator"].strip():
        raise ValueError("missing creator")
    for field in ("rights_source", "source_a", "source_b"):
        ref = urlsplit(row[field])
        if ref.scheme != "https" or not ref.hostname:
            raise ValueError("missing source evidence")


def verify(path):
    root = path.resolve().parent
    seen, identifiers, hashes = set(), set(), {}
    splits = {}
    counts = defaultdict(Counter)
    with path.open(encoding="utf-8-sig", newline="") as handle:
        for line, row in enumerate(csv.DictReader(handle), 2):
            try:
                check_license(row)
                uid, group, split = row["pair_id"], row["group"], row["split"]
                if not uid.strip() or uid in identifiers or not group.strip():
                    raise ValueError("duplicate ID or missing group/ID")
                identifiers.add(uid)
                if split not in {"train", "val", "test", "pending"}:
                    raise ValueError("invalid split")
                if row["review"] not in {"pending", "visual", "expert"}:
                    raise ValueError("invalid review status")
                if row["review"] == "pending" and split != "pending":
                    raise ValueError("unreviewed pair assigned to a split")
                parts = []
                for side in ("a", "b"):
                    file = (root / row["file_" + side]).resolve()
                    if not file.is_relative_to(root) or not file.is_file():
                        raise ValueError("missing or external file")
                    if file not in hashes:
                        with file.open("rb") as src:
                            digest = hashlib.sha256()
                            for chunk in iter(lambda: src.read(1024 * 1024), b""):
                                digest.update(chunk)
                        hashes[file] = digest.hexdigest()
                    if hashes[file] != row["sha256_" + side]:
                        raise ValueError("file changed")
                    parts.append(hashes[file])
                key = tuple(sorted(parts))
                if parts[0] == parts[1] or key in seen:
                    raise ValueError("identical versions or repeated pair")
                seen.add(key)
                if split != "pending":
                    for tag in [("group", group)] + [("file", h) for h in parts]:
                        if splits.setdefault(tag, split) != split:
                            raise ValueError("group or original crosses splits")
                counts[row["discipline"]][row["review"]] += 1
            except (KeyError, ValueError, AttributeError) as exc:
                raise ValueError(f"Row {line}: {exc}") from exc
    if not seen:
        raise ValueError("empty inventory")
    return {"pairs": len(seen), "unique_files": len(set(hashes.values())),
            "review_by_discipline": dict(counts)}


if __name__ == "__main__":
    import json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inventory", type=Path)
    print(json.dumps(verify(parser.parse_args().inventory), indent=2))
