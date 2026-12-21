"""Builds R.O.S.E. for Claude into dist/rose-for-claude.mcpb.

  1. copies Shield's shared files into server/lib (copy-shared.py);
  2. bundles the card (card/card.js and the MCP Apps client) into one self-contained card.html;
  3. bundles the server (server/index.js and its packages) into one file, server/index.mjs;
  4. packs build/ with Anthropic's mcpb tool (after validating manifest.json).

Run from this folder: python build.py
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUILD = HERE / 'build'
DIST = HERE / 'dist'
NPX = 'npx.cmd' if sys.platform == 'win32' else 'npx'


def run(*args):
    print('>', ' '.join(args))
    subprocess.run(list(args), cwd=HERE, check=True)


run(sys.executable, 'copy-shared.py')

if BUILD.exists():
    shutil.rmtree(BUILD)
(BUILD / 'server' / 'lib').mkdir(parents=True)
DIST.mkdir(exist_ok=True)

# The card: one HTML file with the script inlined (the card's sandbox blocks outside scripts).
run(NPX, 'esbuild', 'card/card.js', '--bundle', '--minify', '--format=iife', '--target=es2020', '--outfile=build/card.js')
script = (BUILD / 'card.js').read_text(encoding='utf-8').replace('</script', '<\\/script')
html = (HERE / 'card' / 'card.html').read_text(encoding='utf-8')
assert '<!--CARD_SCRIPT-->' in html
(BUILD / 'server' / 'card.html').write_text(html.replace('<!--CARD_SCRIPT-->', '<script>' + script + '</script>'), encoding='utf-8')
(BUILD / 'card.js').unlink()

# The server: one file, packages included, so the add-on needs no node_modules.
run(NPX, 'esbuild', 'server/index.js', '--bundle', '--platform=node', '--format=esm', '--target=node18',
    '--outfile=build/server/index.mjs',
    '--banner:js=import { createRequire as __roseRequire } from "node:module"; const require = __roseRequire(import.meta.url);')
for f in (HERE / 'server' / 'lib').glob('*.js'):
    shutil.copyfile(f, BUILD / 'server' / 'lib' / f.name)

# pdf.js (Apache-2.0) for reading PDFs, the Node ("legacy") build. Loaded only when a PDF is opened.
(BUILD / 'server' / 'pdfjs').mkdir()
for name in ['pdf.min.mjs', 'pdf.worker.min.mjs']:
    shutil.copyfile(HERE / 'node_modules' / 'pdfjs-dist' / 'legacy' / 'build' / name, BUILD / 'server' / 'pdfjs' / name)
shutil.copyfile(HERE / 'node_modules' / 'pdfjs-dist' / 'LICENSE', BUILD / 'server' / 'pdfjs' / 'LICENSE')

shutil.copyfile(HERE / 'manifest.json', BUILD / 'manifest.json')
shutil.copyfile(HERE / 'icon.png', BUILD / 'icon.png')
shutil.copyfile(HERE / 'README.md', BUILD / 'README.md')

version = json.loads((HERE / 'manifest.json').read_text(encoding='utf-8'))['version']
out = DIST / 'rose-for-claude.mcpb'
run(NPX, 'mcpb', 'validate', 'build/manifest.json')
run(NPX, 'mcpb', 'pack', 'build', str(out))
print('built', out.relative_to(HERE).as_posix(), 'version', version, round(out.stat().st_size / 1024), 'KB')
