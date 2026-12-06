# Contributing to Barons of Sol

Thanks for helping out. This file covers the development loop; see
[DEPLOYMENT.md](DEPLOYMENT.md) for hosting and configuration, and the
[README](README.md) for the project overview.

## Prerequisites

- Python 3.14
- Node.js 22 (npm)
- The dev requirements below (boto3 and friends; no AWS account needed to
  run the API locally — DynamoDB calls are stubbed by `config` defaults and
  the dev server never touches AWS unless you point it at a table)

## Tests

Run from the repo root (Python uses the `venv/` virtual environment):

```bash
python3 -m venv venv && venv/bin/pip install -r dev/requirements.txt
PYTHONPATH=backend:. venv/bin/python -m unittest discover py-tests -b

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

## Local playtest (recommended)

From the repo root:

```bash
npm install
npm install --prefix frontend
npm run dev
```

The two install commands are needed on first setup to install the root dev
tools and frontend dependencies respectively. Open
http://127.0.0.1:5173/src/index.html to play.

To test a production build instead, run `npm run build` in `frontend/`. The
entry point is `frontend/dist/src/index.html` (not `dist/index.html`), so serve
`frontend/dist` with a static server and open `/src/index.html`, for example
`npx vite preview` from `frontend/` and then
http://127.0.0.1:4173/src/index.html. The same path is the CloudFront
`DefaultRootObject`.

See the README **Local playtesting** section. The default dev config uses an
in-memory store (no AWS).

## Running it locally (two terminals)

```bash
python -m dev.serve          # API on 127.0.0.1:8000
cd frontend && npm run dev   # front end on Vite's port, /api proxied
```

`dev/config.json` (gitignored, copy `dev/config.example.json`) holds local
deployment-time values; `GET /api/config` exposes the non-secret shape.

## Conventions

- `backend/` deploys flat to Lambda (`CodeUri: backend`), so root-level
  modules use flat sibling imports: `from config import ...`.
- Never create boto3 clients at module scope; get them lazily so unit
  tests need no AWS SDK session.
- Front-end work: reuse the shared pieces rather than restyling per view;
  `npm run check` must stay clean.
- Before opening a PR, make sure both test suites pass locally.
