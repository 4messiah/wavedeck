// Writes app-icon.png (1024x1024): dark rounded square with orange waveform bars.
// `tauri icon app-icon.png` then turns it into every size Windows needs.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const S = 1024;
const px = Buffer.alloc(S * S * 4);
const set = (x, y, [r, g, b, a]) => {
  const i = (y * S + x) * 4;
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
};

const bg = [20, 20, 24, 255];
const accent = [255, 85, 0, 255];
const radius = 220;
const inRounded = (x, y) => {
  const cx = Math.min(Math.max(x, radius), S - 1 - radius);
  const cy = Math.min(Math.max(y, radius), S - 1 - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
};

for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) set(x, y, inRounded(x, y) ? bg : [0, 0, 0, 0]);

const heights = [0.18, 0.32, 0.5, 0.72, 0.58, 0.86, 0.64, 0.44, 0.7, 0.4, 0.26, 0.16];
const barW = 44, gap = 22;
const total = heights.length * barW + (heights.length - 1) * gap;
const left = Math.round((S - total) / 2);
heights.forEach((h, i) => {
  const bh = Math.round(h * 560);
  const x0 = left + i * (barW + gap);
  const y0 = Math.round((S - bh) / 2);
  for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + barW; x++) set(x, y, accent);
});

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) px.copy(raw, y * (S * 4 + 1) + 1, y * S * 4, (y + 1) * S * 4);

writeFileSync("app-icon.png", Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw)),
  chunk("IEND", Buffer.alloc(0)),
]));
console.log("Wrote app-icon.png");
