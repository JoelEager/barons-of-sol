<p align="center">
  <img src="docs/banner.png" width="1280" alt="Barons of Sol" />
</p>

**Become a space-age land baron charging rent across the solar system in this turn-based, 
Monopoly-style real estate game. [Click here to play](https://sol.joeleager.me).**

Inspired by [SolarQuest](https://en.wikipedia.org/wiki/Solarquest) (Western Publishing, 
1986). Barons of Sol is an independent fan project, not affiliated with or endorsed by 
the rights holders. All code, art, and text are original.

*Currently in an early stage, work in progress state.* Development notes in 
[CONTRIBUTING.md](CONTRIBUTING.md). The architecture is a simple AWS serverless 
stack optimized for low cost and easy setup. See [DEPLOYMENT.md](DEPLOYMENT.md) 
for details.

## Repository structure

- `backend/` - Python 3.14 Lambda: `api.py` (routing), `config.py` (deployment-time 
  config), `auth.py` (player identity)
- `frontend/` - Svelte 5 + TypeScript front end, built by Vite
- `dev/` - Development scripts and utilities
- `py-tests/` - Python tests; JS tests live in `frontend/tests/`
- `aws-template.yaml` - SAM template: HTTP API, Lambda, DynamoDB game-state table, 
  S3 bucket + CloudFront distribution

## Architecture notes

- **Scale to zero.** No warmers, no always-on compute. The static front end
  is served from S3 through CloudFront; `/api/*` routes through the same
  CloudFront domain to Lambda.
- **Identity, not accounts.** Players join with a game code and hold a
  player token; that token decides whose turn it is. Cognito is an optional
  upgrade for persistent accounts.
- **Turn updates.** The front end polls a version-stamped state endpoint;
  only a real turn change returns the full state.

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

```bash
PYTHONPATH=backend:. python3 -m unittest discover py-tests -b
cd frontend && npm test && npm run check
```

## Local playtesting

One command starts the in-memory API (`TABLE_NAME=:memory:`) and the Vite dev
server (API proxied on port 5173). Open
[the game](http://127.0.0.1:5173/src/index.html) in multiple tabs; host a
2–4 player table, share one join link (opens the lobby on **Spectate** by default; pick a seat to play), with phase-aware
controls. The event log shows rolls, rent, Solar Flare draws, and eliminations.
Enable **Dev dice override** in the lobby only when running locally—production
builds never expose it.

From the repo root (on first run, install both the root dev tools and frontend
dependencies):

```bash
npm install
npm install --prefix frontend
npm run dev
```

`dev:api` copies `dev/config.example.json` to `dev/config.json` when needed. Stop
both processes with Ctrl+C (`concurrently` shuts down the API and Vite together).
Works on Windows Git Bash, macOS, and Linux.
