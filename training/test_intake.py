import csv
import hashlib
from pathlib import Path
import tempfile
import unittest

from intake import verify


class IntakeTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "inventory.csv"
        for name in "abc":
            (self.path.parent / name).write_bytes(name.encode())

    def row(self, uid, a, b):
        ref = "https://example.org/source/"
        return dict(pair_id=uid, group="project", split="pending", discipline="plans",
                    review="pending", license="CC BY-SA 4.0", creator="Example",
                    license_url="https://creativecommons.org/licenses/by-sa/4.0/",
                    rights_source=ref, source_a=ref+a, source_b=ref+b,
                    file_a=a, file_b=b, sha256_a=hashlib.sha256(a.encode()).hexdigest(),
                    sha256_b=hashlib.sha256(b.encode()).hexdigest())

    def run_check(self, *rows):
        with self.path.open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=rows[0])
            writer.writeheader()
            writer.writerows(rows)
        return verify(self.path)

    def test_shared_intermediate(self):
        result = self.run_check(self.row("1", "a", "b"), self.row("2", "b", "c"))
        self.assertEqual((result["pairs"], result["unique_files"]), (2, 3))

    def test_reject(self):
        first = self.row("1", "a", "b")
        for patch in [dict(split="train"), dict(creator=""), dict(sha256_b="0"),
                      dict(license="CC BY 4.0"), dict(license_a="CC0"), dict(source_a=""), dict(file_a="../x")]:
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                self.run_check(first | patch)
        with self.assertRaisesRegex(ValueError, "repeated"):
            self.run_check(first, self.row("2", "b", "a"))
        with self.assertRaisesRegex(ValueError, "crosses"):
            self.run_check(first | dict(review="expert", split="train"),
                           self.row("2", "b", "c") | dict(review="expert", split="val", group="B"))
