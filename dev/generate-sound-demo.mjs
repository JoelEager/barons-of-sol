import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "frontend", "public", "sound-demo");
const audioDir = path.join(outDir, "audio");
const baseUrl = "https://raw.githubusercontent.com/wyzowl/sfx-kit/main";

const actions = [
  {
    group: "Interface",
    key: "ui-hover",
    title: "Hover / focus",
    note: "Very quiet feedback when the pointer moves over a control.",
    sounds: [
      "click-hover-soft",
      "click-hover-medium",
      "click-hover-firm",
      "digital-blip-subtle",
      "data-tick",
    ],
  },
  {
    group: "Interface",
    key: "ui-click",
    title: "Button click / confirm",
    note: "Primary buttons, menu choices, and confirming an action.",
    sounds: [
      "click-button-soft",
      "click-button-medium",
      "click-button-firm",
      "click-tap-medium",
      "click-tap-firm",
      "click-latch-medium",
      "digital-blip-clear",
    ],
  },
  {
    group: "Interface",
    key: "ui-error",
    title: "Blocked action / error",
    note: "Invalid actions, unavailable buttons, and API errors.",
    sounds: [
      "notification-error-soft",
      "notification-error-clear",
      "digital-denied",
      "notification-failure-minor",
      "notification-failure-low",
      "notification-failure-knock",
    ],
  },
  {
    group: "Interface",
    key: "turn-notification",
    title: "Turn notification",
    note: "Alert the player that their turn has started.",
    sounds: [
      "notification-attention-soft",
      "notification-attention-clear",
      "notification-message-in-soft",
      "notification-message-in-clear",
      "tone-ding-mid",
      "tone-ding-high",
    ],
  },
  {
    group: "Movement",
    key: "dice-roll",
    title: "Dice roll",
    note: "The kit has no literal dice foley, so compare mechanical and abstract rolls.",
    sounds: [
      "mechanical-ratchet-light",
      "mechanical-ratchet-heavy",
      "move-spin",
      "move-bounce",
      "money-coin-spin",
      "data-countup-short",
    ],
  },
  {
    group: "Movement",
    key: "ship-move",
    title: "Ship movement",
    note: "Played while the ship travels around the orrery.",
    sounds: [
      "whoosh-fast-soft",
      "whoosh-fast-medium",
      "whoosh-fast-hard",
      "whoosh-medium-soft",
      "whoosh-medium-medium",
      "swish-soft",
      "swish-medium",
      "zip-out-medium",
    ],
  },
  {
    group: "Movement",
    key: "ship-land",
    title: "Ship landing / arrival",
    note: "The end of movement, ideally distinct from ordinary UI clicks.",
    sounds: [
      "zip-in-soft",
      "zip-in-medium",
      "zip-in-hard",
      "pop-small-in",
      "pop-medium-in",
      "pop-large-in",
      "impact-light-soft",
      "impact-light-firm",
    ],
  },
  {
    group: "Economy",
    key: "purchase",
    title: "Buy deed / successful purchase",
    note: "A rewarding but compact transaction sound.",
    sounds: [
      "money-register",
      "money-card-tap",
      "money-coin-drop",
      "notification-success-chime",
      "notification-success-soft",
      "notification-success-pluck",
    ],
  },
  {
    group: "Economy",
    key: "credits-in",
    title: "Credits received",
    note: "Rent received, station bonuses, and other income.",
    sounds: [
      "money-coins-pour",
      "money-coin-stack",
      "money-coin-drop",
      "data-countup-short",
      "data-countup-medium",
      "notification-success-ding-ding",
    ],
  },
  {
    group: "Economy",
    key: "credits-out",
    title: "Credits paid",
    note: "Rent, fuel, stations, and other payments when the local player pays.",
    sounds: [
      "money-coins-pour",
      "money-notes",
      "money-coin-stack",
      "data-decrease-short",
      "data-decrease-medium",
      "notification-failure-low",
    ],
  },
  {
    group: "Economy",
    key: "refuel",
    title: "Refuel",
    note: "Fusion Pellets flowing into the tank.",
    sounds: [
      "transform-fill",
      "transform-inflate",
      "digital-power-up",
      "data-progress-short",
      "data-progress-long",
      "digital-process-subtle",
    ],
  },
  {
    group: "Economy",
    key: "station-place",
    title: "Place Fuel Depot",
    note: "Construction or locking a station into place.",
    sounds: [
      "mechanical-latch-light",
      "mechanical-latch-heavy",
      "mechanical-switch-light",
      "mechanical-switch-heavy",
      "impact-medium-soft",
      "impact-medium-firm",
      "pop-medium-in",
      "pop-large-in",
    ],
  },
  {
    group: "Solar Flare",
    key: "flare-card",
    title: "Solar Flare card draw",
    note: "Drawing and revealing the flare card.",
    sounds: [
      "foley-card-slide",
      "foley-card-touch",
      "swipe-medium-soft",
      "swipe-medium-firm",
      "appear-flip-quick",
      "appear-flip-slow",
      "props-page-turn",
      "digital-scramble",
    ],
  },
  {
    group: "Solar Flare",
    key: "flare-alarm",
    title: "Solar Flare alert",
    note: "Doubles are rolled or a hazardous flare is about to resolve.",
    sounds: [
      "notification-alert-soft",
      "notification-alert-clear",
      "digital-breach",
      "digital-scan-subtle",
      "digital-scan-clear",
      "riser-1s-soft",
      "riser-1s-strong",
      "time-alarm",
    ],
  },
  {
    group: "Solar Flare",
    key: "positive-outcome",
    title: "Positive outcome",
    note: "Won deeds, discoveries, bonuses, and lucky flare outcomes.",
    sounds: [
      "notification-success-bubble",
      "notification-success-chime",
      "notification-success-clear",
      "notification-success-ding-ding",
      "notification-success-fanfare",
      "notification-success-flourish",
      "notification-success-pluck",
      "notification-success-soft",
      "notification-success-sparkle",
      "notification-success-warm",
      "shimmer-short-soft",
      "shimmer-short-bright",
      "shimmer-short-sparkle",
      "digital-decrypt",
    ],
  },
  {
    group: "Solar Flare",
    key: "negative-outcome",
    title: "Negative outcome",
    note: "Lost deeds, fuel trouble, debt, meteors, and bad flare outcomes.",
    sounds: [
      "notification-error-soft",
      "notification-error-clear",
      "notification-failure-deflate",
      "notification-failure-fall",
      "notification-failure-knock",
      "notification-failure-low",
      "notification-failure-minor",
      "notification-failure-pluck",
      "notification-failure-thud",
      "notification-failure-wobble",
      "digital-corrupt",
      "digital-denied",
      "faller-1s-soft",
      "faller-1s-strong",
    ],
  },
  {
    group: "Drama",
    key: "takeover",
    title: "Deed takeover",
    note: "A major property changes ownership.",
    sounds: [
      "mechanical-lock-heavy",
      "impact-heavy-soft",
      "impact-heavy-firm",
      "impact-heavy-hard",
      "bass-808-short",
      "boom-hit-soft",
      "boom-hit-medium",
      "cinematic-slam-big",
    ],
  },
  {
    group: "Drama",
    key: "elimination",
    title: "Bankruptcy / elimination",
    note: "A player leaves the game.",
    sounds: [
      "digital-power-down",
      "impact-deep-soft",
      "impact-deep-firm",
      "impact-deep-hard",
      "bass-sub-drop-short",
      "bass-sub-drop-medium",
      "boom-drop-soft",
      "boom-drop-medium",
      "cinematic-drum-big",
    ],
  },
  {
    group: "Drama",
    key: "game-start",
    title: "Game start",
    note: "The table launches and the first turn begins.",
    sounds: [
      "sting-tech-short",
      "sting-tech-long",
      "sting-minimal-short",
      "sting-minimal-long",
      "digital-power-up",
      "time-countdown",
      "digital-decrypt",
    ],
  },
  {
    group: "Drama",
    key: "victory",
    title: "Victory",
    note: "The local player wins the game.",
    sounds: [
      "celebration-confetti",
      "celebration-fireworks",
      "celebration-popper",
      "celebration-applause-small",
      "celebration-applause-big",
      "sting-bright-short",
      "sting-bright-long",
      "sting-tech-short",
      "sting-tech-long",
      "notification-success-fanfare",
      "notification-success-flourish",
    ],
  },
  {
    group: "Drama",
    key: "defeat",
    title: "Defeat / neutral game end",
    note: "The game ends without a local victory.",
    sounds: [
      "notification-failure-low",
      "notification-failure-minor",
      "faller-2s-soft",
      "faller-2s-strong",
      "bass-sub-drop-medium",
      "sting-minimal-short",
      "sting-minimal-long",
      "sting-airy-short",
      "sting-airy-long",
    ],
  },
];

