import csv
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw
import ranker


class TrainingTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.csv = Path(directory.name) / "labels.csv"
        self.rows = []
        for i, split in enumerate(("train", "val", "test")):
            a = Image.new("RGB", ranker.SIZE, "white")
            ImageDraw.Draw(a).line((5, 10+i, 100, 10+i), fill="black", width=3)
            b = a.copy()
            ImageDraw.Draw(b).rectangle((25+i, 30, 80, 70), fill="black")
            a.save(self.csv.parent / f"{i}a.png")
            b.save(self.csv.parent / f"{i}b.png")
            self.rows.append(dict(pair_id=str(i), group=str(i), source=f"source{i}",
                                  split=split, label=1, review="visual", license="permission",
                                  before=f"{i}a.png", after=f"{i}b.png"))

    def load(self):
        with self.csv.open("w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=self.rows[0].keys())
            w.writeheader()
            w.writerows(self.rows)
        return ranker.dataset(self.csv, augment=True)

    def test_fit(self):
        data = self.load()
        model = ranker.fit(data)
        metrics = ranker.evaluate(model, data["test"])
        self.assertEqual((metrics["tp"], metrics["tn"]), (2, 2))
        data["test"] = []
        self.assertEqual(model, ranker.fit(data))

    def test_guardrails(self):
        for key, value in (("group", "0"), ("source", "source0"), ("before", "0a.png"),
                           ("after", "1a.png"), ("license", "unknown"), ("review", "pending"),
                           ("before", "../a.png"), ("label", "maybe")):
            with self.subTest(key=key), self.assertRaises(ValueError):
                old = self.rows[1][key]
                self.rows[1][key] = value
                try:
                    self.load()
                finally:
                    self.rows[1][key] = old


if __name__ == "__main__":
    unittest.main()
