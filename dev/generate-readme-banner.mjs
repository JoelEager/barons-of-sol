/**
 * Builds banner.svg (+ PNG) at the repo root for the README.
 * Run from repo root: node dev/generate-readme-banner.mjs
 * Or: npm run readme-banner
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";
import sharp from "sharp";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frontendRoot = path.join(repoRoot, "frontend");
const outputDir = repoRoot;
const fontPath = path.join(
  frontendRoot,
  "node_modules/@fontsource/orbitron/files/orbitron-latin-700-normal.woff",
);

/** Shared marker art: ship colors and icon paths live in frontend/src/board/markerArt.json. */
const markerArt = JSON.parse(
  fs.readFileSync(path.join(frontendRoot, "src/board/markerArt.json"), "utf8"),
);

/** Matches --bos-chrome in frontend/src/theme.css */
const CHROME_GRADIENT = {
  angleDeg: 135,
  stops: [
    { offset: 0, color: "#ffd27a" },
    { offset: 0.45, color: "#ff6b2e" },
    { offset: 1, color: "#c93bff" },
  ],
};

/** Matches .bos-display letter-spacing (em) */
const DISPLAY_LETTER_SPACING_EM = 0.04;

const PLAYER_COLORS = markerArt.playerShipColors;

const ROCKET_PATH = markerArt.rocketPath;
const FUEL_DEPOT_PATH = markerArt.fuelDepotPath;
const DONUT = markerArt.donutPath;
const WELL_BAR = markerArt.wellBarPath;
const ICONS = {
  station: markerArt.locationIcons.station,
  dock: markerArt.locationIcons.dock,
  lab: markerArt.locationIcons.lab,
  space: DONUT,
  well: `${DONUT} ${WELL_BAR}`,
};

const WIDTH = 1280;
const HEIGHT = 320;
const PANEL_INSET = 14;
const PANEL_RX = 18;

function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function buildTitlePaths(font, text, fontSize, letterSpacingPx) {
  const paths = [];
  let x = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const char of text) {
    if (char !== " ") {
      const glyph = font.getPath(char, x, 0, fontSize);
      paths.push({ char, data: glyph.toPathData(2), x });
      const b = glyph.getBoundingBox();
      minX = Math.min(minX, b.x1);
      minY = Math.min(minY, b.y1);
      maxX = Math.max(maxX, b.x2);
      maxY = Math.max(maxY, b.y2);
    }
    x += font.getAdvanceWidth(char, fontSize) + letterSpacingPx;
  }
  if (minX === Infinity) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }

  return {
    paths,
    width: maxX - minX,
    height: maxY - minY,
    minX,
    minY,
    maxY,
  };
}

function rocketG(fill, cx, cy, scale, rotateDeg) {
  return `
    <g transform="translate(${cx} ${cy}) rotate(${rotateDeg}) scale(${scale})">
      <path d="${ROCKET_PATH}" fill="${fill}" stroke="${fill}" stroke-width="1.4" opacity="0.35"/>
      <path d="${ROCKET_PATH}" fill="${fill}" stroke="#05070f" stroke-width="1.15" stroke-linejoin="round" paint-order="stroke fill"/>
      <circle cx="0" cy="-1.2" r="1.7" fill="#06101c" stroke="#f8f9fa" stroke-width="0.45"/>
    </g>`;
}

function planet(cx, cy, r, fill, ownerColor) {
  let rings = "";
  if (ownerColor) {
    rings += `<circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="none" stroke="${ownerColor}" stroke-width="2.8" opacity="0.95"/>`;
  }
  return `${rings}
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#1a1f36" stroke-width="1.4"/>
    <circle cx="${cx - r * 0.28}" cy="${cy - r * 0.32}" r="${r * 0.22}" fill="#ffffff" opacity="0.12"/>`;
}

function fuelDepot(cx, cy, scale) {
  return `<g transform="translate(${cx} ${cy}) scale(${scale})">
    <path d="${FUEL_DEPOT_PATH}" fill="#f4f7ff" stroke="#05070f" stroke-width="0.9" stroke-linejoin="round" paint-order="stroke fill"/>
  </g>`;
}

function icon(kind, cx, cy, scale, fill) {
  const d = ICONS[kind];
  return `<g transform="translate(${cx} ${cy}) scale(${scale})">
    <path d="${d}" fill="${fill}" fill-rule="nonzero" stroke="#05070f" stroke-width="0.8" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill"/>
  </g>`;
}

function orbitPath(d, opacity = 0.85) {
  return `
    <path d="${d}" fill="none" stroke="#3cf2ff" stroke-width="2.2" stroke-linecap="round" opacity="${opacity * 0.35}"
      filter="url(#orbit-glow)"/>
    <path d="${d}" fill="none" stroke="#5c8fd6" stroke-width="1.55" stroke-linecap="round" opacity="${opacity}"/>`;
}

