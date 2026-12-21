"""Package the offline desktop build with a portable launcher and optional Debian installer."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
NAME = "redline-review"
VERSION = "0.7.0"
LAUNCH = """#!/bin/sh
set -eu
cd "$(dirname "$0")"
exec /usr/bin/python3 -B desktop/redline.py "$@"
"""
MENU = """[Desktop Entry]
Type=Application
Name=Readline Review
Comment=Compare drawing revisions and review estimate references locally
Exec=/usr/share/redline-review/start
Icon=/usr/share/redline-review/desktop/icon.svg
Categories=Office;Engineering;
Terminal=false
"""


def package(html, out, deb):
    # Copy only the application and documentation. Never package a project database.
    page = html.read_text(encoding="utf-8")
    if "Content-Security-Policy" not in page or "cdn.jsdelivr.net" in page or "saveSnapshot" not in page:
        raise ValueError("Use the current offline HTML from build.py.")
    portable = out / "Redline-Desktop"
    (portable / "desktop").mkdir(exist_ok=True, parents=True)
    sources = ["desktop/redline.py", "desktop/vault.py", "desktop/icon.svg",
               "desktop/README.md", "README.md", "RESEARCH.md", "FIELD-CHECKS.md", "PLAN-CHECKS.md", "SCAN-MATH.md", "scan-lab.html", "TRAINING.md"]
    for source in sources:
        shutil.copyfile(ROOT / source, portable / source)
    shutil.copyfile(html, portable / "Redline-Review.html")
    launcher = portable / "start"
    launcher.write_text(LAUNCH)
    launcher.chmod(0o755)
    print(launcher)
    if not deb:
        return
    with tempfile.TemporaryDirectory() as temp:
        base = Path(temp)
        target = base / "usr/share" / NAME
        (target / "desktop").mkdir(parents=True)
        for source in [*sources, "Redline-Review.html", "start"]:
            shutil.copy(portable / source, target / source)
        menu = base / "usr/share/applications"
        menu.mkdir()
        (menu / (NAME + ".desktop")).write_text(MENU)
        (base / "DEBIAN").mkdir()
        (base / "DEBIAN/control").write_text(f"""Package: {NAME}
Version: {VERSION}
Architecture: all
Section: office
Priority: optional
Maintainer: Readline Review <CRYPT-hack@users.noreply.github.com>
Depends: python3 (>= 3.11), python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 (>= 2.40), python3-cryptography, librsvg2-common
Description: Offline drawing revision review pilot
 Compare PDF drawings, track estimate references and save local encrypted projects.
""")
        subprocess.run(["dpkg-deb", "--root-owner-group", "--build", str(base),
                        str(out / f"{NAME}_{VERSION}_all.deb")], check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--html", type=Path, default=ROOT / "Redline-Review.html")
    parser.add_argument("--output", type=Path, default=ROOT)
    parser.add_argument("--deb", action="store_true")
    args = parser.parse_args()
    package(args.html, args.output, args.deb)
