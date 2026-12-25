/*
 * R.O.S.E.: reading files and making safe copies, on this computer only. Nothing is sent anywhere.
 * Shared by R.O.S.E. Shield (upload checks, uploads.js) and R.O.S.E. for Claude (rose_open_file),
 * so it runs in a browser and in Node 18+ (it uses DecompressionStream, Blob and TextDecoder).
 *
 *   kindOf(name)                          'text' | 'docx' | 'xlsx' | 'pdf' | null (can't be read)
 *   whyNot(name)                          -> { type: 'picture' | 'media' | 'other', text } for a file that can't be read
 *   isTable(name)                         true for .xlsx, .csv and .tsv (checked cell by cell)
 *   read(bytes, name, getPdfjs)            -> Promise<{ kind, text, scanned, unchecked: ['pictures', ...] }>
 *   safeCopy(bytes, name, hide, getPdfjs)  -> Promise<{ name, bytes, kind, note }>
 *   hideName(name, hide)                  -> the file's name with details swapped (NAME_1 lease.docx)
 *
 * A file that can't be read rejects with an Error; error.plain (when set) says why in plain words.
 *
 * bytes: a Uint8Array. hide(text) -> the text with details swapped for placeholders.
 * hide.as(kind, value), when the caller gives one, hides a whole cell as that kind of detail. It's
 * used for columns headed "Name", "Client" and so on, where the heading says what the cells are.
 * hide.asHealth(value), when given, does the same for columns headed "Diagnosis", "Allergies" and so on.
 * hide.all(text), when given, -> [{ value, placeholder }]: what hiding this text would swap. A Word copy
 * then swaps those words wherever they are, and is searched for them before it's handed over.
 * getPdfjs(): resolves pdf.js (the caller loads it: the extension and Node load it differently).
 *
 * Word files: the text of each paragraph is checked as a whole (Word splits text into pieces). A
 * hidden detail inside one piece is swapped in place, keeping the formatting; one that crosses
 * pieces puts the paragraph's new text in its first piece, so only that paragraph loses formatting.
 * In a Word table, each cell is checked with its column heading and the label in front of it. Names of
 * people who commented or made changes, form data and other hidden parts are taken out of the copy.
 * Spreadsheets: see "Tables" and "Excel" below. Each cell is checked with its column heading, because
 * a bare number says nothing on its own ("Account number" over 44172231 does).
 * PDFs: the safe copy is a .txt file ("formatting not kept"). Scanned PDFs have no text to read.
 */
