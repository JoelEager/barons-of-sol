# Contributing to Barons of Sol

Thanks for helping out. This file covers the development loop, tests, and
project layout.

## Prerequisites

- Python 3.14
- Node.js 22 (npm)

No AWS account is needed to run the API locally. DynamoDB calls are stubbed
by `config` defaults and the dev server never touches AWS unless you point it
at a table.

## Local development

From the repo root (on first run, install both the root dev tools and frontend
dependencies):

```bash
npm install
npm install --prefix frontend
npm run dev
```

The two install commands are needed on first setup to install the root dev
tools and frontend dependencies respectively. One command then starts the
in-memory API (`TABLE_NAME=:memory:`) and the Vite dev server (API proxied on
port 5173).

Stop both processes with Ctrl+C (`concurrently` shuts down the API and Vite
together). Works on Windows Git Bash, macOS, and Linux. The default dev
environment uses an in-memory store (no AWS).

To test a production build instead, run `npm run build` in `frontend/`. The
entry point is `frontend/dist/index.html`. Serve `frontend/dist` with a static
server, for example `npx vite preview` from `frontend/` and then
http://127.0.0.1:4173/. `index.html` is also the CloudFront `DefaultRootObject`.

As an alternative, run the two sides in two terminals:

```bash
python -m dev.serve          # API on 127.0.0.1:8000
cd frontend && npm run dev   # front end on Vite's port, /api proxied
```

`TABLE_NAME` and `STAGE` environment variables carry deployment-time values;
`GET /api/config` exposes the non-secret shape.

### Seeding a local game from a production game

The lobby's dev options can copy a production game's current state into the
in-memory dev server. The dev server fetches the public snapshot once 
(`GET /api/games/<code>`). No AWS credentials are needed and prod is never written. 
The seeded game reuses the prod code with fresh seat tokens. The Solar Flare deck is
reshuffled since its true order is not exposed by the public API.

## Solar system layout editor

Run `npm run layout-editor` to open the visual board layout editor on port
5174 (it can run beside `npm run dev`). Drag nodes to hand-edit
`frontend/src/board/board_layout.json`, then **Save layout** to write it back.

The implementation and its Vite save plugin live in `dev/`; `frontend/` holds
only the Vite entry point and adapter.

## Tests

Run from the repo root:

```bash
python3 -m unittest discover py-tests -b

cd frontend && npm install && npm test && npm run check && npm run lint
```

`frontend/tests/` holds the Vitest suites; `py-tests/` the Python ones.
CI runs both on every pull request.

`py-tests/test_board.py` checks the flight map (node and deed counts, the
graph, deed tables). `py-tests/test_movement.py` checks where a roll lands.
`py-tests/test_turn.py` checks one turn: injected dice, stranding, bonuses,
rent, and buying. `py-tests/test_fuel.py` checks pellet prices, fuel
stations, and the low-tank takeover. `py-tests/test_debt.py` checks
buy-back, debt settlement, bankruptcy, and stranding. The board tests read 
`backend/data/board.json`, which is also what `frontend/src/board/board.ts` imports. 
`frontend/tests/board/board.test.ts` checks that file against the TypeScript types, 
so the two sides cannot drift.

## Board and movement

The flight map is [`backend/data/board.json`](backend/data/board.json). That
file is the only copy: the Lambda package includes it with the rest of
`backend/`, and the front end imports the same file.
[`frontend/src/board/board.ts`](frontend/src/board/board.ts) is the
TypeScript shape; the Python loader is `backend/board.py`.

Where a roll lands is `backend/movement.py`. It is a pure function of the
map, a distance, and optionally the fuel tank (which gates whether a ship
may leave a body).

The `backend/turn/` package plays one turn on top of that. Pass the two dice in;
the result is a new `GameState` (Credits, pellets, position, who owns each
deed). Doubles stop for a Solar Flare card (`backend/flare.py`,
`backend/data/solar_flare.json`).

`backend/fuel.py` prices Fusion Pellets and decides which spaces sell
them.

`backend/api.py` exposes game create/join/action routes over DynamoDB with
version-stamped polling (`GET /api/games/{id}`). Each seat gets an
`x-player-token` header on actions.

Graph checks and movement tests run with the Python suite. The front end
checks that the JSON still matches its types.

## Conventions

- `backend/` deploys flat to Lambda (`CodeUri: backend`), so root-level
  modules use flat sibling imports: `from config import ...`.
- Never create boto3 clients at module scope; get them lazily so unit
  tests need no AWS SDK session.
- Front-end work: reuse the shared pieces rather than restyling per view;
  `npm run check` must stay clean.
- Before opening a PR, make sure both test suites pass locally.
