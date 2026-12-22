"""Copies Shield's shared brain into the add-on, so R.O.S.E. for Claude hides and flags exactly
as the browser extension does. Run it after changing any of these files.

  site/first-names.js, site/flags.js, site/rose-setup.js, site/engine.js  (hiding and the 15 flag types)
  site/check-view.js                                                       (the answer map and checklist in the card)
  extension/ai-check.js                                                    (the rules a second opinion's flags must follow)
  extension/files.js                                                       (reading Word, PDF and text files)
"""
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
FILES = [
    ROOT / 'site' / 'first-names.js',
    ROOT / 'site' / 'flags.js',
    ROOT / 'site' / 'check-view.js',
    ROOT / 'site' / 'rose-setup.js',
    ROOT / 'site' / 'engine.js',
    ROOT / 'extension' / 'ai-check.js',
    ROOT / 'extension' / 'files.js',
]

out = HERE / 'server' / 'lib'
out.mkdir(parents=True, exist_ok=True)
for f in FILES:
    shutil.copyfile(f, out / f.name)
    print('copied', f.relative_to(ROOT).as_posix(), '->', (out / f.name).relative_to(HERE).as_posix())
