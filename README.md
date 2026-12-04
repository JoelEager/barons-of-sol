# barons-of-sol
A web-based multiplayer solar system property trading game. Ues a scale-to-zero serverless architecture optimized for AWS.

Turn-based, Monopoly-style property trading across a fictional solar system.
Multiplayer, with all game state stored in DynamoDB.

## Stack

| Path | Contents |
|---|---|
| `backend/` | Python 3.14 Lambda: `api.py` (routing), `config.py` (deployment-time config), `auth.py` (player identity) |
| `frontend/` | Svelte 5 + TypeScript front end, built by Vite |
| `py-tests/` | Python unit tests; JS tests live in `frontend/tests/` |
| `aws-template.yaml` | SAM template: HTTP API, Lambda, DynamoDB game-state table, S3 bucket + CloudFront distribution |
| `.github/workflows/` | `ci.yaml` (tests on every PR), `deploy.yaml` (deploy on push to `prod`) |

## Deploy to your AWS account

Prerequisites: [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) configured, [SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).

```bash
sam build
sam deploy --guided
# Stack: barons-of-sol — leave Cognito* empty for token-only play.

cd frontend && npm install && npm run build && cd ..
BUCKET=$(aws cloudformation describe-stacks --stack-name barons-of-sol \
  --query "Stacks[0].Outputs[?OutputKey=='StaticBucketName'].OutputValue" --output text)
aws s3 sync frontend/dist "s3://${BUCKET}"

aws cloudformation describe-stacks --stack-name barons-of-sol \
  --query "Stacks[0].Outputs[?OutputKey=='DistributionDomain'].OutputValue" --output text
```

Open the `DistributionDomain` URL. Host a table from the UI or share a game id
and seat names; each browser keeps its `x-player-token` in local storage. For
Cognito, CI deploys, and cost notes see [DEPLOYMENT.md](DEPLOYMENT.md).

## Design notes

- **Scale to zero.** No warmers, no always-on compute. The static front end
  is served from S3 through CloudFront; `/api/*` routes through the same
  CloudFront domain to a Lambda. A small instance typically costs $0–1/month.
- **Identity, not accounts.** Players join with a game code and hold a
  player token; that token decides whose turn it is. Cognito is an optional
  upgrade for persistent accounts.
- **Turn updates.** The front end polls a version-stamped state endpoint;
  only a real turn change returns the full state. See DEPLOYMENT.md for the
  configuration model.

## Board and movement

The flight map is [`backend/data/board.json`](backend/data/board.json). That
file is the only copy: the Lambda package includes it with the rest of
`backend/`, and the front end imports the same file. Names in the file use
this game's words — Credits, Fusion pellets, Trader Stations, and The
Syndicate. [`frontend/src/game/board.ts`](frontend/src/game/board.ts) is the
TypeScript shape; the Python loader is `backend/board.py`.

Where a roll lands, including orbit exits, gravity wells, and the pellet
cost of leaving a planet or moon, is `backend/movement.py`. It is a pure
function of the map, a distance, and (when the caller knows it) the pellet
tank. There is one rule set, the 1986 printing. Nothing in this layer
switches rules.

`backend/turn.py` plays one turn on top of that. Pass the two dice in;
the result is a new `GameState` (Credits, pellets, position, who owns each
deed). It applies Earth and Trader Station bonuses, rent, and the offer to
buy an unowned deed. Doubles stop for a Solar Flare card (`backend/flare.py`,
`backend/data/solar_flare.json`). A rent the
player cannot pay is a debt: sell unplaced fuel-station tokens, then sell
deeds back to The Syndicate from any space, and pay the creditor. If that
still is not enough, bankruptcy gives whatever is left to the creditor and
the player is out. A stranded ship is removed; its deeds and Credits go
back to The Syndicate. The last player left wins.

`backend/fuel.py` prices Fusion pellets. Docks sell them, and so does a
planet or moon with a fuel station. Earth is a flat price. The owner draws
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
[the game](http://127.0.0.1:5173/src/game/index.html) in multiple tabs; host a
2–4 player table, copy the join link per seat, and play with phase-aware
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

`predev` copies `dev/config.example.json` to `dev/config.json` when needed. Stop
both processes with Ctrl+C (`concurrently` shuts down the API and Vite together).
Works on Windows Git Bash, macOS, and Linux.

## Local development

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests, the dev loop, and code
conventions.
