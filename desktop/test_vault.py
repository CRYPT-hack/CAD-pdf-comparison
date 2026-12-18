import os
from pathlib import Path
import sqlite3
import tempfile
import unittest

from vault import Vault, VaultError


class TestVault(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "private"
        self.vault = Vault(self.folder)
        self.password = "test-only " + os.urandom(16).hex()
        self.vault.create(self.password)
        self.data = dict(version=1, name="sensitive-drawing.pdf", note="private note 537")
        self.key = self.vault.save("restricted site 437", self.data)

    def test_permissions_and_content(self):
        self.assertEqual(self.folder.stat().st_mode & 0o777, 0o700)
        self.assertEqual(self.vault.path.stat().st_mode & 0o777, 0o600)
        for value in [self.password, "restricted site 437", self.data["name"], self.data["note"]]:
            self.assertNotIn(value.encode(), self.vault.path.read_bytes())
        with self.assertRaises(VaultError):
            self.vault.create("new test password")
        self.assertEqual(self.vault.load(self.key), self.data)

    def test_reopen_and_lock(self):
        self.vault.lock()
        for func in [self.vault.entries, lambda: self.vault.save("another",self.data),
                     lambda: self.vault.delete(self.key), lambda: self.vault.load(self.key)]:
            with self.assertRaises(VaultError):
                func()
        other = Vault(self.folder)
        with self.assertRaises(VaultError):
            other.unlock("wrong passphrase")
        with self.assertRaises(VaultError):
            other.entries()
        other.unlock(self.password)
        self.assertEqual(other.load(self.key), self.data)
        self.assertEqual(other.entries()[0]["title"], "restricted site 437")

    def test_body_swap_and_title_corruption(self):
        other = self.vault.save("second project", self.data)
        con = sqlite3.connect(self.vault.path)
        self.addCleanup(con.close)
        with con:
            con.execute("UPDATE snapshots SET body=(SELECT body FROM snapshots WHERE key=?) WHERE key=?",
                        (self.key, other))
            con.execute("UPDATE snapshots SET title=zeroblob(50) WHERE key=?", (other,))
        with self.assertRaises(VaultError):
            self.vault.load(other)
        with self.assertRaises(VaultError):
            self.vault.entries()
        self.assertEqual(self.vault.load(self.key), self.data)

    def test_delete_keeps_siblings(self):
        other = self.vault.save("revision two", self.data)
        self.assertNotEqual(self.key, other)
        self.vault.delete(self.key)
        with self.assertRaises(VaultError):
            self.vault.load(self.key)
        self.assertEqual(self.vault.load(other), self.data)
        with self.assertRaises(VaultError):
            self.vault.delete("../../invalid")
        self.assertEqual([r["key"] for r in self.vault.entries()], [other])


if __name__ == "__main__":
    unittest.main()
