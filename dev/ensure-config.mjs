import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(root, "dev", "config.json");
const examplePath = path.join(root, "dev", "config.example.json");

if (!existsSync(configPath) && existsSync(examplePath)) {
  copyFileSync(examplePath, configPath);
}