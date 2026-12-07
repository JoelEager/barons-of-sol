# Contributing to Barons of Sol

Thanks for helping out. This file covers the development loop, tests, and
rules implementation.

## Prerequisites

- Python 3.14
- Node.js 22 (npm)

No AWS account is needed to run the API locally — DynamoDB calls are stubbed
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
port 5173). Open
[the game](http://127.0.0.1:5173/) in multiple tabs; host a
table, share one join link (opens the lobby on **Spectate** by default; pick a 
seat to play), with phase-aware controls. The event log shows rolls, rent, Solar 
Flare draws, and eliminations. Enable **Dev dice override** in the lobby only when 
running locally—production builds never expose it.

`dev:api` copies `dev/config.example.json` to `dev/config.json` when needed. Stop
both processes with Ctrl+C (`concurrently` shuts down the API and Vite together).
Works on Windows Git Bash, macOS, and Linux. The default dev config uses an
in-memory store (no AWS).

To test a production build instead, run `npm run build` in `frontend/`. The
entry point is `frontend/dist/index.html`. Serve `frontend/dist` with a static
server, for example `npx vite preview` from `frontend/` and then
http://127.0.0.1:4173/. `index.html` is also the CloudFront
`DefaultRootObject`.

As an alternative, run the two sides in two terminals:

```bash
python -m dev.serve          # API on 127.0.0.1:8000
cd frontend && npm run dev   # front end on Vite's port, /api proxied
```

`dev/config.json` (gitignored, copy `dev/config.example.json`) holds local
deployment-time values; `GET /api/config` exposes the non-secret shape.

## Solar system layout editor

Run `npm run layout-editor` from the repo root and Vite opens the visual board
layout editor on port 5174. It uses a separate Vite mode, so it can run beside
`npm run dev`. Drag map nodes to adjust
`frontend/src/board/board_layout.json`; click a node (or find it in the node
list) to preview four rockets, an ownership ring, and a Fuel Depot. The editor
shows live crossing and spacing validation, optional direction arrows, route
clearance, edge-length statistics, and map bounds. It updates the gas-giant
cluster metadata while you edit, and **Save layout** writes the JSON back to the
repository.

The editor implementation and its Vite save plugin live directly under `dev/`
(`dev/LayoutEditor.svelte` and `dev/layout-editor-save-plugin.mjs`); the files
under `frontend/` are only the Vite entry point and adapter.

## Tests

Run from the repo root:

```bash
PYTHONPATH=backend:. python3 -m unittest discover py-tests -b

cd frontend && npm install && npm test && npm run check
```

`frontend/tests/` holds the Vitest suites; `py-tests/` the Python ones.
CI runs both on every pull request.

`py-tests/test_board.py` checks the flight map (node and deed counts, the
graph, deed tables). `py-tests/test_movement.py` checks where a roll lands.
`py-tests/test_turn.py` checks one turn: injected dice, stranding, bonuses,
rent, and buying. `py-tests/test_fuel.py` checks pellet prices, fuel
stations, and the low-tank takeover. `py-tests/test_debt.py` checks
buy-back, debt settlement, bankruptcy, and stranding. The board tests read `backend/data/board.json`, which is
also what `frontend/src/board/board.ts` imports. `frontend/tests/board/board.test.ts`
checks that file against the TypeScript types, so the two sides cannot drift.

## Board and movement

The flight map is [`backend/data/board.json`](backend/data/board.json). That
file is the only copy: the Lambda package includes it with the rest of
`backend/`, and the front end imports the same file.
[`frontend/src/board/board.ts`](frontend/src/board/board.ts) is the
TypeScript shape; the Python loader is `backend/board.py`.

Where a roll lands, including orbit exits, gravity wells, and the pellet
cost of leaving a planet or moon, is `backend/movement.py`. It is a pure
function of the map, a distance, and (when the caller knows it) the pellet
tank. Nothing in this layer
switches rules.

`backend/turn.py` plays one turn on top of that. Pass the two dice in;
the result is a new `GameState` (Credits, pellets, position, who owns each
deed). It applies Earth and Trader Station bonuses, rent, and the offer to
buy an unowned deed. Doubles stop for a Solar Flare card (`backend/flare.py`,
`backend/data/solar_flare.json`). A rent the
player cannot pay is a debt: sell unplaced Fuel Depots, then sell
deeds back to The Syndicate from any space, and pay the creditor. If that
still is not enough, bankruptcy gives whatever is left to the creditor and
the player is out. A stranded ship is removed; its deeds and Credits go
back to The Syndicate. The last player left wins.

`backend/fuel.py` prices Fusion Pellets. Docks sell them, and so does a
planet or moon with a Fuel Depot. Earth is a flat price. The owner draws
free; another player is paid the deed's tier; The Syndicate sells the
lowest tier. A tank of 11 or fewer on someone else's bare planet or moon
may take that deed instead of paying rent. Before the roll, a ship on a
body with fewer than 2 pellets is stranded only when this space cannot
sell enough pellets to get the tank there. Otherwise it refuels first.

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
