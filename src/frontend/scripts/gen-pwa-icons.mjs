/**
 * Makes every icon from the ribbon W:
 *   public/favicon.svg         rounded, for browser tabs
 *   scripts/icon-app.svg       square, for home screens (phones round it)
 *   scripts/icon-maskable.svg  smaller W, as Android may crop to a circle
 * Run: node scripts/gen-pwa-icons.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const TAB = "./public/favicon.svg";
const APP = "./scripts/icon-app.svg";
const MASKABLE = "./scripts/icon-maskable.svg";

mkdirSync("./public/icons", { recursive: true });

const png = (src, size) =>
  sharp(src, { density: 300 }).resize(size, size).png();

for (const s of [72, 96, 128, 144, 152, 192, 384, 512]) {
  await png(APP, s).toFile(`./public/icons/pwa-${s}x${s}.png`);
}
await png(MASKABLE, 512).toFile("./public/icons/pwa-maskable-512x512.png");
await png(APP, 512).toFile("./public/BudgetWise-Logo.png");
await png(APP, 180).toFile("./public/apple-touch-icon.png");

// Minimal multi-frame ICO writer - embeds PNG-format frames, which every
// modern browser/OS supports directly (no legacy BMP DIB encoding needed).
function buildIco(pngBuffers, iconSizes) {
  const count = pngBuffers.length;
  let offset = 6 + 16 * count;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirEntries = pngBuffers.map((buf, i) => {
    const size = iconSizes[i];
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buf.length;
    return entry;
  });
  return Buffer.concat([header, ...dirEntries, ...pngBuffers]);
}

const icoSizes = [16, 32, 48];
const icoBuffers = await Promise.all(
  icoSizes.map((s) => png(TAB, s).toBuffer()),
);
writeFileSync("./public/favicon.ico", buildIco(icoBuffers, icoSizes));
console.log("Icons written to public/");
