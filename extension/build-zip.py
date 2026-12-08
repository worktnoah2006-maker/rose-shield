"""
Pack the extension into the zip that people download from the website.

Run from the R.O.S.E folder after any change to the extension:
  python extension/build-zip.py

It first copies the shared engine files from site/ (same as copy-shared.py),
then writes site/downloads/rose-shield.zip. Inside the zip is one folder,
rose-shield/, which is the folder people choose in "Load unpacked".
Developer-only files (this script, copy-shared.py, test/) are left out.
"""
import json
import pathlib
import runpy
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXT = ROOT / "extension"
OUT = ROOT / "site" / "downloads" / "rose-shield.zip"
LEAVE_OUT = {"build-zip.py", "copy-shared.py", "test", "__pycache__"}

runpy.run_path(str(EXT / "copy-shared.py"))

version = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))["version"]
OUT.parent.mkdir(parents=True, exist_ok=True)

files = sorted(
    p for p in EXT.rglob("*")
    if p.is_file() and not (set(p.relative_to(EXT).parts) & LEAVE_OUT)
)
with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for p in files:
        z.write(p, "rose-shield/" + p.relative_to(EXT).as_posix())

print(f"wrote {OUT.relative_to(ROOT)} (version {version}, {len(files)} files, {OUT.stat().st_size // 1024} KB)")
