/*
 * R.O.S.E.: reading files and making safe copies, on this computer only. Nothing is sent anywhere.
 * Shared by R.O.S.E. Shield (upload checks, uploads.js) and R.O.S.E. for Claude (rose_open_file),
 * so it runs in a browser and in Node 18+ (it uses DecompressionStream, Blob and TextDecoder).
 *
 *   kindOf(name)                          'text' | 'docx' | 'pdf' | null (can't be read)
 *   read(bytes, name, getPdfjs)            -> Promise<{ kind, text, scanned }>
 *   safeCopy(bytes, name, hide, getPdfjs)  -> Promise<{ name, bytes, kind, note }>
 *
 * bytes: a Uint8Array. hide(text) -> the text with details swapped for placeholders.
 * getPdfjs(): resolves pdf.js (the caller loads it: the extension and Node load it differently).
 *
 * Word files: the text of each paragraph is checked as a whole (Word splits text into pieces). A
 * hidden detail inside one piece is swapped in place, keeping the formatting; one that crosses
 * pieces puts the paragraph's new text in its first piece, so only that paragraph loses formatting.
 * PDFs: the safe copy is a .txt file ("formatting not kept"). Scanned PDFs have no text to read.
 */
(function (root) {
  'use strict';

  const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'html', 'htm', 'xml', 'log', 'rtf', 'yaml', 'yml'];
  function ext(name) { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  function kindOf(name) {
    const e = ext(name);
    if (TEXT_EXT.indexOf(e) !== -1) return 'text';
    if (e === 'docx') return 'docx';
    if (e === 'pdf') return 'pdf';
    return null;
  }
  const utf8 = new TextDecoder('utf-8');
  const enc = new TextEncoder();

  /* ---------- ZIP (a .docx is a zip of XML files) ---------- */

  function u16(b, i) { return b[i] | (b[i + 1] << 8); }
  function u32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }

  function inflateRaw(data) {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  // -> Promise<[{ name, data: Uint8Array }]> in the zip's order.
  function unzip(b) {
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error('not a zip file'));
    const count = u16(b, eocd + 10);
    let p = u32(b, eocd + 16);
    const entries = [];
    for (let n = 0; n < count; n++) {
      if (u32(b, p) !== 0x02014b50) return Promise.reject(new Error('broken zip directory'));
      const method = u16(b, p + 10);
      const csize = u32(b, p + 20);
      const nameLen = u16(b, p + 28), extraLen = u16(b, p + 30), commentLen = u16(b, p + 32);
      const local = u32(b, p + 42);
      const name = utf8.decode(b.subarray(p + 46, p + 46 + nameLen));
      const dataAt = local + 30 + u16(b, local + 26) + u16(b, local + 28);
      entries.push({ name: name, method: method, raw: b.subarray(dataAt, dataAt + csize) });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return Promise.all(entries.map(function (e) {
      if (e.method === 0) return Promise.resolve({ name: e.name, data: e.raw });
      if (e.method === 8) return inflateRaw(e.raw).then(function (d) { return { name: e.name, data: d }; });
      return Promise.reject(new Error('unsupported zip compression'));
    }));
  }

  let CRC = null;
  function crc32(d) {
    if (!CRC) {
      CRC = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    let c = 0xffffffff;
    for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // A zip with every file stored (not compressed): simple, and Word opens it.
  function zip(files) {
    const parts = [], central = [];
    let offset = 0;
    files.forEach(function (f) {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const h = new Uint8Array(30 + name.length);
      const v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
      v.setUint32(14, crc, true); v.setUint32(18, f.data.length, true); v.setUint32(22, f.data.length, true);
      v.setUint16(26, name.length, true);
      h.set(name, 30);
      const c = new Uint8Array(46 + name.length);
      const w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true);
      w.setUint32(16, crc, true); w.setUint32(20, f.data.length, true); w.setUint32(24, f.data.length, true);
      w.setUint16(28, name.length, true); w.setUint32(42, offset, true);
      c.set(name, 46);
      parts.push(h, f.data);
      central.push(c);
      offset += h.length + f.data.length;
    });
    const size = central.reduce(function (s, c) { return s + c.length; }, 0);
    const end = new Uint8Array(22);
    const e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, size, true); e.setUint32(16, offset, true);
    const all = parts.concat(central, [end]);
    const out = new Uint8Array(all.reduce(function (s, a) { return s + a.length; }, 0));
    let at = 0;
    all.forEach(function (a) { out.set(a, at); at += a.length; });
    return out;
  }

  /* ---------- Word (.docx) ---------- */

  const WORD_PARTS = /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;
  function xmlText(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'); }
  function xmlEscape(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  const T_RE = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:t(?:\s[^>]*)?\/>|<w:tab\/>|<w:br\/>/g;

  // Each paragraph: its pieces of text (<w:t>) with where they sit in the XML.
  function paragraphs(xml) {
    const out = [];
    const P_RE = /<w:p[\s>][\s\S]*?<\/w:p>/g;
    let m;
    while ((m = P_RE.exec(xml))) {
      const pieces = [];
      let t;
      T_RE.lastIndex = 0;
      while ((t = T_RE.exec(m[0]))) {
        if (t[0] === '<w:tab/>') { pieces.push({ text: '\t', tab: true }); continue; }
        if (t[0] === '<w:br/>') { pieces.push({ text: '\n', tab: true }); continue; }
        if (t[1] === undefined) continue;
        const inner = t.index + t[0].indexOf('>') + 1;
        pieces.push({ text: xmlText(t[1]), at: m.index + inner, len: t[1].length });
      }
      out.push({ pieces: pieces, text: pieces.map(function (p) { return p.text; }).join('') });
    }
    return out;
  }
  function docxText(files) {
    return files.filter(function (f) { return WORD_PARTS.test(f.name); }).map(function (f) {
      return paragraphs(utf8.decode(f.data)).map(function (p) { return p.text; }).join('\n');
    }).join('\n\n');
  }
  // Rewrites one XML part. Returns { xml, merged } (merged = paragraphs whose formatting was lost).
  function hideInXml(xml, hide) {
    const edits = [];
    let merged = 0;
    paragraphs(xml).forEach(function (p) {
      if (!p.text.trim()) return;
      const safe = hide(p.text);
      if (safe === p.text) return;
      const real = p.pieces.filter(function (x) { return !x.tab; });
      // Try piece by piece: each piece hidden on its own must give the same whole.
      const each = p.pieces.map(function (x) { return x.tab ? x.text : hide(x.text); });
      if (each.join('') === safe) {
        real.forEach(function (x) {
          const s = hide(x.text);
          if (s !== x.text) edits.push({ at: x.at, len: x.len, text: xmlEscape(s) });
        });
        return;
      }
      // A detail crosses pieces: the whole paragraph's text goes in its first piece.
      merged++;
      real.forEach(function (x, i) { edits.push({ at: x.at, len: x.len, text: i === 0 ? xmlEscape(safe.replace(/[\t\n]/g, ' ')) : '' }); });
    });
    edits.sort(function (a, b) { return b.at - a.at; });
    edits.forEach(function (e) { xml = xml.slice(0, e.at) + e.text + xml.slice(e.at + e.len); });
    return { xml: xml, merged: merged };
  }

  /* ---------- PDF ---------- */

  function pdfText(bytes, getPdfjs) {
    if (!getPdfjs) return Promise.reject(new Error('no pdf reader'));
    return getPdfjs().then(function (pdfjs) {
      return pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise.then(function (doc) {
        const pages = [];
        function page(n) {
          if (n > doc.numPages) return Promise.resolve();
          return doc.getPage(n).then(function (pg) { return pg.getTextContent(); }).then(function (tc) {
            pages.push(tc.items.map(function (it) { return (it.str || '') + (it.hasEOL ? '\n' : ' '); }).join('').replace(/[ \t]+\n/g, '\n'));
            return page(n + 1);
          });
        }
        return page(1).then(function () {
          if (doc.destroy) doc.destroy();
          return { text: pages.join('\n\n').trim(), pages: doc.numPages };
        });
      });
    });
  }

  /* ---------- Public ---------- */

  function read(bytes, name, getPdfjs) {
    const kind = kindOf(name);
    if (kind === 'text') return Promise.resolve({ kind: kind, text: utf8.decode(bytes), scanned: false });
    if (kind === 'docx') return unzip(bytes).then(function (files) { return { kind: kind, text: docxText(files), scanned: false }; });
    if (kind === 'pdf') return pdfText(bytes, getPdfjs).then(function (r) {
      // Fewer than about 20 letters a page: a scanned PDF (a picture of text), which can't be read.
      return { kind: kind, text: r.text, scanned: r.text.replace(/\s/g, '').length < 20 * Math.max(1, r.pages) };
    });
    return Promise.resolve({ kind: null, text: '', scanned: false });
  }

  function safeName(name, newExt) {
    const base = String(name || 'file').replace(/\.[^.]+$/, '');
    return base + ' (safe copy).' + (newExt || ext(name) || 'txt');
  }

  function safeCopy(bytes, name, hide, getPdfjs) {
    const kind = kindOf(name);
    if (kind === 'text') {
      return Promise.resolve({ kind: kind, name: safeName(name), bytes: enc.encode(hide(utf8.decode(bytes))), note: '' });
    }
    if (kind === 'pdf') {
      return pdfText(bytes, getPdfjs).then(function (r) {
        return { kind: kind, name: safeName(name, 'txt'), bytes: enc.encode(hide(r.text)), note: 'The safe copy of a PDF is a text file: its layout isn’t kept.' };
      });
    }
    if (kind === 'docx') {
      return unzip(bytes).then(function (files) {
        let merged = 0;
        const out = files.map(function (f) {
          if (!WORD_PARTS.test(f.name)) return f;
          const r = hideInXml(utf8.decode(f.data), hide);
          merged += r.merged;
          return { name: f.name, data: enc.encode(r.xml) };
        });
        // Check the result: reading it back must give the hidden text. If not, fall back to text.
        const want = hide(docxText(files));
        return unzip(zip(out)).then(function (again) {
          if (docxText(again) !== want) throw new Error('mismatch');
          return { kind: kind, name: safeName(name), bytes: zip(out),
            note: merged ? merged + (merged === 1 ? ' paragraph' : ' paragraphs') + ' lost some formatting, where a detail was split across pieces of text.' : '' };
        }).catch(function () {
          return { kind: kind, name: safeName(name, 'txt'), bytes: enc.encode(want), note: 'This Word file couldn’t be changed cleanly, so the safe copy is a text file without its formatting.' };
        });
      });
    }
    return Promise.reject(new Error('This kind of file can’t be read.'));
  }

  const API = { kindOf: kindOf, read: read, safeCopy: safeCopy, unzip: unzip, zip: zip, TEXT_EXT: TEXT_EXT };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.ROSE_FILES = API;
})(typeof window !== 'undefined' ? window : globalThis);
