"""Encrypted project snapshots. No passwords, drawing names or JSON in SQL."""
from contextlib import closing
import json
import os
from pathlib import Path
import re
import sqlite3
import uuid

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

VERSION = b"redline-local/1/"
LIMIT = 80 * 1024 * 1024


class VaultError(ValueError):
    pass


def _derive(password, salt):
    if not isinstance(password, str) or not 12 <= len(password) <= 1024 or not password.strip():
        raise VaultError("Choose a passphrase of 12 to 1024 characters.")
    return AESGCM(Scrypt(salt=salt, length=32, n=2**17, r=8, p=1).derive(password.encode()))


def _seal(cipher, label, clear):
    nonce = os.urandom(12)
    return nonce + cipher.encrypt(nonce, clear, VERSION + label)


def _open(cipher, label, record):
    if not isinstance(record, bytes) or len(record) < 28 or len(record) > LIMIT + 28:
        raise VaultError("Invalid encrypted record.")
    try:
        return cipher.decrypt(record[:12], record[12:], VERSION + label)
    except InvalidTag:
        raise VaultError("Wrong passphrase or damaged data. Nothing was changed.") from None


def _label(key):
    if not isinstance(key, str) or not re.fullmatch('[a-f0-9]{32}', key):
        raise VaultError("Invalid snapshot ID.")
    return key.encode()


class Vault:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.path = self.folder / "projects.sqlite3"
        self.lock()

    def lock(self):
        self._cipher = None
        self._salt = None

    def _connect(self):
        if self.folder.is_symlink() or self.path.is_symlink() or not self.path.is_file():
            raise VaultError("The local library is unavailable.")
        db = sqlite3.connect(self.path.resolve().as_uri() + "?mode=rw", uri=True, timeout=3)
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA secure_delete=ON")
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, LIMIT + 65536)
        return db

    def create(self, password):
        if self.path.exists():
            raise VaultError("A library already exists. Unlock it instead.")
        salt = os.urandom(16)
        cipher = _derive(password, salt)
        self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        if self.folder.is_symlink() or self.folder.stat().st_uid != os.getuid():
            raise VaultError("Use a private local data directory.")
        self.folder.chmod(0o700)
        os.close(os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        try:
            with closing(self._connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                db.execute("CREATE TABLE library (salt BLOB, proof BLOB)")
                db.execute("INSERT INTO library VALUES (?, ?)",
                           (salt, _seal(cipher, b"proof", VERSION)))
                db.execute("CREATE TABLE snapshots (key TEXT PRIMARY KEY, title BLOB, body BLOB)")
        except Exception:
            self.path.unlink(missing_ok=True)  # only the empty file exclusively created above
            raise
        self._cipher, self._salt = cipher, salt

    def unlock(self, password):
        self.lock()
        with closing(self._connect()) as db:
            salt, proof = db.execute("SELECT salt, proof FROM library").fetchone()
        if not isinstance(salt, bytes) or len(salt) != 16:
            raise VaultError("Unrecognised library.")
        cipher = _derive(password, salt)
        if _open(cipher, b"proof", proof) != VERSION:
            raise VaultError("Incompatible library.")
        self._cipher, self._salt = cipher, salt

    def _check(self, db):
        if self._cipher is None:
            raise VaultError("Library locked.")
        if db.execute("SELECT salt FROM library").fetchone() != (self._salt,):
            raise VaultError("Library changed. Restart the application.")

    def save(self, title, project):
        if not isinstance(title, str) or not 1 <= len(title.strip()) <= 90:
            raise VaultError("Enter a short project name.")
        if not isinstance(project, dict) or project.get("version") != 1:
            raise VaultError("Invalid project.")
        raw = json.dumps(project, ensure_ascii=False, separators=(',', ':')).encode()
        if len(raw) > LIMIT:
            raise VaultError("Project too large. Compare a smaller batch.")
        key = uuid.uuid4().hex
        ident = _label(key)
        with closing(self._connect()) as db, db:
            db.execute('BEGIN IMMEDIATE')
            self._check(db)
            db.execute("INSERT INTO snapshots VALUES (?,?,?)", (
                key, _seal(self._cipher, b"title/" + ident, title.strip().encode()),
                _seal(self._cipher, b"project/" + ident, raw)))
        return key

    def entries(self):
        with closing(self._connect()) as db:
            self._check(db)
            rows = db.execute("SELECT key,title FROM snapshots ORDER BY rowid DESC")
            return [dict(key=k, title=_open(self._cipher,b"title/"+_label(k),v).decode())
                    for k,v in rows]

    def load(self, key):
        _label(key)
        with closing(self._connect()) as db:
            self._check(db)
            row = db.execute("SELECT body FROM snapshots WHERE key=?", (key,)).fetchone()
            if not row:
                raise VaultError("Snapshot unavailable.")
            return json.loads(_open(self._cipher,b"project/"+_label(key),row[0]))

    def delete(self, key):
        _label(key)
        with closing(self._connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            self._check(db)
            if db.execute("DELETE FROM snapshots WHERE key=?", (key,)).rowcount != 1:
                raise VaultError("Snapshot unavailable.")
