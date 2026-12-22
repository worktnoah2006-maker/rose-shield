/*
 * R.O.S.E. for Claude: the connection to Claude's desktop app (a local MCP server over stdio).
 *
 * Tools Claude can call:
 *   rose_check_answer  after each answer: Shield's pattern flags plus Claude's own flags, shown in the R.O.S.E. card.
 *   rose_open_file     reads a text file with private details hidden.
 * Tools only the card can call (Claude never sees them):
 *   rose_reveal        real details behind placeholders, for the person's eyes only.
 *   rose_feedback      Useful / Not useful / Dismiss counts.
 *   rose_learning      undo or reset what was learned.
 *   rose_ticks         flags ticked as checked (codes only, no text).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { loadCore } from './core.js';
import { createRose } from './rose.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The version (and the card's address, so Claude's app never shows an old card) comes from manifest.json.
const VERSION = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'manifest.json'), 'utf8')).version;
const CARD_URI = 'ui://rose/card-' + VERSION + '.html';

// stdout carries the conversation with Claude's app: anything a library prints goes to stderr.
console.log = console.info = console.warn = console.error;
const core = loadCore(path.join(HERE, 'lib'));
const rose = createRose(core, process.env, process.env.ROSE_DATA_DIR || null);

function cardHtml() {
  return fs.readFileSync(path.join(HERE, 'card.html'), 'utf8');
}

const INSTRUCTIONS = [
  'R.O.S.E. flags the parts of your answers worth checking, and hides private details in files.',
  'After every answer you give in this conversation, call rose_check_answer with the full text of that answer, the person\'s latest message, and any flags you find in your own answer. Do this even for short answers. The person relies on the R.O.S.E. card to know an answer was checked: no card means it wasn\'t.',
  'When the person asks you to read a file, open it with rose_open_file, so private details are hidden before you see them.',
  'Words in square brackets such as [NAME_1] stand in for hidden details: keep them exactly as written and don\'t guess what they stand for.',
].join('\n');

const server = new McpServer({ name: 'rose', version: VERSION }, { instructions: INSTRUCTIONS });

const flagShape = z.object({
  type: z.string().describe('One of the flag type ids listed in the tool description.'),
  quote: z.string().describe('The exact words from your answer: a short phrase or one sentence, copied exactly.'),
  reason: z.string().describe('Finishes "Worth checking because ...": one short sentence about the text, no verdict, no advice.'),
});

registerAppTool(server, 'rose_check_answer', {
  title: 'R.O.S.E.: check this answer',
  description: [
    'Call this after EVERY answer you give, with the full text of the answer exactly as you wrote it.',
    'R.O.S.E. runs its own pattern checks and shows the person a card with the parts worth checking. Also review your own answer and pass the parts worth checking as "flags". You are a second opinion on your own answer, so be strict: flag what fits, and pass an empty list when nothing does.',
    'Your flags are held to R.O.S.E.\'s rules: wrong types, quotes not in the answer, verdict words or advice in the reason are dropped.',
    '',
    rose.flagGuide(),
  ].join('\n'),
  inputSchema: {
    answer: z.string().describe('The full text of your answer, exactly as you wrote it.'),
    question: z.string().optional().describe('The person\'s latest message, exactly as written.'),
    flags: z.array(flagShape).optional().describe('Parts of your own answer worth checking. An empty list is fine.'),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
  _meta: { ui: { resourceUri: CARD_URI } },
}, async function (args) {
  const r = rose.checkAnswer(args);
  return { content: [{ type: 'text', text: r.text }], structuredContent: r.card };
});

registerAppTool(server, 'rose_open_file', {
  title: 'R.O.S.E.: open a file with details hidden',
  description: 'Reads a text file (.txt, .md, .csv, .json, .html and similar, up to 1 MB), a Word file (.docx) or a PDF with text in it (up to 10 MB), and hides private details (names, addresses, ID, account and case numbers, and the person\'s own list of names) before you see it. Use it whenever the person asks you to read a file. Give the full path.',
  inputSchema: { path: z.string().describe('Full path of the file on this computer.') },
  annotations: { readOnlyHint: true, openWorldHint: false },
  _meta: { ui: { resourceUri: CARD_URI } },
}, async function (args) {
  try {
    const r = await rose.openFile(args);
    return { content: [{ type: 'text', text: r.text }], structuredContent: r.card };
  } catch (e) {
    const message = e && e.refused ? e.message : 'R.O.S.E. couldn\'t open that file.';
    return { isError: true, content: [{ type: 'text', text: message }], structuredContent: { view: 'refused', message: message } };
  }
});

registerAppTool(server, 'rose_reveal', {
  title: 'R.O.S.E.: show hidden details to the person',
  description: 'Used by the R.O.S.E. card only.',
  inputSchema: { placeholders: z.array(z.string()).max(200) },
  _meta: { ui: { resourceUri: CARD_URI, visibility: ['app'] } },
}, async function (args) {
  const details = rose.reveal(args);
  return { content: [{ type: 'text', text: 'Shown to the person in the card.' }], structuredContent: { details: details } };
});

registerAppTool(server, 'rose_feedback', {
  title: 'R.O.S.E.: flag feedback',
  description: 'Used by the R.O.S.E. card only.',
  inputSchema: {
    source: z.enum(['pattern', 'claude']),
    type: z.string(),
    choice: z.enum(['useful', 'notuseful', 'dismiss']),
    undo: z.boolean().optional(),
    quote: z.string().max(400).optional(),
  },
  _meta: { ui: { resourceUri: CARD_URI, visibility: ['app'] } },
}, async function (args) {
  const r = rose.feedback(args);
  return { content: [{ type: 'text', text: r.ok ? 'Saved.' : 'Not saved.' }], structuredContent: r };
});

registerAppTool(server, 'rose_learning', {
  title: 'R.O.S.E.: undo or reset what was learned',
  description: 'Used by the R.O.S.E. card only.',
  inputSchema: { action: z.enum(['undo', 'reset']), type: z.string().optional() },
  _meta: { ui: { resourceUri: CARD_URI, visibility: ['app'] } },
}, async function (args) {
  const r = rose.learning(args);
  return { content: [{ type: 'text', text: r.ok ? 'Done.' : 'Nothing changed.' }], structuredContent: r };
});

registerAppTool(server, 'rose_ticks', {
  title: 'R.O.S.E.: flags ticked as checked',
  description: 'Used by the R.O.S.E. card only.',
  inputSchema: {
    keys: z.array(z.string().max(16)).max(200).optional(),
    set: z.object({ key: z.string().max(16), on: z.boolean() }).optional(),
  },
  _meta: { ui: { resourceUri: CARD_URI, visibility: ['app'] } },
}, async function (args) {
  return { content: [{ type: 'text', text: 'Done.' }], structuredContent: rose.ticks(args) };
});

registerAppResource(server, 'R.O.S.E. card', CARD_URI, { description: 'The R.O.S.E. card: flags and hidden details.' }, async function () {
  return { contents: [{ uri: CARD_URI, mimeType: RESOURCE_MIME_TYPE, text: cardHtml() }] };
});

await server.connect(new StdioServerTransport());