const sequences = [
  {
    key: "turn-sequence",
    title: "Turn movement sequence",
    note: "Dice, travel, landing",
    steps: ["dice-roll", "ship-move", "ship-land"],
  },
  {
    key: "purchase-sequence",
    title: "Purchase sequence",
    note: "Click, payment, reward",
    steps: ["ui-click", "purchase", "positive-outcome"],
  },
  {
    key: "flare-sequence",
    title: "Solar Flare sequence",
    note: "Card, alert, outcome",
    steps: ["flare-card", "flare-alarm", "positive-outcome"],
  },
  {
    key: "bad-flare-sequence",
    title: "Bad Solar Flare sequence",
    note: "Card, alert, negative outcome",
    steps: ["flare-card", "flare-alarm", "negative-outcome"],
  },
];

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`);
  return response.json();
}

async function fetchBuffer(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function downloadMany(items, concurrency = 8) {
  let index = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (index < items.length) {
      const item = items[index++];
      const target = path.join(audioDir, `${item.id}.wav`);
      try {
        await fs.access(target);
        continue;
      } catch {
        // Download missing files below.
      }
      const bytes = await fetchBuffer(`${baseUrl}/${item.file}`);
      await fs.writeFile(target, bytes);
    }
  });
  await Promise.all(workers);
}

const metadata = await fetchJson(`${baseUrl}/sounds.json`);
const byId = new Map(metadata.sounds.map((sound) => [sound.id, sound]));
const missing = [];

for (const action of actions) {
  for (const id of action.sounds) {
    if (!byId.has(id)) missing.push(`${action.key}: ${id}`);
  }
}
if (missing.length) {
  throw new Error(`Unknown sound ids:\n${missing.join("\n")}`);
}

await fs.mkdir(audioDir, { recursive: true });
await downloadMany(metadata.sounds);

const licenseText = await fetchBuffer(`${baseUrl}/LICENSE`);
await fs.writeFile(path.join(outDir, "LICENSE.txt"), licenseText);

function serializeSound(sound) {
  return {
    id: sound.id,
    name: sound.name,
    description: sound.description,
    category: sound.category,
    duration: sound.duration,
    file: `sound-demo/audio/${sound.id}.wav`,
    variant: sound.variant ?? {},
    level: sound.level?.lufs,
    useFor: sound.use_for ?? [],
  };
}

const catalog = {
  source: {
    name: metadata.name,
    version: metadata.version,
    homepage: metadata.homepage,
    license: metadata.license,
    credit: metadata.credit,
  },
  categories: metadata.categories.map((category) => ({
    id: category.id,
    title: category.title,
    count: category.count,
  })),
  sounds: metadata.sounds.map(serializeSound),
  actions,
  sequences,
};

const js = `window.SOUND_DEMO_CATALOG = ${JSON.stringify(catalog, null, 2)};\n`;
await fs.writeFile(path.join(outDir, "catalog.js"), js);

console.log(`Wrote ${metadata.sounds.length} sounds and catalog to ${outDir}`);
