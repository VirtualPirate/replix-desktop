// Writes build/icon.png (1024x1024 RGBA, the app icon) from the logo drawn as an inline SVG with `sharp`:
// a dark rounded tile (824 px at offset 100, rx 11/48) with the light Replix mark. Run from the repo root:
//   node scripts/make-icon.mjs
import sharp from "sharp";

const k = 824 / 48;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<g transform="translate(100 100) scale(${k})"><rect width="48" height="48" rx="11" fill="#171718"/>
<g transform="translate(3.6 3.6) scale(.85)" fill="#f2f2f2">
<path opacity=".4" d="M9 3H27A6 6 0 0 1 33 9H15A6 6 0 0 0 9 15V30A6 6 0 0 1 3 24V9A6 6 0 0 1 9 3Z"/>
<path fill-rule="evenodd" d="M15 9H33A6 6 0 0 1 39 15V21A6 6 0 0 1 33 27L45 45H36L24 27H18V36H15A6 6 0 0 1 9 30V15A6 6 0 0 1 15 9ZM18 15H27A3 3 0 0 1 27 21H18Z"/>
</g></g></svg>`;
await sharp(Buffer.from(svg)).png().toFile("build/icon.png");
