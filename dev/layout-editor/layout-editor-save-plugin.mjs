import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const boardPath = path.resolve(repoRoot, "backend/data/board.json");
const layoutPath = path.resolve(repoRoot, "frontend/src/board/board_layout.json");

function validateLayoutDocument(doc) {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    throw new Error("layout must be an object");
  }
  if (!Array.isArray(doc.nodes) || doc.nodes.length === 0) {
    throw new Error("layout nodes missing");
  }
  const boardIds = new Set(
    JSON.parse(fs.readFileSync(boardPath, "utf8")).nodes.map((node) => node.id),
  );
  const seen = new Set();
  for (const row of doc.nodes) {
    if (!row || typeof row !== "object") throw new Error("layout node invalid");
    if (typeof row.id !== "string" || !boardIds.has(row.id)) {
      throw new Error(`unknown layout node ${String(row.id)}`);
    }
    if (!Number.isFinite(row.x) || !Number.isFinite(row.y)) {
      throw new Error(`layout node ${row.id} has invalid coordinates`);
    }
    if (seen.has(row.id)) throw new Error(`duplicate layout node ${row.id}`);
    seen.add(row.id);
  }
  if (seen.size !== boardIds.size) {
    throw new Error(`layout has ${seen.size} nodes, board has ${boardIds.size}`);
  }
  if (doc.clusters != null) {
    if (typeof doc.clusters !== "object" || Array.isArray(doc.clusters)) {
      throw new Error("layout clusters invalid");
    }
    for (const [id, ring] of Object.entries(doc.clusters)) {
      if (!ring || typeof ring !== "object") throw new Error(`cluster ${id} invalid`);
      for (const key of ["cx", "cy", "rx", "ry"]) {
        if (!Number.isFinite(ring[key])) throw new Error(`cluster ${id} ${key} invalid`);
      }
    }
  }
}

export function layoutEditorSavePlugin() {
  return {
    name: "barons-layout-editor-save",
    configureServer(server) {
      server.middlewares.use("/api/layout-editor/save", (req, res) => {
        const remote = req.socket.remoteAddress;
        if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote ?? "")) {
          res.statusCode = 403;
          res.setHeader("content-type", "text/plain");
          res.end("loopback clients only");
          return;
        }
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.setHeader("content-type", "text/plain");
          res.end("POST required");
          return;
        }
        if (!(req.headers["content-type"] ?? "").includes("application/json")) {
          res.statusCode = 415;
          res.setHeader("content-type", "text/plain");
          res.end("application/json required");
          return;
        }
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
          if (body.length > 2_000_000) req.destroy();
        });
        req.on("end", () => {
          try {
            const doc = JSON.parse(body);
            validateLayoutDocument(doc);
            fs.writeFileSync(layoutPath, `${JSON.stringify(doc, null, 1)}\n`, "utf8");
            res.statusCode = 200;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify({ ok: true }));
          } catch (error) {
            res.statusCode = 400;
            res.setHeader("content-type", "text/plain");
            res.end(error instanceof Error ? error.message : String(error));
          }
        });
      });
    },
  };
}
