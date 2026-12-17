"""
Copy the shared R.O.S.E. Shield files from the website into the extension.

The website folder (site/) is the one place these files are edited:
  site/flags.js       the 11 flag types and 2 levels
  site/rose-setup.js  the rules
  site/engine.js      hiding, restoring and flagging
  site/first-names.js common first names, for guessing at names

Run this after changing any of them, from the R.O.S.E folder:
  python extension/copy-shared.py
"""
import pathlib
import shutil

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHARED = ["first-names.js", "flags.js", "rose-setup.js", "engine.js"]

lib = ROOT / "extension" / "lib"
lib.mkdir(exist_ok=True)
for name in SHARED:
    shutil.copyfile(ROOT / "site" / name, lib / name)
    print("copied site/" + name + " -> extension/lib/" + name)
