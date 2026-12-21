# Readline Review for Linux

Local pilot · 0.7.0 · Synthetic examples only until approved

Open **Markup → Properties** for snapping, scale detection and the editable PDF export. Hold Alt to bypass a snap. Confirm the printed scale against an independent dimension. See the main README for how to import a Readline PDF layer and what the export includes.

## Try it in two minutes

1. Run **start** from the portable Redline-Desktop folder or launch Readline Review from the menu after installing the optional Debian package. The app opens its own window. It requires no account or local server.
2. Choose **Open temporary workspace** to compare and export without opening the project library. You can also run `./start --temporary`. Leaving this mode discards unsaved work. For the snapshot steps below, open the library instead. Create a unique passphrase and keep it in a password manager. There is no recovery feature. Choose **Compare sample**.
3. Under **Review**, mark one region **Confirmed** and choose **Priced** under **Estimate**. Leave the estimate line empty. **Next pricing gap** returns to that region. Type *Workshop / 24* and check **Export → Review counts** again. This is a declaration by the reviewer. Verify it against the real estimate separately.
4. Under **Project**, enter a project name in the library at the top and click **Save snapshot**. Wait for confirmation. Lock, unlock and click **Open**. Check the note, decision and estimate reference. The last completed comparison settings are restored even if the controls were changed later.
5. Each save creates a separate snapshot. **Delete** removes just the selected saved copy after confirmation. The current review stays open in memory. Lock or close to leave it. Deletion cannot clean older backups.

## Data boundaries

| Data | Where it goes |
| --- | --- |
| Snapshot | Both complete PDFs including unselected pages, names, pairing, settings, active region, issue references, notes, decisions and pricing fields. Titles and payloads are encrypted in a local SQLite database. Saving is manual. Maximum combined input is 45 MiB per snapshot. |
| Library | The login screen shows the path. Default is `~/.local/share/redline-review/projects.sqlite3`. An overridden XDG data directory can change this. Check whether the location is backed up, shared or synchronised. Close the application before copying the full folder to approved backup storage. |
| Separate register | Standalone title-block edits and layouts are outside the snapshot. IDs already applied to comparison are included. Export the register separately if permitted. |
| Exports | Originals, saved JSON notes, CSV, Excel, printed material and PDFs remain outside the encrypted library. Review CSV includes estimate references. Counts JSON uses a fixed name and predefined numeric fields only. Even these totals can be sensitive. Review the exact preview first. No automatic sending. |
| Metadata | SQLite schema, file sizes, access times, random record IDs, row count and record order can be visible. SQLite itself is not fully encrypted. |

### Security model

The native passphrase screen derives a key with [scrypt](https://cryptography.io/en/latest/hazmat/primitives/key-derivation-functions/) and a random 16-byte salt. It uses N = 131072, r = 8 and p = 1, consistent with an [OWASP scrypt configuration](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Each title and snapshot uses [AES-256-GCM](https://cryptography.io/en/latest/hazmat/primitives/aead/) with a fresh random 12-byte nonce and authenticated record type and ID. A wrong key or altered record fails verification. An attacker with write access could still delete records or replace the database with an earlier copy.

A sandboxed, [ephemeral WebKitGTK view](https://webkitgtk.org/reference/webkit2gtk/2.42.3/property.WebView.is-ephemeral.html) renders the bundled interface. The bridge allows listing, saving, opening and deleting snapshots while unlocked. It never receives the passphrase. The build embeds libraries and restricts resource loads. It has no analytics, cloud sync or upload endpoint. The browser-only HTML lacks the native library.

Locking is manual. It drops the active key reference and closes the drawing view. It does not guarantee erasure from RAM, swap, OS caches, clipboard, backups or print spools. It offers no protection from a compromised computer, malicious app files, other users of an unlocked session or untrusted PDFs exploiting a renderer flaw. Keep the OS and WebKit updated. Use an approved workstation, disk encryption and screen locking. No independent security audit, corporate approval or certification is implied.

## Build and verify

Tested on Linux Mint 22.3 with Python 3.12, GTK 3, WebKitGTK 4.1 and Python cryptography. Debian-family packages include python3 (3.11 or newer), python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1, librsvg2-common and python3-cryptography. The optional installer build needs dpkg-deb.

Run from the source root.

```sh
python3 build.py
python3 desktop/test_vault.py
node engine.test.js
python3 desktop/smoke.py
python3 desktop/smoke_precision.py
python3 desktop/package.py --deb
./Redline-Desktop/start
```

Use `python3 desktop/package.py` for the portable build alone. The smoke test requires a graphical display or Xvfb. It uses a generated password, temporary library and synthetic PDF pair. It substitutes a temporary export destination for the native file chooser. The package is unsigned. Only run builds from a trusted source.