(function (root) {
  'use strict';

  const TEXT_EXT = ['txt', 'md', 'markdown', 'csv', 'tsv', 'eml', 'json', 'html', 'htm', 'xml', 'log', 'rtf', 'yaml', 'yml',
    // Code, settings, subtitles, calendars and chess games are plain text too.
    'js', 'mjs', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'h', 'cpp', 'cs', 'go', 'rb', 'rs', 'php', 'sh', 'ps1', 'sql', 'css', 'r',
    'ini', 'cfg', 'conf', 'env', 'toml', 'tex', 'srt', 'vtt', 'ics', 'vcf', 'pgn'];
  function ext(name) { const m = /\.([a-z0-9]+)$/i.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  function kindOf(name) {
    const e = ext(name);
    if (TEXT_EXT.indexOf(e) !== -1) return 'text';
    if (e === 'docx') return 'docx';
    if (e === 'xlsx' || e === 'xlsm') return 'xlsx';
    if (e === 'pdf') return 'pdf';
    return null;
  }
  function isTable(name) { return ['xlsx', 'xlsm', 'csv', 'tsv'].indexOf(ext(name)) !== -1; }
  const PICTURES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'svg', 'avif'];
  const MEDIA = ['mp3', 'mp4', 'm4a', 'wav', 'mov', 'avi', 'webm', 'ogg', 'mkv'];
  const OTHER = {
    doc: 'It’s an older Word file (.doc). Save it as .docx in Word, then attach that.',
    xls: 'It’s an older Excel file (.xls). Save it as .xlsx in Excel, then attach that.',
    xlsb: 'It’s a binary Excel file (.xlsb). Save it as .xlsx in Excel, then attach that.',
    ods: 'It’s an OpenDocument spreadsheet (.ods). Save it as .xlsx, then attach that.',
    odt: 'It’s an OpenDocument text file (.odt). Save it as .docx, then attach that.',
    numbers: 'It’s a Numbers file. Export it as .xlsx or .csv, then attach that.',
    pages: 'It’s a Pages file. Export it as .docx, then attach that.',
    ppt: 'Shield can’t read presentations.', pptx: 'Shield can’t read presentations.', key: 'Shield can’t read presentations.',
    zip: 'Shield can’t look inside zip files.',
  };
  function whyNot(name) {
    const e = ext(name);
    if (kindOf(name)) return null;
    if (PICTURES.indexOf(e) !== -1) return { type: 'picture', text: 'Shield can’t read photos, pictures or scans.' };
    if (MEDIA.indexOf(e) !== -1) return { type: 'media', text: 'Shield can’t read sound or video.' };
    return { type: 'other', text: OTHER[e] || 'Shield can’t read this kind of file.' };
  }

  const utf8 = new TextDecoder('utf-8');
  function problem(plain) { const e = new Error(plain); e.plain = plain; return e; }

  // Text files from banks and older programs aren't always UTF-8. Reading them as UTF-8 would turn
  // "José" into "Jos\uFFFD", and a name on the list would slip through.
  function decodeText(b) {
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    if (b.length > 7 && !b[1] && !b[3] && !b[5] && b[0] && b[2]) return new TextDecoder('utf-16le').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); }
  }
  // Safe copies are UTF-8. The mark at the start (BOM) stays, because Excel needs it to read accents.
  function encodeText(text, was) {
    const bom = (was[0] === 0xef && was[1] === 0xbb) || (was[0] === 0xff && was[1] === 0xfe) || (was[0] === 0xfe && was[1] === 0xff);
    return enc.encode((bom ? '\uFEFF' : '') + text);
  }
  const enc = new TextEncoder();

  /* ---------- Accents written as codes: web pages, .rtf and emails (0.7.0) ----------
   * "Jos&eacute;", "Jos\\'e9" and "Jos=C3=A9" would split a name, and what comes after it would stay. */

  // &nbsp; to &yuml;, in order from character 160, and a few more.
  const NAMED = {};
  ('nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
    'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig ' +
    'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml').split(' ').forEach(function (n, i) { NAMED[n] = 160 + i; });
  Object.assign(NAMED, { OElig: 338, oelig: 339, Scaron: 352, scaron: 353, Yuml: 376, rsquo: 8217, lsquo: 8216, ldquo: 8220, rdquo: 8221, ndash: 8211, mdash: 8212, euro: 8364, commat: 64 });
  // Codes for letters and ordinary signs. The ones that are part of the page's own code stay: < > & and quotes.
  function decodeEntities(s) {
    return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([A-Za-z]{2,8}\d{0,2}));/gi, function (m, h, d, name) {
      const n = h ? parseInt(h, 16) : d ? +d : NAMED[name];
      if (!n || n > 0x10ffff || (n < 160 && !/[\p{L}\p{N}@.,()+ -]/u.test(String.fromCodePoint(n)))) return m;
      return String.fromCodePoint(n);
    });
  }
  function decodeHtml(s) {
    // An apostrophe is safe to write out in the text, not inside a tag: O&#39;Brien.
    return s.replace(/<[^<>]*>|[^<]+/g, function (part) { return part[0] === '<' ? decodeEntities(part) : decodeEntities(part).replace(/&(?:#0*39|#x0*27|apos);/gi, "'"); })
      // The copy is UTF-8, whatever the page was.
      .replace(/(<meta\b[^<>]{0,300}?\bcharset\s*=\s*["']?)[\w-]+/gi, '$1utf-8').replace(/^(<\?xml\b[^>]*\bencoding\s*=\s*["'])[\w-]+/i, '$1utf-8');
  }
  // Windows code pages whose letters can take two bytes, by the name the browser knows them by.
  const RTF_PAGES = { 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 10000: 'macintosh', 65001: 'utf-8' };
  // codes: a Map to fill with { letter: how the file wrote it }, so encodeRtf can write it the same way.
  function decodeRtf(s, codes) {
    const page = (/\\ansicpg(\d{3,5})/.exec(s) || [])[1] || '1252';
    let table;
    try { table = new TextDecoder(RTF_PAGES[page] || 'windows-' + page, { fatal: true }); } catch (e) { table = new TextDecoder('windows-1252', { fatal: true }); }
    const re = /\\[\\{}~]|[{}]|\\uc(\d{1,2})(?!\d) ?|\\u(-?\d{1,6})(?!\d) ?|(?:\\'[0-9a-f]{2})+/gi;
    let out = '', at = 0, m, skip = 1;   // skip: how many letters older programs show instead of a \u one
    const outer = [];
    while ((m = re.exec(s))) {
      out += s.slice(at, m.index);
      at = re.lastIndex;
      if (m[0] === '{') { outer.push(skip); out += '{'; continue; }
      if (m[0] === '}') { if (outer.length) skip = outer.pop(); out += '}'; continue; }
      if (m[0] === '\\~') { out += '\u00a0'; continue; }
      if (m[1] !== undefined) { skip = +m[1]; out += m[0]; continue; }
      if (m[2] !== undefined) {
        const c = +m[2] < 0 ? +m[2] + 65536 : +m[2];
        if (c < 128 || c > 65535) { out += m[0]; continue; }
        for (let n = skip; n > 0; n--) { const f = /^(?:\\'[0-9a-f]{2}|[^\\{}\r\n])/i.exec(s.slice(at, at + 4)); if (!f) break; at += f[0].length; }
        re.lastIndex = at;
        out += String.fromCharCode(c);
        continue;
      }
      if (m[0][1] !== "'") { out += m[0]; continue; }
      // One byte or two a letter. What the code page can't read stays as it is.
      const parts = m[0].match(/\\'../g);
      for (let i = 0; i < parts.length; i++) {
        const b = parseInt(parts[i].slice(2), 16);
        let took = 0;
        for (let n = b < 128 ? 0 : 1; n && n <= 3 && i + n <= parts.length && !took; n++) {
          const code = parts.slice(i, i + n);
          let c = '';
          try { c = table.decode(new Uint8Array(code.map(function (x) { return parseInt(x.slice(2), 16); }))); } catch (e) { continue; }
          if (c.length !== 1 || c.charCodeAt(0) < 160) continue;
          if (codes && !codes.has(c)) codes.set(c, code.join(''));
          out += c;
          took = n;
        }
        if (took) i += took - 1; else out += parts[i];
      }
    }
    return out + s.slice(at);
  }
  // Letters go back the way the file wrote them. A font of another alphabet would show others.
  function encodeRtf(s, codes) {
    return s.replace(/[^\u0000-\u007f]/g, function (c) { const n = c.charCodeAt(0); return n === 160 ? '\\~' : codes && codes.has(c) ? codes.get(c) : '{\\uc1\\u' + (n > 32767 ? n - 65536 : n) + '?}'; });
  }
  function bytesFrom64(s) {
    try { return Uint8Array.from(atob(s.replace(/[^A-Za-z0-9+/=]/g, '')), function (c) { return c.charCodeAt(0); }); } catch (e) { return new Uint8Array(0); }
  }
  function bytesFromQp(s, q) {
    const out = [];
    const t = q ? s.replace(/_/g, ' ') : s.replace(/=[ \t]*\r?\n/g, '');
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '=' && /^[0-9a-f]{2}$/i.test(t.slice(i + 1, i + 3))) { out.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; } else out.push(t.charCodeAt(i) & 255);
    }
    return Uint8Array.from(out);
  }
  function decodeAs(charset, b) {
    if (!charset || /^(?:us-ascii|utf-?8)$/i.test(charset)) return decodeText(b);
    try { return new TextDecoder(charset).decode(b); } catch (e) { return decodeText(b); }
  }
  function tagsOff(html) {
    return decodeEntities(html.replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '').replace(/<br\b[^>]*>|<\/(?:p|div|tr|li|h[1-6]|table)>/gi, '\n').replace(/<\/t[dh]>/gi, '\t').replace(/<[^<>]*>/g, ''))
      .replace(/&#0*39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/(?<![ \t])[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  }
  // An email as text: who, when, about what, and the message. -> { text, attached: how many files were left out }
  function emailText(b) {
    let raw = '';
    for (let i = 0; i < b.length; i += 8192) raw += String.fromCharCode.apply(null, b.subarray(i, i + 8192));   // one character a byte
    let attached = 0;
    const same = function (s) { return Uint8Array.from(s, function (c) { return c.charCodeAt(0) & 255; }); };
    function part(s, depth) {
      const cut = /\r?\n\r?\n/.exec(s);
      const head = (cut ? s.slice(0, cut.index) : s).replace(/\r?\n[ \t]+/g, ' ');
      const body = cut ? s.slice(cut.index + cut[0].length) : '';
      const get = function (n) { const m = new RegExp('^' + n + ':[ \\t]*(.*)$', 'im').exec(head); return m ? m[1].trim() : ''; };
      const type = get('Content-Type');
      const edge = /boundary="?([^";]+)"?/i.exec(type);
      const out = { head: get, text: '' };
      if (edge && depth < 8) {
        const parts = body.split('--' + edge[1]).slice(1).filter(function (p) { return p.slice(0, 2) !== '--'; }).map(function (p) { return part(p.replace(/^\r?\n/, ''), depth + 1); });
        const texts = parts.filter(function (p) { return p.text; });
        // The same message twice, as text and as a web page: one is enough.
        out.text = /multipart\/alternative/i.test(type) ? (texts.length ? texts[0].text : '') : texts.map(function (p) { return p.text; }).join('\n\n');
        return out;
      }
      if (/attachment/i.test(get('Content-Disposition')) || (type && !/^(?:text\/|message\/)/i.test(type))) { attached++; return out; }
      if (/^message\//i.test(type) && depth < 8) { out.text = show(part(body, depth + 1)); return out; }
      const how = get('Content-Transfer-Encoding').toLowerCase();
      const bytes = how === 'base64' ? bytesFrom64(body) : how === 'quoted-printable' ? bytesFromQp(body) : same(body);
      const t = decodeAs((/charset="?([\w-]+)/i.exec(type) || [])[1], bytes);
      out.text = (/text\/html/i.test(type) ? tagsOff(t) : t).trim();
      return out;
    }
    // =?utf-8?Q?Jos=C3=A9?=
    const words = function (s) {
      return s.replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, function (m, set, kind, x) { return decodeAs(set, /b/i.test(kind) ? bytesFrom64(x) : bytesFromQp(x, true)); });
    };
    const show = function (p) {
      return ['From', 'To', 'Cc', 'Bcc', 'Reply-To', 'Date', 'Subject'].map(function (n) { const v = p.head(n); return v ? n + ': ' + decodeAs('', same(words(v)).some(function (c) { return c > 127; }) && !/[^\u0000-\u00ff]/.test(words(v)) ? same(words(v)) : enc.encode(words(v))) : ''; }).filter(Boolean).join('\n') + '\n\n' + p.text;
    };
    const text = show(part(raw.replace(/^\u00ef\u00bb\u00bf/, ''), 0));
    return { text: text, attached: attached };
  }
  // A text file's words, with accents as letters.
  function textOf(bytes, name, codes) {
    const e = ext(name);
    if (e === 'eml') return emailText(bytes).text;
    const t = decodeText(bytes).replace(/^\uFEFF/, '');
    return e === 'rtf' ? decodeRtf(t, codes) : e === 'html' || e === 'htm' || e === 'xml' ? decodeHtml(t) : t;
  }

  /* ---------- ZIP (a .docx is a zip of XML files) ---------- */

  function u16(b, i) { return b[i] | (b[i + 1] << 8); }
  function u32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }

  // A small zip can unpack to gigabytes ("zip bomb"), so unpacking stops at these limits.
  const MAX_UNPACKED = 200 * 1024 * 1024;
  const MAX_ENTRIES = 10000;
  function inflateRaw(data, budget) {
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks = [];
    let size = 0;
    function next() {
      return reader.read().then(function (r) {
        if (r.done) {
          const out = new Uint8Array(size);
          let at = 0;
          chunks.forEach(function (c) { out.set(c, at); at += c.length; });
          return out;
        }
        size += r.value.length;
        budget.left -= r.value.length;
        if (budget.left < 0) { reader.cancel().catch(function () {}); throw problem('too big to check once it’s unpacked'); }
        chunks.push(r.value);
        return next();
      });
    }
    return next();
  }

  // -> Promise<[{ name, data: Uint8Array }]> in the zip's order. want(name), if given, says which
  // files to unpack; the others come back empty, with skipped: true.
  function unzip(b, want) {
    // Word and Excel files with a password aren't zips but an older container, which starts like this.
    if (u32(b, 0) === 0xe011cfd0) return Promise.reject(problem('protected with a password, or an older file with a new ending'));
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error('not a zip file'));
    const count = u16(b, eocd + 10);
    if (count > MAX_ENTRIES) return Promise.reject(problem('too big to check once it’s unpacked'));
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
    const budget = { left: MAX_UNPACKED };
    return Promise.all(entries.map(function (e) {
      if (want && !want(e.name)) return Promise.resolve({ name: e.name, data: new Uint8Array(0), skipped: true });
      if (e.method === 0) return Promise.resolve({ name: e.name, data: e.raw });
      if (e.method === 8) return inflateRaw(e.raw, budget).then(function (d) { return { name: e.name, data: d }; });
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
  // Compresses each file, for spreadsheets: they grow about ten times without it.
  function pack(files) {
    return Promise.all(files.map(function (f) {
      const stream = new Blob([f.data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return new Response(stream).arrayBuffer().then(function (ab) { return { name: f.name, data: f.data, packed: new Uint8Array(ab) }; });
    })).then(zip);
  }
  // A zip with every file stored (not compressed, unless pack() did it): simple, and Word opens it.
  function zip(files) {
    const parts = [], central = [];
    let offset = 0;
    files.forEach(function (f) {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const body = f.packed || f.data;
      const method = f.packed ? 8 : 0;
      const h = new Uint8Array(30 + name.length);
      const v = new DataView(h.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, method, true);
      v.setUint32(14, crc, true); v.setUint32(18, body.length, true); v.setUint32(22, f.data.length, true);
      v.setUint16(26, name.length, true);
      h.set(name, 30);
      const c = new Uint8Array(46 + name.length);
      const w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(10, method, true);
      w.setUint32(16, crc, true); w.setUint32(20, body.length, true); w.setUint32(24, f.data.length, true);
      w.setUint16(28, name.length, true); w.setUint32(42, offset, true);
      c.set(name, 46);
      parts.push(h, body);
      central.push(c);
      offset += h.length + body.length;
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

  const WORD_PARTS = /^word\/(?:glossary\/)?(?:document\d*|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/;
  function xmlText(s) {
    return s.replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/gi, function (m, h, d) { const n = h ? parseInt(h, 16) : +d; return n <= 0x10ffff ? String.fromCodePoint(n) : ''; })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  function xmlEscape(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  // <w:delText> is text deleted with "Track changes" on: it's still in the file, so it's checked too.
  const T_RE = /<w:(?:t|delText)(?:\s[^>]*)?\/>|<w:(?:t|delText)(?:\s[^>]*)?>([\s\S]*?)<\/w:(?:t|delText)>|<w:tab\/>|<w:br\/>/g;

  // Each paragraph: its pieces of text (<w:t>) with where they sit in the XML. A text box sits inside a
  // paragraph and has paragraphs of its own, and the outer one can go on after it.
  function paragraphs(xml) {
    const out = [];
    const open = [];
    const re = new RegExp('<w:p(?=[\\s>/])[^>]*>|</w:p>|' + T_RE.source, 'g');
    let t;
    while ((t = re.exec(xml))) {
      if (t[0] === '</w:p>') { open.pop(); continue; }
      if (/^<w:p[\s>/]/.test(t[0])) {
        const p = { start: t.index, pieces: [], text: '' };
        out.push(p);
        if (!/\/>$/.test(t[0])) open.push(p);
        continue;
      }
      const top = open[open.length - 1];
      if (!top) continue;
      if (t[0] === '<w:tab/>') { top.pieces.push({ text: '\t', tab: true }); continue; }
      if (t[0] === '<w:br/>') { top.pieces.push({ text: '\n', tab: true }); continue; }
      if (t[1] === undefined) continue;
      top.pieces.push({ text: xmlText(t[1]), at: t.index + t[0].indexOf('>') + 1, len: t[1].length });
    }
    out.forEach(function (p) { p.text = p.pieces.map(function (x) { return x.text; }).join(''); });
    return out;
  }
  function docxText(files) {
    return files.filter(function (f) { return WORD_PARTS.test(f.name); }).map(function (f) {
      return paragraphs(utf8.decode(f.data)).map(function (p) { return p.text; }).join('\n');
    }).join('\n\n');
  }
  // Which table cell each paragraph is in: { at: cell } for the paragraph that starts there. The cells of
  // a table are { text, num, col, paras }, with their heading and label, as in a spreadsheet.
  function tableCells(xml) {
    const inCell = new Map();
    if (xml.indexOf('<w:tbl>') === -1 && !/<w:tbl\s/.test(xml)) return inCell;
    const open = [];
    const tables = [];
    const re = /<w:(tbl|tr|tc)(?=[\s>])[^>]*>|<\/w:(tbl|tr|tc)>|<w:p(?=[\s>/])[^>]*>|<\/w:p>/g;
    let m;
    while ((m = re.exec(xml))) {
      const top = open[open.length - 1];
      // Paragraphs of the cell itself, not the ones in a text box inside one of them.
      if (/^<\/?w:p[\s>/]/.test(m[0])) {
        if (!top) continue;
        if (m[0] === '</w:p>') { top.inside--; continue; }
        if (!top.inside && top.cell) { top.cell.paras.push(m.index); inCell.set(m.index, top.cell); }
        if (!/\/>$/.test(m[0])) top.inside++;
        continue;
      }
      if (m[1] === 'tbl') { open.push({ rows: [], cell: null, inside: 0 }); tables.push(open[open.length - 1]); }
      else if (m[2] === 'tbl') open.pop();
      else if (!top) continue;
      else if (m[1] === 'tr') top.rows.push([]);
      else if (m[1] === 'tc') { if (!top.rows.length) top.rows.push([]); const row = top.rows[top.rows.length - 1]; top.cell = { text: '', num: false, col: row.length, paras: [] }; row.push(top.cell); }
      else if (m[2] === 'tc') top.cell = null;
    }
    inCell.tables = tables.map(function (t) { return t.rows; });
    return inCell;
  }

  // Rewrites one XML part. everywhere(text): swaps details found anywhere in the file.
  // Returns { xml, merged, want } (merged = paragraphs whose formatting was lost, want = every paragraph's new text).
  function hideInXml(xml, hide, everywhere) {
    const edits = [];
    let merged = 0;
    const list = paragraphs(xml);
    // Cells of tables first, with their headings: "Tenant | Zuberi Oakhollow".
    const cells = tableCells(xml);
    const now = new Map();
    if (cells.size) {
      const byAt = new Map(list.map(function (p) { return [p.start, p]; }));
      const all = [];
      cells.tables.forEach(function (rows) {
        rows.forEach(function (r) { r.forEach(function (c) { c.full = c.paras.map(function (at) { return byAt.get(at); }).filter(function (p) { return p && p.text.trim(); }); c.text = c.full.map(function (p) { return p.text; }).join('\n'); }); });
        addHeadings(rows);
        rows.forEach(function (r) {
          r.forEach(function (c, i) {
            // "Tenant | … | Unit | …": the words in front of a cell say what it is, in a row of any length.
            const before = i && r[i - 1].text.trim();
            if (!c.label && before && before.length <= 40 && (NAME_HEAD.test(before) || knownPrefix(before)) && !NAME_HEAD.test(c.text)) c.label = before;
            if (c.full.length === 1) all.push(c);
          });
        });
      });
      hideCells(all, hide).now.forEach(function (t, i) { now.set(all[i].full[0], t); });
    }
    const want = list.map(function (p) {
      if (!p.text.trim()) return p.text;
      const safe = everywhere(now.has(p) ? now.get(p) : hide(p.text));
      if (safe === p.text) return safe;
      const real = p.pieces.filter(function (x) { return !x.tab; });
      const put = function (x, t) { if (t !== x.text) edits.push({ at: x.at, len: x.len, text: xmlEscape(t) }); };
      if (real.length === 1 && p.pieces.length === 1) { put(real[0], safe); return safe; }
      // Try piece by piece: each piece hidden on its own must give the same whole.
      const each = p.pieces.map(function (x) { return x.tab ? x.text : everywhere(hide(x.text)); });
      if (each.join('') === safe) {
        p.pieces.forEach(function (x, i) { if (!x.tab) put(x, each[i]); });
        return safe;
      }
      // A detail crosses pieces: the text goes in the first piece. Between tabs and line breaks, when
      // they're all still there, so the layout stays.
      merged++;
      const groups = [[]];
      p.pieces.forEach(function (x) { if (x.tab) groups.push([]); else groups[groups.length - 1].push(x); });
      const lines = safe.split(/[\t\n]/);
      if (groups.length > 1 && lines.length === groups.length && groups.every(function (g, i) { return g.length || !lines[i]; })) {
        groups.forEach(function (g, i) { g.forEach(function (x, k) { put(x, k ? '' : lines[i]); }); });
        return safe;
      }
      real.forEach(function (x, i) { put(x, i ? '' : safe.replace(/[\t\n]+/g, ' ')); });
      return p.pieces.map(function (x) { return x.tab ? x.text : x === real[0] ? safe.replace(/[\t\n]+/g, ' ') : ''; }).join('');
    });
    edits.sort(function (a, b) { return b.at - a.at; });
    // Put together from the end, so earlier places stay right.
    const out = [];
    let end = xml.length;
    edits.forEach(function (e) { out.push(xml.slice(e.at + e.len, end), e.text); end = e.at; });
    out.push(xml.slice(0, end));
    return { xml: out.reverse().join(''), merged: merged, want: want };
  }

  /* What a Word file holds behind the page (0.7.0): who commented and who changed what, descriptions of
     pictures, field codes, form data, a picture of page one. */
  // Parts left out of the copy whole. Nothing on the page needs them.
  const DROP = /^(?:customXml\/|docProps\/thumbnail|word\/documenttasks\/)/i;
  function cleanMarkup(xml, hide, people) {
    const safe = function (t) { return hide(t); };
    const inTag = function (name) { return new RegExp('(\\s' + name + '=)"([^"]*)"', 'g'); };
    xml = xml.replace(inTag('w:author'), function (m, a, v) {
      const who = xmlText(v);
      if (!who.trim()) return m;
      if (!people.has(who)) people.set(who, 'Author ' + (people.size + 1));
      return a + '"' + people.get(who) + '"';
    }).replace(inTag('w:initials'), '$1"A"');
    xml = xml.replace(/\s(?:descr|title|w:tooltip|w:instr)="[^"]+"/g, function (m) {
      const cut = m.indexOf('"'), v = xmlText(m.slice(cut + 1, -1)), s = safe(v);
      return s === v ? m : m.slice(0, cut + 1) + attrText(s) + '"';
    }).replace(/(<w:(?:alias|tag)\s+w:val=)"([^"]*)"/g, function (m, a, v) { const t = xmlText(v), s = safe(t); return s === t ? m : a + '"' + attrText(s) + '"'; });
    // HYPERLINK "mailto:…" and the like
    xml = xml.replace(/(<w:(?:instrText|delInstrText)(?:\s[^>]*)?>)([^<]*)(?=<)/g, function (m, a, v) { const t = xmlText(v), s = safe(t); return s === t ? m : a + xmlEscape(s); });
    // The form data they point to isn't in the copy. What they show is in the text.
    return xml.replace(/<w(?:15)?:dataBinding\b[^>]*\/>/g, '');
  }
  function cleanSettings(xml) {
    return xml.replace(/<w:docVars>[\s\S]*?<\/w:docVars>/g, '').replace(/<w:mailMerge>[\s\S]*?<\/w:mailMerge>/g, '').replace(/<w:attachedTemplate\b[^>]*\/>/g, '');
  }
  // Takes out the mentions of parts that aren't in the copy, or Word would call it damaged.
  function cleanRels(xml, part) {
    return xml.replace(/<Relationship\b[^>]*?\/?>(?:<\/Relationship>)?/g, function (tag) {
      const a = attrs(tag);
      if (/\/(?:attachedTemplate|mailMergeSource|mailMergeHeaderSource)$/.test(a.Type || '')) return '';
      return a.TargetMode !== 'External' && DROP.test(resolvePath(part.replace(/_rels\/([^/]*)\.rels$/, '$1'), a.Target || '')) ? '' : tag;
    });
  }
  function cleanTypes(xml) {
    return xml.replace(/<Override\b[^>]*?\/?>(?:<\/Override>)?/g, function (tag) { return DROP.test(String(attrs(tag).PartName || '').replace(/^\//, '')) ? '' : tag; });
  }
  // Is one of these details still somewhere in the copy, in any part that is text?
  function leftIn(files, details) {
    const list = details.filter(function (d) { return d.replace(/[^\p{L}\p{N}]/gu, '').length > 3; });
    if (!list.length) return false;
    const all = files.filter(function (f) { return /\.(?:xml|rels|txt|html?|vml)$/i.test(f.name); }).map(function (f) {
      const x = utf8.decode(f.data);
      return xmlText(x) + '\n' + xmlText(x.replace(/<[^>]*>/g, ''));
    }).join('\n').toLowerCase();
    return list.some(function (d) {
      const low = d.toLowerCase();
      for (let i = all.indexOf(low); i !== -1; i = all.indexOf(low, i + 1)) {
        if (!/[\p{L}\p{N}]/u.test(all[i - 1] || ' ') && !/[\p{L}\p{N}]/u.test(all[i + low.length] || ' ')) return true;
      }
      return false;
    });
  }
  // Swaps details that were found somewhere in the file in the rest of it: a name beside "Tenant" in a
  // table, and the same name further on. Short everyday-looking words are left to the ordinary check.
  function swapper(details) {
    const seen = new Map();
    details.forEach(function (d) { const v = d.value.trim(); if (!seen.has(v) && (/\d/.test(v) ? v.length > 3 : /\s/.test(v) || v.length > 5)) seen.set(v, d.placeholder); });
    const list = Array.from(seen.keys()).sort(function (a, b) { return b.length - a.length; });
    if (!list.length) return function (t) { return t; };
    const res = [];
    for (let i = 0; i < list.length; i += 200) res.push(new RegExp('(?<![\\p{L}\\p{N}_])(?:' + list.slice(i, i + 200).map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'); }).join('|') + ')(?![\\p{L}\\p{N}_])', 'gu'));
    return function (t) { return res.reduce(function (x, re) { return x.replace(re, function (m) { return seen.get(m) || seen.get(m.replace(/\s+/g, ' ')) || m; }); }, t); };
  }

  // Links keep their addresses in a separate part, where an email address would otherwise stay.
  function hideLinks(xml, hide) {
    return xml.replace(/<Relationship\b[^>]*>/g, function (tag) {
      const m = /\bTarget="([^"]*)"/.exec(tag);
      if (!m || !/TargetMode="External"/.test(tag)) return tag;
      const t = xmlText(m[1]);
      return hide(t) === t ? tag : tag.replace(m[0], 'Target="about:blank"');
    });
  }
  // Who wrote the file, and for which company.
  function clearProps(xml) {
    return xml.replace(/<((?:dc:creator|cp:lastModifiedBy|dc:title|dc:subject|dc:description|cp:keywords|cp:category|Company|Manager|vt:lpwstr|vt:lpstr))(\s[^>]*)?>[\s\S]*?<\/\1>/g, '<$1></$1>');
  }

  /* ---------- Tables (.csv, .tsv and Excel): checking cell by cell ---------- */

  // Column headings that say what the numbers under them are. The words on the right are the ones
  // Shield's own patterns look for, so a heading such as "Acct no." works like "Account number:".
  const NUM_END = '\\W*(?:no|nos|num|number|numbers|nr|id|code|ref)?\\W*$';
  const HEADS = [
    [new RegExp('\\b(?:account|acct|routing)' + NUM_END, 'i'), 'Account number: '],
    [new RegExp('\\bcard' + NUM_END, 'i'), 'Card number: '],
    [/\b(?:sin|ssn)\b|\bsocial (?:insurance|security)\b/i, 'SIN: '],
    [new RegExp('\\b(?:case|docket|matter|file|order|invoice|claim|policy)' + NUM_END, 'i'), 'Case number: '],
    [/\b(?:dob|d\.o\.b|birth ?da(?:te|y)|date of birth|born)\b/i, 'Date of birth: '],
    [/\b(?:password|passcode|passphrase|pwd)\b/i, 'Password: '],
  ];
  const ID_HEAD = /(?:\b(?:no|num|number|nr|id|code|ref|reference|key|token|secret)|nummer|#)\W*$|\b(?:passport|iban|nhs|national insurance|tax id|licen[cs]e|health card|medicare|medicaid|ohip|aadhaar|dni|nif|bsn|cpf|vin|ssid|api key|ip address)\b/i;
  // Columns that hold people's names. "Product name" and "File name" don't count.
  const WHO = 'client|customer|patient|employee|staff|tenant|student|pupil|member|guest|donor|payee|payer|beneficiary|heir|contact|buyer|seller|landlord|spouse|parent|child|teacher|person|recipient';
  const NAME_HEAD = new RegExp('^\\W*(?:(?:(?:' + WHO + '|account holder|cardholder|card holder|full|legal|preferred)(?:[\'’]s)?\\s+)*(?:first|last|middle|given|family|sur|maiden|full)?[ _-]?names?|sur ?name|' + WHO + ')\\W*$', 'i');
  const HEALTH_HEAD = /^\W*(?:(?:medical|health|known|current|primary|main)\s+)*(?:diagnos[ie]s|conditions?|allerg(?:y|ies)|medications?|medicines?|meds|symptoms?|disabilit(?:y|ies)|illness(?:es)?|treatments?|medical (?:notes?|needs?|history)|health (?:notes?|issues?|problems?))\W*$/i;
  const NO_HEALTH = /^\W*(?:none|no|nil|n\/?a|yes|unknown|-+|good|fair|poor|new|used|ok|fine|excellent|tbd|various|see notes?)?\W*$/i;
  // Words that turn up in a name column but aren't names.
  const NOT_WHO = /\b(?:total|subtotal|balance|amount|number|phone|email|e-mail|date|address|account|status|type|city|notes?|due|paid|price|qty|quantity|names?|unknown|various|none|n\/?a|tbd|test|yes|no)\b/i;
  function isWho(t) { return t.length <= 80 && /\p{L}{2}/u.test(t) && !/\d|@/.test(t) && !NOT_WHO.test(t) && !NAME_HEAD.test(t) && !knownPrefix(t); }

  function knownPrefix(head) {
    const h = HEADS.find(function (x) { return x[0].test(head); });
    return h ? h[1] : '';
  }
  // The words to put before a cell so that it's checked in context, or ''.
  function prefixFor(c) {
    if (c.text.length > 200 || /[\r\n]/.test(c.text)) return '';
    const known = knownPrefix(c.head || '') || knownPrefix(c.label || '');
    if (known === 'Password: ') return known;
    if (!/\d/.test(c.text)) return '';
    if (known) return known;
    // Any other heading. "Passport" or "Staff no." explains a bare number, but "Payment", "Loan" or
    // "Unit" is as likely to head a column of amounts, so there only codes with letters are checked.
    const h = String(c.head || '').replace(/\s+/g, ' ').trim().replace(/[:\s]+$/, '');
    if (!h || h.length > 40 || /\d/.test(h)) return '';
    if (ID_HEAD.test(h)) return h + ': ';
    return /\p{L}/u.test(c.text) ? h + ' ' : '';
  }

  // rows: [[cell, …], …], each cell { text, num } with its column in cell.col. Finds the heading rows
  // and gives each cell its heading (cell.head) and, in a two-column list, its label (cell.label).
  // The first full-looking row of words is a heading row, and so is any row with two headings Shield
  // knows (a sheet can hold several tables).
  function addHeadings(rows) {
    const full = function (r) { return r.filter(function (c) { return /\S/.test(c.text); }); };
    const isLabel = function (c) { return !c.num && c.text.length <= 60 && !/\d{3}/.test(c.text); };
    const isKnown = function (c) { return isLabel(c) && c.text.length <= 40 && (!!knownPrefix(c.text) || NAME_HEAD.test(c.text)); };
    const top = rows.slice(0, 30).map(full);
    const width = top.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    const at = top.findIndex(function (r) { return r.length && r.length >= width * 0.6 && r.filter(isLabel).length >= r.length * 0.6; });
    const heads = {};
    rows.forEach(function (r, i) {
      const f = full(r);
      if (i === at || f.filter(isKnown).length >= 2) f.filter(isLabel).forEach(function (c) { heads[c.col] = c.text; });
      else r.forEach(function (c) { if (heads[c.col] !== undefined) c.head = heads[c.col]; });
      if (f.length === 2) f[1].label = f[0].text;
    });
  }

  // Cells are checked in batches (one call for many cells), kept apart by a character no pattern
  // crosses. It starts each line, so that a cell isn't taken for a name signed on a line of its own
  // ("Laval" in a City column). If a batch doesn't come back whole, its cells are checked one at a time.
  const START = '\u0001 ';
  function hideMany(list, hide) {
    const out = new Map();
    let batch = [], size = 0;
    function flush() {
      if (!batch.length) return;
      const got = hide(START + batch.join('\n' + START)).split('\n' + START);
      const whole = got.length === batch.length && got[0].indexOf(START) === 0;
      batch.forEach(function (s, i) { out.set(s, whole ? (i ? got[i] : got[i].slice(START.length)) : hide(s)); });
      batch = [];
      size = 0;
    }
    new Set(list).forEach(function (s) {
      if (!/\S/.test(s)) { out.set(s, s); return; }
      batch.push(s);
      size += s.length;
      if (size > 50000) flush();
    });
    flush();
    return out;
  }
  // A full name found under a "Name" heading is hidden everywhere else in the file too (notes,
  // comments, formulas), so this wraps hide() with those names. One word alone isn't enough:
  // "Hope" or "May" would be hidden in ordinary sentences.
  function withNames(hide, names) {
    const byFirst = new Map();
    names.forEach(function (n) {
      const words = n.trim().toLowerCase().split(/\s+/);
      if (words.length < 2) return;
      if (!byFirst.has(words[0])) byFirst.set(words[0], new Set());
      byFirst.get(words[0]).add(words.join(' '));
    });
    if (!byFirst.size) return hide;
    const wrapped = function (text) {
      return hide(text.replace(/(?<![\p{L}\p{N}])[\p{L}'’.-]+(?:[ \t]+[\p{L}'’.-]+)+/gu, function (run) {
        const parts = run.split(/([ \t]+)/);   // word, space, word, space, …
        let out = '';
        for (let i = 0; i < parts.length; i += 2) {
          const set = byFirst.get(parts[i].toLowerCase());
          let hit = 0;
          if (set) for (let k = Math.min(6, (parts.length - i + 1) >> 1); k >= 2 && !hit; k--) {
            const said = parts.slice(i, i + 2 * k - 1).map(function (p, j) { return j % 2 ? ' ' : p; }).join('');
            if (set.has(said.toLowerCase()) || set.has(said.toLowerCase().replace(/(?:['’]s|[.])$/, ''))) hit = k;
          }
          if (!hit) { out += parts[i] + (parts[i + 1] || ''); continue; }
          const full = parts.slice(i, i + 2 * hit - 1).join('');
          const name = set.has(full.toLowerCase().replace(/[ \t]+/g, ' ')) ? full : full.replace(/(?:['’]s|[.])$/, '');
          out += hide.as('NAME', name) + full.slice(name.length) + (parts[i + 2 * hit - 1] || '');
          i += 2 * (hit - 1);
        }
        return out;
      }));
    };
    wrapped.as = hide.as;
    wrapped.asHealth = hide.asHealth;
    return wrapped;
  }

  const DECIMAL = /^\s*-?\d+[.]\d+\s*$/;
  // -> { now: the cells' new texts, in the same order, hide: for the rest of the file (see withNames) }
  function hideCells(cells, hide) {
    const done = cells.map(function (c) {
      const who = hide.as && (NAME_HEAD.test(c.head || '') || (NAME_HEAD.test(c.label || '')));
      if (HEALTH_HEAD.test(c.text)) return c.text;   // the heading itself
      if (hide.asHealth && !c.num && c.text.length <= 200 && (HEALTH_HEAD.test(c.head || '') || HEALTH_HEAD.test(c.label || '')) && /\p{L}{3}/u.test(c.text) && !NO_HEALTH.test(c.text) && !HEALTH_HEAD.test(c.text)) return hide.asHealth(c.text);
      return who && !c.num && isWho(c.text.trim()) ? hide.as('NAME', c.text) : null;
    });
    hide = withNames(hide, new Set(cells.filter(function (c, i) { return done[i] !== null && done[i] !== c.text && !/^\s*\[HEALTH_/.test(done[i]); }).map(function (c) { return c.text; })));
    const prefix = cells.map(prefixFor);
    const ask = [];
    cells.forEach(function (c, i) { if (done[i] === null) ask.push(prefix[i] + c.text); });
    const first = hideMany(ask, hide);
    const again = [];
    cells.forEach(function (c, i) {
      if (done[i] !== null) return;
      const got = first.get(prefix[i] + c.text);
      // The heading itself held a detail: check the cell without it.
      if (got.indexOf(prefix[i]) !== 0) { again.push(i); return; }
      done[i] = got.slice(prefix[i].length);
    });
    const plain = hideMany(again.map(function (i) { return cells[i].text; }), hide);
    again.forEach(function (i) { done[i] = plain.get(cells[i].text); });
    const now = done.map(function (t, i) {
      // A decimal such as 416.5550199 is a result, not a phone number. Only your own list hides one.
      return t !== cells[i].text && DECIMAL.test(cells[i].text) && !/^\s*\[NAME_\d+\]\s*$/.test(t) ? cells[i].text : t;
    });
    return { now: now, hide: hide };
  }

  /* ---------- .csv and .tsv ---------- */

  // -> { sep, rows: [[{ start, end, text, quoted, col }]] }, with where each cell sits in the text.
  function parseCsv(text, name) {
    let sep = '\t';
    if (ext(name) !== 'tsv') {
      const top = text.slice(0, 5000).replace(/"[^"]*"/g, '').split(/\r?\n/).slice(0, 5).join('\n');
      sep = [',', ';', '\t', '|'].map(function (s) { return [s, top.split(s).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    }
    const rows = [];
    let row = [], i = 0;
    const n = text.length;
    while (i < n) {
      const start = i;
      let quoted = false;
      let value = '';
      if (text[i] === '"') {
        quoted = true;
        i++;
        for (;;) {
          const q = text.indexOf('"', i);
          if (q === -1) { value += text.slice(i); i = n; break; }
          value += text.slice(i, q);
          if (text[q + 1] === '"') { value += '"'; i = q + 2; continue; }
          i = q + 1;
          break;
        }
      }
      const from = i;
      while (i < n && text[i] !== sep && text[i] !== '\n' && text[i] !== '\r') i++;
      value += text.slice(from, i);
      row.push({ start: start, end: i, text: value, quoted: quoted, col: row.length });
      if (i < n && text[i] === sep) {
        i++;
        if (i === n) row.push({ start: i, end: i, text: '', quoted: false, col: row.length });
        continue;
      }
      if (text[i] === '\r' && text[i + 1] === '\n') i++;
      i++;
      rows.push(row);
      row = [];
    }
    if (row.length) rows.push(row);
    return { sep: sep, rows: rows };
  }
  // Only the cells that change are rewritten: the rest of the file stays as it was.
  function hideCsv(text, name, hide) {
    const t = parseCsv(text, name);
    addHeadings(t.rows);
    const cells = [].concat.apply([], chunked(t.rows));
    const now = hideCells(cells, hide).now;
    const out = [];
    let at = 0;
    cells.forEach(function (c, i) {
      if (now[i] === c.text) return;
      const quote = c.quoted || now[i].indexOf(t.sep) !== -1 || /["\r\n]/.test(now[i]);
      out.push(text.slice(at, c.start), quote ? '"' + now[i].replace(/"/g, '""') + '"' : now[i]);
      at = c.end;
    });
    out.push(text.slice(at));
    return out.join('');
  }
  // [].concat.apply can't take a very long list at once.
  function chunked(rows) {
    const out = [];
    for (let i = 0; i < rows.length; i += 5000) out.push([].concat.apply([], rows.slice(i, i + 5000)));
    return out;
  }

  /* ---------- Excel (.xlsx) ----------
   * The safe copy is built again from the parts Shield understands: sheets, cells, formulas, number
   * formats, colours, column widths and merged cells. Everything else (pictures, charts, macros,
   * pivot tables, links, notes about who wrote it) can hold a second copy of the same details, so it
   * is left out and the person is told. Nothing unknown is ever copied across.
   *
   * Formulas: Excel saves each formula's last result. A result worked out from a hidden cell could
   * give the detail away, so it's left out, and the program that opens the copy works it out again.
   */

  const MAX_CELLS = 500000;
  function isSheetPart(name) { return !/^xl\/(?:media|embeddings|printerSettings|model|pivotCache|activeX|ctrlProps|vbaProject)/i.test(name); }
  function decodeXml(b) {
    return decodeText(b).replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, function (m, t) { return xmlEscape(t); });
  }
  // Some programs write <x:row> instead of <row>. Take the prefix off.
  function mainXml(b) {
    let xml = decodeXml(b);
    const m = /xmlns:(\w+)=["'](?:http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main|http:\/\/purl\.oclc\.org\/ooxml\/spreadsheetml\/main)["']/.exec(xml);
    if (m) xml = xml.replace(new RegExp('<(/?)' + m[1] + ':', 'g'), '<$1');
    return xml;
  }
  function attrs(tag) {
    const out = Object.create(null);
    const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(tag))) out[m[1]] = xmlText(m[2] !== undefined ? m[2] : m[3]);
    return out;
  }
  function attrText(s) { return xmlEscape(s).replace(/"/g, '&quot;'); }
  // The attributes on the list whose values are plain numbers, words or cell addresses.
  function keep(a, names) {
    return names.map(function (k) { return a[k] !== undefined && /^[\w.:,%$ -]*$/.test(a[k]) ? ' ' + k + '="' + a[k] + '"' : ''; }).join('');
  }
  function each(re, xml, fn) { let m; re.lastIndex = 0; while ((m = re.exec(xml))) fn(m); }
  function firstOf(re, xml) { const m = re.exec(xml); return m ? m[0] : ''; }

  // Excel writes odd characters as _x000D_.
  function unX(s) { return s.replace(/_x([0-9A-Fa-f]{4})_/g, function (m, h) { return String.fromCharCode(parseInt(h, 16)); }); }
  function toX(s) { return xmlEscape(s.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_')).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
  function stringText(xml) {
    let out = '';
    each(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<t(?:\s[^>]*)?\/>/g, ''), function (m) { out += m[1]; });
    return unX(xmlText(out));
  }

  function colNumber(letters) { let n = 0; for (let i = 0; i < letters.length; i++) n = n * 26 + letters.charCodeAt(i) - 64; return n; }
  function colLetters(n) { let s = ''; while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; }
  function parseRange(ref) {
    const m = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/.exec(ref || '');
    if (!m) return null;
    const c1 = colNumber(m[1]), r1 = +m[2], c2 = m[3] ? colNumber(m[3]) : c1, r2 = m[4] ? +m[4] : r1;
    return { r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) };
  }

  function resolvePath(from, target) {
    const parts = (target[0] === '/' ? target.slice(1) : from.replace(/[^/]*$/, '') + target).split('/');
    const out = [];
    parts.forEach(function (p) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); });
    return out.join('/');
  }
  function rels(get, part) {
    const out = [];
    const b = get(part.replace(/([^/]*)$/, '_rels/$1.rels'));
    if (b) each(/<(?:\w+:)?Relationship\b([^>]*)>/g, decodeXml(b), function (m) {
      const a = attrs(m[1]);
      if (a.Target) out.push({ id: a.Id, type: String(a.Type || '').replace(/.*\//, ''), target: a.TargetMode === 'External' ? '' : resolvePath(part, a.Target) });
    });
    return out;
  }

  // Which number formats show dates (45291 is a date only because of its format).
  function dateFormats(xml) {
    const custom = {};
    each(/<numFmt\b([^>]*)>/g, xml, function (m) { const a = attrs(m[1]); custom[a.numFmtId] = a.formatCode || ''; });
    const out = [];
    each(/<xf\b([^>]*)>/g, firstOf(/<cellXfs\b[\s\S]*?<\/cellXfs>/, xml), function (m) {
      const id = +(attrs(m[1]).numFmtId || 0);
      const code = custom[id];
      out.push(code !== undefined ? /[dy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) : id >= 14 && id <= 22 && id !== 18 && id !== 19 && id !== 20 && id !== 21);
    });
    return out;
  }
  function serialDate(n, d1904) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n + (d1904 ? 1462 : 0)) * 864e5);
    return isNaN(d) || n < 1 || n > 200000 ? null : d;
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }

  // Everything Shield understands in a workbook.
  function parseBook(files) {
    const byName = new Map();
    files.forEach(function (f) { if (!f.skipped) byName.set(f.name.toLowerCase(), f.data); });
    const get = function (n) { return byName.get(String(n).toLowerCase()); };
    const start = rels(get, '').find(function (r) { return r.type === 'officeDocument'; });
    const bookPath = start && get(start.target) ? start.target : 'xl/workbook.xml';
    if (!get(bookPath)) throw new Error('not an Excel workbook');
    const book = mainXml(get(bookPath));
    const links = rels(get, bookPath);
    const byType = function (t) { const r = links.find(function (x) { return x.type === t; }); return r ? get(r.target) : null; };
    const stylesXml = byType('styles') ? mainXml(byType('styles')) : '';
    const dates = dateFormats(stylesXml);
    const d1904 = /<workbookPr\b[^>]*\bdate1904=["'](?:1|true)["']/.test(book);

    const strings = [];
    if (byType('sharedStrings')) each(/<si(?:\s[^>]*)?\/>|<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g, mainXml(byType('sharedStrings')), function (m) { strings.push(stringText(m[1] || '')); });

    let count = 0;
    let dropped = 0;   // chart sheets and the like
    const sheets = [];
    each(/<sheet\b([^>]*)>/g, book, function (m) {
      const a = attrs(m[1]);
      const idKey = Object.keys(a).find(function (k) { return /:id$/.test(k); });
      const link = links.find(function (r) { return r.id === a[idKey]; });
      if (!link || link.type !== 'worksheet' || !get(link.target)) { dropped++; return; }
      const sheet = { name: a.name || 'Sheet', state: a.state, xml: mainXml(get(link.target)), rows: [], cells: [], shared: {}, comments: [], tables: [] };
      let r = 0;
      each(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, sheet.xml, function (rm) {
        const ra = attrs(rm[1]);
        r = +ra.r || r + 1;
        const row = { r: r, attrs: ra, cells: [] };
        let col = 0;
        if (rm[2]) each(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, rm[2], function (cm) {
          const ca = attrs(cm[1]);
          const at = parseRange(ca.r);
          col = at ? at.c1 : col + 1;
          if (++count > MAX_CELLS) throw problem('too big to check (over 500,000 cells)');
          const cell = { r: r, col: col, s: ca.s, type: ca.t || 'n', text: '', num: false };
          const inner = cm[2] || '';
          const f = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner);
          if (f) { const fa = attrs(f[1]); cell.f = { type: fa.t || 'normal', ref: fa.ref, si: fa.si, text: xmlText(f[2] || '') }; }
          const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner);
          cell.v = v ? xmlText(v[1]) : '';
          if (cell.type === 's') cell.text = strings[+cell.v] || '';
          else if (cell.type === 'inlineStr') cell.text = stringText(inner);
          else if (cell.type === 'n') {
            cell.num = cell.v !== '';
            const n = Number(cell.v);
            cell.text = cell.num && isFinite(n) && Number.isInteger(n) && Math.abs(n) < 1e21 ? String(n) : cell.v;
            if (cell.num && dates[+cell.s || 0]) cell.date = serialDate(n, d1904);
          } else cell.text = unX(cell.v);
          row.cells.push(cell);
          sheet.cells.push(cell);
        });
        sheet.rows.push(row);
      });
      // A sheet with values that weren't understood must not pass as "nothing found".
      if (!sheet.cells.length && /<(?:\w+:)?v>/.test(sheet.xml)) throw new Error('sheet not understood');
      rels(get, link.target).forEach(function (rel) {
        if (!get(rel.target)) return;
        if (rel.type === 'comments') each(/<comment\b([^>]*)>([\s\S]*?)<\/comment>/g, mainXml(get(rel.target)), function (c) {
          const t = stringText(c[2]);
          if (!/^\[Threaded comment\]/.test(t)) sheet.comments.push({ ref: attrs(c[1]).ref || '', text: t });
        });
        if (rel.type === 'threadedComment') each(/<threadedComment\b([^>]*)>([\s\S]*?)<\/threadedComment>/g, decodeXml(get(rel.target)), function (c) {
          const t = /<text(?:\s[^>]*)?>([\s\S]*?)<\/text>/.exec(c[2]);
          if (t) sheet.comments.push({ ref: attrs(c[1]).ref || '', text: xmlText(t[1]) });
        });
        if (rel.type === 'table') {
          const x = mainXml(get(rel.target));
          const ta = attrs(firstOf(/<table\b[^>]*>/, x));
          const cols = [];
          each(/<tableColumn\b([^>]*)>/g, x, function (c) { cols.push(unX(attrs(c[1]).name || '').toLowerCase()); });
          const range = parseRange(ta.ref);
          if (range) sheet.tables.push({ names: [ta.name, ta.displayName].filter(Boolean).map(function (n) { return n.toLowerCase(); }), range: range, cols: cols });
        }
      });
      addHeadings(sheet.rows.map(function (x) { return x.cells; }));
      // A date of birth stored as a day number is checked as the date it shows.
      sheet.cells.forEach(function (c) {
        if (!c.num || knownPrefix(c.head || c.label || '') !== 'Date of birth: ') return;
        const d = serialDate(Number(c.v), d1904);
        if (d) c.text = two(d.getUTCMonth() + 1) + '/' + two(d.getUTCDate()) + '/' + d.getUTCFullYear();
      });
      sheets.push(sheet);
    });
    if (!sheets.length) throw new Error('no sheets');

    const names = [];
    each(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g, book, function (m) {
      const a = attrs(m[1]);
      names.push({ name: a.name || '', scope: a.localSheetId, hidden: a.hidden, text: xmlText(m[2]) });
    });
    const theme = byType('theme');
    return { sheets: sheets, dropped: dropped, names: names, stylesXml: stylesXml, theme: theme ? decodeXml(theme) : '', d1904: d1904 };
  }

  // What a file holds that Shield can't check.
  function uncheckedIn(files) {
    const has = function (re) { return files.some(function (f) { return re.test(f.name); }); };
    const out = [];
    if (has(/^(?:xl|word)\/media\/./i)) out.push('pictures');
    if (has(/^(?:xl|word)\/(?:charts|chartsheets)\/[^/]+\.xml$/i)) out.push('charts');
    if (has(/vbaProject\.bin$|^xl\/macrosheets\//i)) out.push('macros');
    if (has(/^xl\/pivot/i)) out.push('pivot tables');
    if (files.some(function (f) { return /^xl\/drawings\/drawing[^/]*\.xml$/i.test(f.name) && !f.skipped && /<a:t>[^<]/.test(utf8.decode(f.data)); })) out.push('text boxes');
    if (has(/^xl\/(?:externalLinks|connections\.xml|queryTables|model)/i)) out.push('links to other files or data');
    if (has(/^(?:xl|word)\/(?:embeddings\/.|afchunk)/i)) out.push('files inside it');
    return out;
  }

  // The workbook as text: one line a row, with a heading's words put before a number they explain.
  function bookText(book) {
    return book.sheets.map(function (s) {
      const lines = ['Sheet: ' + s.name];
      s.rows.forEach(function (r) {
        const cells = r.cells.map(function (c) {
          if (!/\S/.test(c.text)) return '';
          const known = knownPrefix(c.head || '') || knownPrefix(c.label || '');
          if (c.date && known !== 'Date of birth: ') return c.date.toISOString().slice(0, 10);
          return (known && (/\d/.test(c.text) || known === 'Password: ') ? known : '') + c.text.replace(/\s+/g, ' ');
        });
        if (cells.some(Boolean)) lines.push(cells.join(' | '));
      });
      s.comments.forEach(function (c) { lines.push('Comment on ' + c.ref + ': ' + c.text.replace(/\s+/g, ' ')); });
      return lines.join('\n');
    }).join('\n\n');
  }

  /* Formulas: which cells each one reads, and whether it can be kept. */

  const FN_UNKNOWN = /\b(?:INDIRECT|OFFSET|CELL|INFO|FORMULATEXT|GETPIVOTDATA|CUBE\w*|EVALUATE|LAMBDA|LET|ANCHORARRAY|CALL|REGISTER\.ID)\s*\(/i;
  const REF_RE = /(?<![\p{L}\p{N}_.$])(?:(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_.]*))!)?(?:(\$?)([A-Z]{1,3})(\$?)(\d+)(?::(\$?)([A-Z]{1,3})(\$?)(\d+))?|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})|(\$?)(\d+):(\$?)(\d+))(?![\p{L}\p{N}_(.!])/gu;
  // -> { deps: [{ sheet, r1, c1, r2, c2, fixed }], unknown, literals: [..], keep }
  function parseFormula(text, here, book) {
    const out = { deps: [], unknown: FN_UNKNOWN.test(text), literals: [], keep: true };
    let s = text.replace(/"((?:[^"]|"")*)"/g, function (m, t) { out.literals.push(t.replace(/""/g, '"')); return ' '; });
    // Table references: Sales[Amount], Sales[[#This Row],[Amount]]. The copy has no tables, so the
    // formula goes and its result stays.
    s = s.replace(/([\p{L}_\\][\p{L}\p{N}_.]*)?\[((?:[^[\]]|\[(?:[^[\]]|'.)*\])*)\]/gu, function (m, name, inner) {
      out.keep = false;
      let hit = null;
      book.sheets.forEach(function (sh, i) { sh.tables.forEach(function (t) { if (name && t.names.indexOf(name.toLowerCase()) !== -1) hit = { t: t, sheet: i }; }); });
      if (!hit) { out.unknown = true; return ' '; }
      const r = hit.t.range;
      const cols = (/^\[/.test(inner) ? inner.match(/\[[^[\]]*\]/g).map(function (c) { return c.slice(1, -1); }) : [inner])
        .filter(function (c) { return c && c[0] !== '#'; }).map(function (c) { return hit.t.cols.indexOf(c.replace(/'(.)/g, '$1').replace(/^@/, '').toLowerCase()); });
      const all = !cols.length || cols.indexOf(-1) !== -1;
      out.deps.push({ sheet: hit.sheet, r1: r.r1, r2: r.r2, c1: all ? r.c1 : r.c1 + Math.min.apply(null, cols), c2: all ? r.c2 : r.c1 + Math.max.apply(null, cols), fixed: [true, true, true, true] });
      return ' ';
    });
    // Sheet1:Sheet3!A1 reads several sheets.
    if (/[\p{L}\p{N}_.]:[\p{L}_][\p{L}\p{N}_.]*!/u.test(s)) out.unknown = true;
    s = s.replace(REF_RE, function (m, q, plain, a1, c1, a2, r1, a3, c2, a4, r2, b1, d1, b2, d2, e1, w1, e2, w2) {
      let sheet = here;
      const name = q !== undefined ? q.replace(/''/g, "'") : plain;
      if (name !== undefined) {
        sheet = book.sheets.findIndex(function (x) { return x.name.toLowerCase() === name.toLowerCase(); });
        if (sheet === -1) { out.unknown = true; return ' '; }
      }
      let d;
      if (c1) d = { r1: +r1, c1: colNumber(c1), r2: r2 ? +r2 : +r1, c2: c2 ? colNumber(c2) : colNumber(c1), fixed: [!!a2, !!a1, r2 ? !!a4 : !!a2, c2 ? !!a3 : !!a1] };
      else if (d1) d = { r1: 1, r2: 1048576, c1: colNumber(d1), c2: colNumber(d2), fixed: [true, !!b1, true, !!b2] };
      else d = { r1: +w1, r2: +w2, c1: 1, c2: 16384, fixed: [!!e1, true, !!e2, true] };
      d.sheet = sheet;
      out.deps.push(d);
      return ' ';
    });
    if (/[!#]/.test(s)) out.unknown = true;
    (s.match(/\d{5,}/g) || []).forEach(function (n) { out.literals.push(n); });
    (s.match(/[\p{L}_\\][\p{L}\p{N}_.\\]*(?!\s*\(|[\p{L}\p{N}_.\\])/gu) || []).forEach(function (w) {
      if (/^(?:TRUE|FALSE|E)$/i.test(w)) return;
      const hits = book.names.filter(function (n) { return n.name.toLowerCase() === w.toLowerCase(); });
      if (!hits.length || !hits.every(function (n) { return n.parsed; })) { out.unknown = true; return; }
      hits.forEach(function (n) {
        if (n.parsed.unknown) out.unknown = true;
        out.deps = out.deps.concat(n.parsed.deps.map(function (d) { return Object.assign({}, d, { fixed: [true, true, true, true] }); }));
        if (!n.kept) out.keep = false;
      });
    });
    if (out.unknown) out.keep = false;
    return out;
  }
  // A shared formula is written once and moved along for the cells after it.
  function shifted(deps, dr, dc) {
    return deps.map(function (d) {
      const v = [d.r1 + (d.fixed[0] ? 0 : dr), d.c1 + (d.fixed[1] ? 0 : dc), d.r2 + (d.fixed[2] ? 0 : dr), d.c2 + (d.fixed[3] ? 0 : dc)];
      return { sheet: d.sheet, r1: Math.min(v[0], v[2]), r2: Math.max(v[0], v[2]), c1: Math.min(v[1], v[3]), c2: Math.max(v[1], v[3]) };
    });
  }

  // Marks every formula cell whose result depends on a hidden cell (cell.taint).
  function spreadTaint(book) {
    const cols = book.sheets.map(function () { return new Map(); });   // column -> { set, list }
    let any = false;
    function add(si, c) {
      let e = cols[si].get(c.col);
      if (!e) { e = { set: new Set(), list: [] }; cols[si].set(c.col, e); }
      e.set.add(c.r);
      any = true;
    }
    function touches(d) {
      const m = cols[d.sheet];
      function inCol(e) {
        if (!e) return false;
        if (d.r1 === d.r2) return e.set.has(d.r1);
        if (d.r2 - d.r1 < 50) { for (let r = d.r1; r <= d.r2; r++) if (e.set.has(r)) return true; return false; }
        let lo = 0, hi = e.list.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (e.list[mid] < d.r1) lo = mid + 1; else hi = mid; }
        return lo < e.list.length && e.list[lo] <= d.r2;
      }
      if (d.c2 - d.c1 < m.size) { for (let c = d.c1; c <= d.c2; c++) if (inCol(m.get(c))) return true; return false; }
      return Array.from(m.keys()).some(function (c) { return c >= d.c1 && c <= d.c2 && inCol(m.get(c)); });
    }
    const open = [];
    book.sheets.forEach(function (s, si) {
      s.cells.forEach(function (c) {
        if (c.now !== c.text) add(si, c);
        if (c.parsed) open.push({ si: si, c: c });
        if (c.parsed && c.parsed.hid) any = true;   // the formula itself holds a detail
      });
    });
    // Names and other sheets can be read before they're worked out here, so go round until nothing
    // changes. A chain too long to follow counts as depending on something hidden.
    let left = open, changed = any, pass = 0;
    while (changed && left.length) {
      changed = false;
      cols.forEach(function (m) { m.forEach(function (e) { e.list = Array.from(e.set).sort(function (a, b) { return a - b; }); }); });
      const force = ++pass > 40;
      left = left.filter(function (x) {
        if (!force && !x.c.parsed.unknown && !x.c.parsed.hid && !x.c.parsed.deps.some(touches)) return true;
        x.c.taint = true;
        add(x.si, x.c);
        changed = true;
        return false;
      });
    }
  }

  function buildSafeBook(book, hide) {
    // 1. Every cell. (First, so that a name found by its column heading is known everywhere after.)
    const cells = [].concat.apply([], chunked(book.sheets.map(function (s) { return s.cells; })));
    const checked = hideCells(cells, hide);
    checked.now.forEach(function (t, i) { cells[i].now = t; });
    hide = checked.hide;

    // 2. Sheet names, then comments. Excel doesn't allow [ ] in them, so [NAME_1] becomes NAME_1.
    const names = hideMany(book.sheets.map(function (s) { return s.name; }), hide);
    const used = {};
    function unique(name) {
      let n = name.replace(/[[\]:\\/?*]/g, '').slice(0, 31).trim() || 'Sheet';
      for (let i = 2; used[n.toLowerCase()]; i++) n = n.replace(/ \(\d+\)$/, '').slice(0, 26) + ' (' + i + ')';
      used[n.toLowerCase()] = true;
      return n;
    }
    book.sheets.forEach(function (s) { s.now = names.get(s.name) === s.name ? s.name : unique(names.get(s.name)); used[s.now.toLowerCase()] = true; });
    const comments = [];
    book.sheets.forEach(function (s) { s.comments.forEach(function (c) { comments.push({ sheet: s.now, ref: c.ref, text: c.text }); }); });
    const saidNow = hideMany(comments.map(function (c) { return c.text; }), hide);

    // 3. Names for ranges, then formulas.
    book.names.forEach(function (n) { n.parsed = null; n.kept = false; });
    const loose = function (s) { return s.replace(/[_.]+/g, ' ').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2'); };
    const nameNow = hideMany(book.names.map(function (n) { return loose(n.name); }), hide);
    book.names.forEach(function (n) {
      if (/^_xlnm\./i.test(n.name) || !n.name) return;
      const p = parseFormula(n.text, 0, book);
      n.parsed = p;
      const lits = p.literals.concat([p.literals.join('')]);
      const litNow = hideMany(lits, hide);
      n.kept = p.keep && !book.dropped && n.scope === undefined && nameNow.get(loose(n.name)) === loose(n.name) && lits.every(function (l) { return litNow.get(l) === l; });
    });
    const literals = [];
    book.sheets.forEach(function (s, si) {
      s.cells.forEach(function (c) {
        if (!c.f || !c.f.text || c.f.type === 'dataTable') return;
        c.own = parseFormula(c.f.text, si, book);
        c.own.literals.forEach(function (l) { literals.push(l); });
        if (c.own.literals.length > 1) literals.push(c.own.literals.join(''));
        if (c.f.type === 'shared' && c.f.si !== undefined) s.shared[c.f.si] = c;
      });
    });
    const litNow = hideMany(literals, hide);
    book.sheets.forEach(function (s) {
      const byPlace = new Map();
      let places = null;
      s.cells.forEach(function (c) {
        if (!c.f) return;
        if (c.own) {
          c.parsed = { deps: shifted(c.own.deps, 0, 0), unknown: c.own.unknown };
          c.keepF = c.own.keep;
          c.own.literals.forEach(function (l) {
            // A number inside a formula can't be swapped for words; text can.
            if (litNow.get(l) !== l && /^\d+$/.test(l)) c.keepF = false;
            if (litNow.get(l) !== l) c.parsed.hid = true;
          });
          const joined = c.own.literals.join('');
          if (c.own.literals.length > 1 && litNow.get(joined) !== joined && c.own.literals.every(function (l) { return litNow.get(l) === l; })) { c.keepF = false; c.parsed.hid = true; }
        } else {
          const from = c.f.type === 'shared' ? s.shared[c.f.si] : null;
          c.parsed = from ? { deps: shifted(from.own.deps, c.r - from.r, c.col - from.col), unknown: from.own.unknown, hid: from.own.literals.some(function (l) { return litNow.get(l) !== l; }) } : { deps: [], unknown: true };
          c.keepF = !!from;
        }
        if ((c.f.type === 'array' || c.f.type === 'dataTable') && c.f.ref) byPlace.set(c, parseRange(c.f.ref));
      });
      // An array formula fills other cells, which hold only results.
      byPlace.forEach(function (range, c) {
        if (!range) return;
        if (!places) { places = new Map(); s.cells.forEach(function (o) { places.set(o.r * 16384 + o.col, o); }); }
        for (let r = range.r1; r <= Math.min(range.r2, range.r1 + MAX_CELLS); r++) {
          for (let k = range.c1; k <= range.c2; k++) {
            const o = places.get(r * 16384 + k);
            if (o && !o.f) { o.parsed = c.parsed; o.from = c; }
          }
        }
      });
    });
    spreadTaint(book);
    book.sheets.forEach(function (s) {
      // A result that was hidden although nothing it reads was: put the placeholder there instead of
      // the formula, or working it out again would bring the detail back.
      s.cells.forEach(function (c) { if (c.now !== c.text && !c.taint) { if (c.f) c.keepF = false; if (c.from) c.from.keepF = false; } });
      // A shared formula stays only if every cell that uses it can.
      const broken = {};
      s.cells.forEach(function (c) { if (c.f && c.f.type === 'shared' && !c.keepF) broken[c.f.si] = true; });
      s.cells.forEach(function (c) { if (c.f && c.f.type === 'shared' && broken[c.f.si]) c.keepF = false; });
    });

    // 4. Write it again.
    const strings = new Map();
    function str(t) { if (!strings.has(t)) strings.set(t, strings.size); return strings.get(t); }
    function rewrite(text) {
      return text.replace(/"((?:[^"]|"")*)"|(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_.]*))!/gu, function (m, lit, q, plain) {
        if (lit !== undefined) { const l = lit.replace(/""/g, '"'); return '"' + (litNow.get(l) || l).replace(/"/g, '""') + '"'; }
        const name = q !== undefined ? q.replace(/''/g, "'") : plain;
        const s = book.sheets.find(function (x) { return x.name.toLowerCase() === name.toLowerCase(); });
        return s && s.now !== s.name ? "'" + s.now.replace(/'/g, "''") + "'!" : m;
      });
    }
    let lostResults = 0, lostFormulas = 0;
    function cellXml(c) {
      const at = ' r="' + colLetters(c.col) + c.r + '"' + (/^\d+$/.test(c.s || '') ? ' s="' + c.s + '"' : '');
      const text = function (t) { return '<c' + at + ' t="s"><v>' + str(t) + '</v></c>'; };
      if (c.now !== c.text && !c.taint) { if (c.f) lostFormulas++; return text(c.now); }
      let f = '';
      if (c.f && c.keepF) {
        const kind = c.f.type === 'shared' || c.f.type === 'array' ? ' t="' + c.f.type + '"' : '';
        f = '<f' + kind + (kind && parseRange(c.f.ref) ? ' ref="' + c.f.ref + '"' : '') + (c.f.type === 'shared' && /^\d+$/.test(c.f.si) ? ' si="' + c.f.si + '"' : '') + '>' + xmlEscape(rewrite(c.f.text)) + '</f>';
      } else if (c.f) lostFormulas++;
      if (c.taint) { lostResults++; return '<c' + at + '>' + f + '</c>'; }
      if (c.v === '' && c.type !== 'inlineStr') return '<c' + at + (f ? '>' + f + '</c>' : '/>');
      if (c.type === 's' || c.type === 'inlineStr') return text(c.text);
      const kind = ['b', 'e', 'str', 'd'].indexOf(c.type) !== -1 ? ' t="' + c.type + '"' : '';
      return '<c' + at + kind + '>' + f + '<v>' + (c.type === 'str' ? toX(c.text) : xmlEscape(c.v)) + '</v></c>';
    }
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const VIEW = { sheetViews: [], sheetView: ['showGridLines', 'showFormulas', 'showZeros', 'rightToLeft', 'zoomScale', 'workbookViewId'], pane: ['xSplit', 'ySplit', 'topLeftCell', 'activePane', 'state'] };
    function sheetXml(s) {
      const x = s.xml;
      const views = firstOf(/<sheetViews\b[\s\S]*?<\/sheetViews>/, x).replace(/<(\/?)([\w:]+)([^>]*?)(\/?)>[^<]*/g, function (m, close, tag, a, self) {
        return VIEW[tag] ? '<' + close + tag + (close ? '' : keep(attrs(a), VIEW[tag])) + self + '>' : '';
      });
      const format = firstOf(/<sheetFormatPr\b[^>]*>/, x);
      const colTags = (firstOf(/<cols\b[\s\S]*?<\/cols>/, x).match(/<col\b[^>]*>/g) || []).map(function (t) { return '<col' + keep(attrs(t), ['min', 'max', 'width', 'style', 'customWidth', 'hidden', 'bestFit', 'outlineLevel', 'collapsed']) + '/>'; });
      const merges = (firstOf(/<mergeCells\b[\s\S]*?<\/mergeCells>/, x).match(/<mergeCell\b[^>]*>/g) || []).map(function (t) { return '<mergeCell' + keep(attrs(t), ['ref']) + '/>'; });
      return HEAD + '<worksheet ' + NS + '>' + views +
        (format ? '<sheetFormatPr' + keep(attrs(format), ['baseColWidth', 'defaultColWidth', 'defaultRowHeight', 'customHeight', 'zeroHeight', 'outlineLevelRow', 'outlineLevelCol']) + '/>' : '') +
        (colTags.length ? '<cols>' + colTags.join('') + '</cols>' : '') +
        '<sheetData>' + s.rows.map(function (r) {
          return '<row r="' + r.r + '"' + keep(r.attrs, ['s', 'customFormat', 'ht', 'hidden', 'customHeight', 'outlineLevel', 'collapsed']) + '>' + r.cells.map(cellXml).join('') + '</row>';
        }).join('') + '</sheetData>' +
        (merges.length ? '<mergeCells count="' + merges.length + '">' + merges.join('') + '</mergeCells>' : '') + '</worksheet>';
    }
    const sheets = book.sheets.map(function (s) { return { name: s.now, state: s.state, xml: sheetXml(s) }; });
    if (comments.length) {
      const line = function (r, list) { return '<row r="' + r + '">' + list.map(function (t, i) { return '<c r="' + colLetters(i + 1) + r + '" t="s"><v>' + str(t) + '</v></c>'; }).join('') + '</row>'; };
      sheets.push({ name: unique('Comments'), xml: HEAD + '<worksheet ' + NS + '><sheetData>' + line(1, ['Sheet', 'Cell', 'Comment']) +
        comments.map(function (c, i) { return line(i + 2, [c.sheet, c.ref, saidNow.get(c.text)]); }).join('') + '</sheetData></worksheet>' });
    }

    // Number formats can hold words of their own ("Project Falcon" 0). Style and theme names go.
    let styles = '';
    if (book.stylesXml) {
      styles = book.stylesXml.replace(/<extLst\b[\s\S]*?<\/extLst>/g, '').replace(/<cellStyles\b[\s\S]*?<\/cellStyles>/g, '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>').replace(/<tableStyles\b[\s\S]*?(?:\/>|<\/tableStyles>)/g, '')
        .replace(/(\sformatCode=)(?:"([^"]*)"|'([^']*)')/g, function (m, a, d, q) {
          const code = xmlText(d !== undefined ? d : q);
          return /"[^"]{4,}"/.test(code) && code.match(/"[^"]{4,}"/g).some(function (w) { return hide(w.slice(1, -1)) !== w.slice(1, -1); }) ? a + '"General"' : m;
        });
      // The parts of the file that used a prefix lost it, so the main name must be the plain one.
      if (!/<styleSheet[^>]*\sxmlns=/.test(styles)) styles = styles.replace(/<styleSheet\b/, '<styleSheet ' + NS);
    }
    const theme = book.theme && !/r:(?:embed|link|id)=/.test(book.theme)
      ? book.theme.replace(/(<(?:\w+:)?(?:theme|clrScheme|fontScheme|fmtScheme)\b[^>]*?\sname=)"[^"]*"/g, '$1"Office"').replace(/<((?:\w+:)?(?:extLst|custClrLst|objectDefaults))\b[\s\S]*?<\/\1>/g, '') : '';

    const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const PKG = 'http://schemas.openxmlformats.org/package/2006/';
    const CT = 'application/vnd.openxmlformats-officedocument.';
    const kept = book.names.filter(function (n) { return n.kept; });
    const parts = sheets.map(function (s, i) { return { path: 'worksheets/sheet' + (i + 1) + '.xml', type: 'worksheet', ct: CT + 'spreadsheetml.worksheet+xml', xml: s.xml }; });
    if (styles) parts.push({ path: 'styles.xml', type: 'styles', ct: CT + 'spreadsheetml.styles+xml', xml: styles });
    if (theme) parts.push({ path: 'theme/theme1.xml', type: 'theme', ct: CT + 'theme+xml', xml: theme });
    parts.push({ path: 'sharedStrings.xml', type: 'sharedStrings', ct: CT + 'spreadsheetml.sharedStrings+xml',
      xml: HEAD + '<sst ' + NS + '>' + Array.from(strings.keys()).map(function (t) { return '<si><t xml:space="preserve">' + toX(t) + '</t></si>'; }).join('') + '</sst>' });
    const files = [
      { name: '[Content_Types].xml', xml: HEAD + '<Types xmlns="' + PKG + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + CT + 'spreadsheetml.sheet.main+xml"/>' +
        parts.map(function (p) { return '<Override PartName="/xl/' + p.path + '" ContentType="' + p.ct + '"/>'; }).join('') + '</Types>' },
      { name: '_rels/.rels', xml: HEAD + '<Relationships xmlns="' + PKG + 'relationships"><Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', xml: HEAD + '<workbook ' + NS + ' xmlns:r="' + REL + '"><workbookPr' + (book.d1904 ? ' date1904="1"' : '') + '/><bookViews><workbookView/></bookViews><sheets>' +
        sheets.map(function (s, i) { return '<sheet name="' + attrText(s.name) + '" sheetId="' + (i + 1) + '"' + (s.state === 'hidden' || s.state === 'veryHidden' ? ' state="' + s.state + '"' : '') + ' r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets>' +
        (kept.length ? '<definedNames>' + kept.map(function (n) { return '<definedName name="' + attrText(n.name) + '">' + xmlEscape(rewrite(n.text)) + '</definedName>'; }).join('') + '</definedNames>' : '') +
        '<calcPr calcId="0" fullCalcOnLoad="1"/></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', xml: HEAD + '<Relationships xmlns="' + PKG + 'relationships">' + parts.map(function (p, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/' + p.type + '" Target="' + p.path + '"/>'; }).join('') + '</Relationships>' },
    ].concat(parts.map(function (p) { return { name: 'xl/' + p.path, xml: p.xml }; }));
    return { files: files.map(function (f) { return { name: f.name, data: enc.encode(f.xml) }; }), lostResults: lostResults, lostFormulas: lostFormulas, comments: comments.length };
  }
  function listWords(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }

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
    if (kind === 'text') return Promise.resolve({ kind: kind, text: textOf(bytes, name), scanned: false, unchecked: ext(name) === 'eml' && emailText(bytes).attached ? ['attachments inside it'] : [] });
    if (kind === 'docx') return unzip(bytes).then(function (files) { return { kind: kind, text: docxText(files), scanned: false, unchecked: uncheckedIn(files) }; });
    if (kind === 'xlsx') return unzip(bytes, isSheetPart).then(function (files) {
      return { kind: kind, text: bookText(parseBook(files)), scanned: false, unchecked: uncheckedIn(files) };
    });
    if (kind === 'pdf') return pdfText(bytes, getPdfjs).then(function (r) {
      // Fewer than about 20 letters a page: a scanned PDF (a picture of text), which can't be read.
      return { kind: kind, text: r.text, scanned: r.text.replace(/\s/g, '').length < 20 * Math.max(1, r.pages), unchecked: [] };
    });
    return Promise.resolve({ kind: null, text: '', scanned: false, unchecked: [] });
  }

  // "Odette Marlow lease.docx" -> "NAME_1 lease.docx". Underscores and dashes count as spaces, or no name would be seen.
  function hideName(name, hide) {
    const e = /\.[^.]+$/.exec(String(name)) || [''];
    const base = String(name || 'file').slice(0, String(name || 'file').length - e[0].length);
    const plain = base.replace(/_+/g, ' ');
    const found = [base, plain, plain.replace(/(?<=[\p{L}\p{N}])-(?=[\p{L}\p{N}])/gu, ' ')].map(function (t) { return [t, hide(t)]; }).find(function (x) { return x[0] !== x[1]; });
    if (!found) return String(name);
    return (found[1].replace(/\[([A-Z_]+_\d+)\]/g, '$1').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() || 'File') + e[0];
  }
  function safeName(name, newExt, hide) {
    const base = hideName(name || 'file', hide).replace(/\.[^.]+$/, '');
    return base + ' (safe copy).' + (newExt || ext(name) || 'txt');
  }

  function safeCopy(bytes, name, hide, getPdfjs) {
    const kind = kindOf(name);
    if (kind === 'text') {
      const codes = new Map(), text = textOf(bytes, name, codes), e = ext(name);
      if (e === 'eml') return Promise.resolve({ kind: kind, name: safeName(name, 'txt', hide), bytes: enc.encode(hide(text)), note: 'The safe copy of an email is a text file' + (emailText(bytes).attached ? ', without the files attached to it.' : '.') });
      if (e === 'rtf') return Promise.resolve({ kind: kind, name: safeName(name, '', hide), bytes: enc.encode(encodeRtf(hide(text), codes)), note: '' });
      return Promise.resolve({ kind: kind, name: safeName(name, '', hide), bytes: encodeText(isTable(name) ? hideCsv(text, name, hide) : hide(text), bytes), note: '' });
    }
    if (kind === 'pdf') {
      return pdfText(bytes, getPdfjs).then(function (r) {
        return { kind: kind, name: safeName(name, 'txt', hide), bytes: enc.encode(hide(r.text)), note: 'The safe copy of a PDF is a text file: its layout isn’t kept.' };
      });
    }
    if (kind === 'xlsx') {
      return unzip(bytes, isSheetPart).then(function (files) {
        const left = uncheckedIn(files);
        const r = buildSafeBook(parseBook(files), hide);
        return pack(r.files).then(function (out) {
          return { kind: kind, name: safeName(name, 'xlsx', hide), bytes: out, note: [
            left.length ? 'The copy leaves out what Shield can’t check: ' + listWords(left) + '.' : '',
            r.comments ? 'Comments are on a new last sheet.' : '',
            r.lostResults ? r.lostResults + (r.lostResults === 1 ? ' formula result was' : ' formula results were') + ' left out because a hidden detail could be worked out from ' + (r.lostResults === 1 ? 'it' : 'them') + '. Excel works out most of them again when you open and save the copy.' : '',
          ].filter(Boolean).join(' ') };
        });
      });
    }
    if (kind === 'docx') {
      return unzip(bytes).then(function (files) {
        // Everything the whole text gives away, so that it can be swapped wherever it is.
        const whole = docxText(files);
        const details = hide.all ? hide.all(whole) : [];
        // A name in a table is only found with its heading, so tables are read once before the rest.
        const note = function (kind, value, placeholder) { details.push({ kind: kind, value: value, placeholder: placeholder }); return placeholder; };
        const first = function (t) { return hide(t); };
        if (hide.as) first.as = function (kind, value) { return note(kind, value, hide.as(kind, value)); };
        if (hide.asHealth) first.asHealth = function (value) { return note('HEALTH', value, hide.asHealth(value)); };
        files.forEach(function (f) { if (WORD_PARTS.test(f.name)) hideInXml(utf8.decode(f.data), first, function (t) { return t; }); });
        const everywhere = swapper(details);
        const people = new Map();
        const want = [];
        let merged = 0;
        const out = files.filter(function (f) { return !DROP.test(f.name); }).map(function (f) {
          const give = function (xml) { return { name: f.name, data: enc.encode(xml) }; };
          if (f.name === '[Content_Types].xml') return give(cleanTypes(utf8.decode(f.data)));
          if (/\.rels$/.test(f.name)) return give(hideLinks(cleanRels(utf8.decode(f.data), f.name), function (t) { return everywhere(hide(t)); }));
          if (/^docProps\/[^/]+\.xml$/.test(f.name)) return give(clearProps(utf8.decode(f.data)));
          if (f.name === 'word/people.xml') return give(utf8.decode(f.data).replace(/(<w15:people\b[^>]*?)\/?>[\s\S]*$/, '$1/>'));
          if (/^word\/(?:glossary\/)?settings\.xml$/.test(f.name)) return give(cleanSettings(utf8.decode(f.data)));
          if (!WORD_PARTS.test(f.name)) return f;
          const r = hideInXml(utf8.decode(f.data), hide, everywhere);
          merged += r.merged;
          want.push(r.want.join('\n'));
          return give(cleanMarkup(r.xml, function (t) { return everywhere(hide(t)); }, people));
        });
        const text = want.join('\n\n');
        const left = uncheckedIn(out);
        // Check the result: reading it back must give the hidden text, and no part may still hold a detail or
        // the name of somebody who worked on it. If not, fall back to text.
        return unzip(zip(out)).then(function (again) {
          if (docxText(again) !== text || leftIn(again, details.map(function (d) { return d.value; }).concat(Array.from(people.keys()).filter(function (n) { return !/^(?:author|user|admin\w*|microsoft office user|windows user)$/i.test(n.trim()); })))) throw new Error('mismatch');
          return { kind: kind, name: safeName(name, '', hide), bytes: zip(out), note: [
            merged ? merged + (merged === 1 ? ' paragraph' : ' paragraphs') + ' lost some formatting, where a detail was split across pieces of text.' : '',
            people.size ? 'The names of people who commented or made changes were taken out.' : '',
            left.length ? 'Still in the copy, and not checked: ' + listWords(left) + '.' : '',
          ].filter(Boolean).join(' ') };
        }).catch(function () {
          return { kind: kind, name: safeName(name, 'txt', hide), bytes: enc.encode(everywhere(text)), note: 'This Word file couldn’t be changed cleanly, so the safe copy is a text file without its formatting.' };
        });
      });
    }
    return Promise.reject(new Error('This kind of file can’t be read.'));
  }

  const API = { kindOf: kindOf, whyNot: whyNot, isTable: isTable, read: read, safeCopy: safeCopy, hideName: hideName, unzip: unzip, zip: zip, pack: pack, TEXT_EXT: TEXT_EXT };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.ROSE_FILES = API;
})(typeof window !== 'undefined' ? window : globalThis);
