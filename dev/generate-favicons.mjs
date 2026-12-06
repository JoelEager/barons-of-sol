import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "frontend", "public");
const svgPath = path.join(publicDir, "favicon.svg");
const svg = fs.readFileSync(svgPath);

const sizes = [
  ["favicon-16.png", 16],
  ["favicon-32.png", 32],
  ["apple-touch-icon.png", 180],
];

for (const [name, size] of sizes) {
  await sharp(svg).resize(size, size).png().toFile(path.join(publicDir, name));
}

await sharp(svg).resize(32, 32).png().toFile(path.join(publicDir, "favicon.ico"));

console.log("Wrote favicon PNG/ICO files to", publicDir);