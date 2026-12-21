// Draws the R.O.S.E. icon (the website's olive tile with a white "R", site/favicon.svg) as a
// 512 x 512 PNG, with no image library: simple shapes, 4 x 4 samples per pixel, then PNG encoding.
// Usage: node tools/make-icon.mjs icon.png
import fs from 'node:fs';
import zlib from 'node:zlib';

const SIZE = 512, U = SIZE / 32;           // drawn in the favicon's 32-unit space
const BG = [0x5c, 0x6b, 0x54], FG = [255, 255, 255];

function inRoundRect(x, y) {               // 0..32 tile, corner radius 7
  const r = 7, cx = Math.min(Math.max(x, r), 32 - r), cy = Math.min(Math.max(y, r), 32 - r);
  return x >= 0 && y >= 0 && x <= 32 && y <= 32 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function nearSegment(x, y, ax, ay, bx, by, half) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= half * half;
}
function inR(x, y) {
  const top = 9.6, mid = 17.4, base = 22.5, left = 11.0, stem = 2.5, bar = 2.3, bx = 16.2;
  if (x >= left && x <= left + stem && y >= top && y <= base) return true;                       // stem
  if (x >= left && x <= bx && ((y >= top && y <= top + bar) || (y >= mid - bar && y <= mid))) return true; // top and middle bars
  const cy = (top + mid) / 2, ro = (mid - top) / 2, ri = ro - bar;                                 // bowl
  const d2 = (x - bx) ** 2 + (y - cy) ** 2;
  if (x >= bx && d2 <= ro * ro && d2 >= ri * ri) return true;
  return nearSegment(x, y, 15.0, mid - 0.6, 20.0, base - 0.9, 1.3) && y <= base;                   // leg
}

const px = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let j = 0; j < SIZE; j++) {
  px[j * (SIZE * 4 + 1)] = 0;                                                                      // PNG filter: none
  for (let i = 0; i < SIZE; i++) {
    let bg = 0, fg = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const x = (i + (sx + 0.5) / 4) / U, y = (j + (sy + 0.5) / 4) / U;
      if (inRoundRect(x, y)) { if (inR(x, y)) fg++; else bg++; }
    }
    const a = (bg + fg) / 16, o = j * (SIZE * 4 + 1) + 1 + i * 4;
    for (let c = 0; c < 3; c++) px[o + c] = bg + fg ? Math.round((BG[c] * bg + FG[c] * fg) / (bg + fg)) : 0;
    px[o + 3] = Math.round(a * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(px, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(process.argv[2] || 'icon.png', png);
console.log('wrote', process.argv[2] || 'icon.png', png.length, 'bytes');
