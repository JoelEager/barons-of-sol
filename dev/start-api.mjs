import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const python =
  process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");

const child = spawn(python, ["-m", "dev.serve"], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    PYTHONPATH: [path.join(root, "backend"), root].join(path.delimiter),
    TABLE_NAME: process.env.TABLE_NAME ?? ":memory:",
    STAGE: process.env.STAGE ?? "local",
    BOS_CONFIG_FILE: path.join(root, "dev", "config.json"),
  },
});

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});