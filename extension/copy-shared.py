"""
Copy the shared R.O.S.E. Shield files from the website into the extension.

The website folder (site/) is the one place these files are edited:
  site/flags.js       the 15 flag types, 4 levels and explanations
  site/check-view.js  how a checked answer looks
  site/rose-setup.js  the rules
  site/engine.js      hiding, restoring and flagging
  site/first-names.js common first names, for guessing at names
  site/practice.js    the made-up practice run (welcome page and website guide)

Run this after changing any of them, from the R.O.S.E folder:
  python extension/copy-shared.py
"""
import pathlib
import shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHARED = ["first-names.js", "flags.js", "check-view.js", "rose-setup.js", "engine.js", "practice.js"]

lib = ROOT / "extension" / "lib"
lib.mkdir(exist_ok=True)
for name in SHARED:
    shutil.copyfile(ROOT / "site" / name, lib / name)
    print("copied site/" + name + " -> extension/lib/" + name)

# pdf.js (Apache-2.0), for reading PDFs you attach (upload checks, 0.3.0). It comes from the
# add-on's npm packages: run "npm install" in claude-addon/ first.
PDFJS = ROOT / "claude-addon" / "node_modules" / "pdfjs-dist"
out = lib / "pdfjs"
out.mkdir(exist_ok=True)
for name in ["build/pdf.min.mjs", "build/pdf.worker.min.mjs", "LICENSE"]:
    src = PDFJS / name
    if not src.exists():
        raise SystemExit("missing " + str(src) + ": run npm install in claude-addon/")
    shutil.copyfile(src, out / pathlib.Path(name).name)
    print("copied pdfjs-dist/" + name + " -> extension/lib/pdfjs/" + pathlib.Path(name).name)
