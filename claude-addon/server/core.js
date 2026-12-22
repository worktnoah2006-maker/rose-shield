/*
 * Loads Shield's own brain (copied into server/lib by copy-shared.py) outside the browser.
 * Those files set window.ROSE_FLAGS, window.ROSE_VIEW, window.ROSE_ENGINE, window.ROSE and window.ROSE_AI. Here they
 * run in a small sandbox whose "window" is a plain object, so they need no change.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const FILES = ['first-names.js', 'flags.js', 'check-view.js', 'rose-setup.js', 'engine.js', 'ai-check.js'];

export function loadCore(libDir) {
  const sandbox = { console: console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const name of FILES) {
    const file = path.join(libDir, name);
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  }
  if (!sandbox.ROSE_FLAGS || !sandbox.ROSE_ENGINE || !sandbox.ROSE || !sandbox.ROSE_AI) {
    throw new Error('Could not load R.O.S.E.\'s engine from ' + libDir);
  }
  // The file reader (Word, PDF, text) needs Node's own Blob and DecompressionStream, so it runs in
  // this program's own context rather than the sandbox.
  const mod = { exports: {} };
  const filesJs = path.join(libDir, 'files.js');
  vm.runInThisContext('(function (module) {' + fs.readFileSync(filesJs, 'utf8') + '\n})', { filename: filesJs })(mod);
  return { FLAGS: sandbox.ROSE_FLAGS, VIEW: sandbox.ROSE_VIEW, ENGINE: sandbox.ROSE_ENGINE, SETUP: sandbox.ROSE, AI: sandbox.ROSE_AI, FILES: mod.exports };
}
