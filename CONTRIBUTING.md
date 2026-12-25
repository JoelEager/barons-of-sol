# Contributing to Barons of Sol

Thanks for helping out. This file covers local development, tests, and
project layout.

## Prerequisites

- Python 3.14
- Node.js 22 (npm)

No AWS account is needed to run the API locally: the dev server uses an
in-memory store and never touches DynamoDB.

## Local development

From the repo root:

```bash
npm install
npm install --prefix frontend
npm run dev
```

The two installs are first-run only (root dev tools, then frontend
dependencies). `npm run dev` starts the in-memory API and the Vite dev
server on port 5173 with `/api` proxied to it. Ctrl+C stops both
(`concurrently` shuts them down together). Works on Windows Git Bash,
macOS, and Linux.

To test a production build, run `npm run build` in `frontend/` and serve
`frontend/dist` with any static server — `npx vite preview` from
`frontend/` gives http://127.0.0.1:4173/. The entry point `index.html` is
also the CloudFront `DefaultRootObject`.

Or run the two sides in separate terminals:

```bash
python -m dev.serve          # API on 127.0.0.1:8000
cd frontend && npm run dev   # front end on Vite's port, /api proxied
```

Deployment config comes from environment variables (`backend/config.py`).
`STAGE` is `local` under the dev server and `prod` in AWS; on `local`,
`GET /api/config` returns `devTools: true`, which unlocks the dev-tools UI
(state editor, dice override, prod seeding) and lets the API accept
client-supplied dice. Set `STAGE=prod` before starting the dev server to
exercise the prod-locked behavior. `TABLE_NAME` selects the DynamoDB table
and is read only on the Lambda path — the local API always uses its
in-memory store.

### Seeding a local game from a production game

The lobby's dev options can copy a production game's current state into
the local server. The server fetches the public snapshot once
(`GET /api/games/<code>`) — no AWS credentials needed, and prod is never
written. The seeded game reuses the prod code with fresh seat tokens; the
Solar Flare deck is reshuffled because its true order is not in the public
API.

## Solar system layout editor

`npm run layout-editor` opens the board layout editor on port 5174 (it can
run beside `npm run dev`). Drag nodes to hand-edit
`frontend/src/board/board_layout.json`, then **Save layout** to write it
back. The editor and its Vite save plugin live in `dev/`; `frontend/`
holds only the Vite entry point and adapter.

## Tests

Run from the repo root:

```bash
python -m unittest discover py-tests -b

cd frontend && npm install && npm test && npm run check && npm run lint
```

`frontend/tests/` holds the Vitest suites; `py-tests/` the Python ones.
CI runs both on every pull request. The `py-tests` files map to backend
modules:

- `test_board.py` — the flight map: node and deed counts, the graph, deed
  tables
- `test_movement.py` — where a roll lands
- `test_turn.py` — one turn: injected dice, stranding, bonuses, rent,
  buying
- `test_fuel.py` — pellet prices, fuel stations, the low-tank takeover
- `test_debt.py` — buy-back, debt settlement, bankruptcy, stranding

The board tests read `backend/data/board.json`, the same file
`frontend/src/board/board.ts` imports, and
`frontend/tests/board/board.test.ts` checks it against the TypeScript
types so the two sides cannot drift.

## Board and movement

The flight map is [`backend/data/board.json`](backend/data/board.json) —
the only copy: the Lambda package ships it with `backend/`, and the front
end imports the same file.
[`frontend/src/board/board.ts`](frontend/src/board/board.ts) is the
TypeScript shape; the Python loader is `backend/board.py`.

`backend/movement.py` decides where a roll lands — a pure function of the
map, a distance, and optionally the fuel tank (which gates whether a ship
may leave a body).

The `backend/turn/` package plays one turn on top of that: pass the two
dice in, get a new `GameState` back (credits, pellets, position, who owns
each deed). Doubles stop for a Solar Flare card (`backend/flare.py`,
`backend/data/solar_flare.json`).

`backend/fuel.py` prices Fusion Pellets and decides which spaces sell
them.

`backend/api.py` exposes game create/join/action routes over DynamoDB with
version-stamped polling (`GET /api/games/{id}`); actions authorize seats
with an `x-player-token` header.

## Conventions

- `backend/` deploys flat to Lambda (`CodeUri: backend`), so root-level
  modules use flat sibling imports: `from config import ...`.
- Never create boto3 clients at module scope; get them lazily so unit
  tests need no AWS SDK session.
- Front-end work: reuse the shared pieces rather than restyling per view;
  `npm run check` must stay clean.