function stars(count, seed = 7) {
  let s = seed;
  const rand = () => {
    s = (s * 16807 + 0) % 2147483647;
    return s / 2147483647;
  };
  const inner = { x: PANEL_INSET, y: PANEL_INSET, w: WIDTH - 2 * PANEL_INSET, h: HEIGHT - 2 * PANEL_INSET };
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = inner.x + rand() * inner.w;
    const y = inner.y + rand() * inner.h;
    const r = 0.35 + rand() * 1.1;
    const o = 0.15 + rand() * 0.55;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="#e8ecf4" opacity="${o.toFixed(2)}"/>`;
  }
  return out;
}

function sceneLayer() {
  const o1 = orbitPath(
    "M 95 248 C 200 120, 380 60, 520 130 C 660 200, 720 90, 890 75",
  );
  const o2 = orbitPath(
    "M 180 270 C 320 210, 480 230, 620 165 C 760 100, 920 140, 1185 95",
    0.7,
  );
  const o3 = orbitPath(
    "M 40 170 C 160 80, 340 40, 500 88 C 660 136, 820 55, 1100 48",
    0.55,
  );

  return `
    ${stars(140)}
  <g opacity="0.92">
    ${o1}
    ${o2}
    ${o3}
  </g>
  ${planet(248, 198, 22, "#339af0", null)}
  ${planet(420, 228, 14, "#2f9e44", PLAYER_COLORS.bea)}
  ${fuelDepot(420, 214, 1.4)}
  ${planet(720, 186, 18, "#f59f00", PLAYER_COLORS.dee)}
  ${planet(980, 210, 12, "#8d7355", PLAYER_COLORS.ada)}
  ${planet(858, 150, 9, "#868e96", null)}
  ${icon("station", 168, 118, 1.35, markerArt.locationIconFills.station)}
  ${icon("dock", 640, 252, 1.35, markerArt.locationIconFills.dock)}
  ${icon("lab", 1080, 178, 1.35, markerArt.locationIconFills.lab)}
  <circle cx="112" cy="248" r="16" fill="#ffd43b" stroke="#1a1f36" stroke-width="1.2"/>
  <circle cx="112" cy="248" r="22" fill="none" stroke="#fd7e14" stroke-width="2.2" opacity="0.75"/>
  ${rocketG(PLAYER_COLORS.ada, 520, 248, 1.55, -18)}
  ${rocketG(PLAYER_COLORS.bea, 300, 168, 1.45, 24)}
  ${rocketG(PLAYER_COLORS.cy, 780, 238, 1.4, -8)}
  ${rocketG(PLAYER_COLORS.dee, 1040, 128, 1.35, 32)}
  `;
}

async function main() {
  const font = opentype.parse(fs.readFileSync(fontPath));
  const titleText = "BARONS OF SOL";
  const fontSize = 58;
  const letterSpacingPx = fontSize * DISPLAY_LETTER_SPACING_EM;
  const title = buildTitlePaths(font, titleText, fontSize, letterSpacingPx);

  const titleCenterX = WIDTH / 2;
  const titleBaselineY = 118;
  const offsetX = titleCenterX - (title.minX + title.width / 2);
  const offsetY = titleBaselineY;

  const combinedTitleD = title.paths.map((p) => p.data).join(" ");
  const gx1 = offsetX + title.minX;
  const gy1 = offsetY + title.minY;
  const gx2 = gx1 + title.width;
  const gy2 = gy1 + title.height;
  const titlePathEl = `<path d="${escapeXml(combinedTitleD)}" fill="url(#title-chrome)" transform="translate(${offsetX.toFixed(2)} ${offsetY.toFixed(2)})"/>`;

  const panelW = WIDTH - 2 * PANEL_INSET;
  const panelH = HEIGHT - 2 * PANEL_INSET;

  const svgFinal = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="Barons of Sol">
  <defs>
    <linearGradient id="title-chrome" gradientUnits="userSpaceOnUse" x1="${gx1.toFixed(2)}" y1="${gy1.toFixed(2)}" x2="${gx2.toFixed(2)}" y2="${gy2.toFixed(2)}">
      <stop offset="0%" stop-color="${CHROME_GRADIENT.stops[0].color}"/>
      <stop offset="45%" stop-color="${CHROME_GRADIENT.stops[1].color}"/>
      <stop offset="100%" stop-color="${CHROME_GRADIENT.stops[2].color}"/>
    </linearGradient>
    <linearGradient id="title-fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#080e1c" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#080e1c" stop-opacity="0"/>
    </linearGradient>
    <filter id="orbit-glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="3" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="title-shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#060a14" flood-opacity="0.65"/>
    </filter>
    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#ffffff" opacity="0.018"/>
    </pattern>
    <clipPath id="panel-clip">
      <rect x="${PANEL_INSET}" y="${PANEL_INSET}" width="${panelW}" height="${panelH}" rx="${PANEL_RX}"/>
    </clipPath>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#060a14"/>
  <rect x="${PANEL_INSET}" y="${PANEL_INSET}" width="${panelW}" height="${panelH}" rx="${PANEL_RX}" fill="#080e1c"/>
  <rect x="${PANEL_INSET}" y="${PANEL_INSET}" width="${panelW}" height="${panelH}" rx="${PANEL_RX}" fill="url(#scanlines)" opacity="0.45" pointer-events="none"/>
  <rect x="${PANEL_INSET}" y="${PANEL_INSET}" width="${panelW}" height="${panelH}" rx="${PANEL_RX}" fill="none" stroke="rgba(60,242,255,0.38)" stroke-width="1.5"/>
  <g clip-path="url(#panel-clip)">
    ${sceneLayer()}
    <rect x="${PANEL_INSET}" y="${PANEL_INSET}" width="${panelW}" height="132" fill="url(#title-fade)" opacity="0.55"/>
    <g filter="url(#title-shadow)">
    ${titlePathEl}
    </g>
  </g>
</svg>
`;

  const svgOut = path.join(outputDir, "banner.svg");
  const pngOut = path.join(outputDir, "banner.png");
  fs.writeFileSync(svgOut, svgFinal, "utf8");
  await sharp(Buffer.from(svgFinal)).resize(WIDTH, HEIGHT).png().toFile(pngOut);

  console.log("Wrote", svgOut);
  console.log("Wrote", pngOut);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});