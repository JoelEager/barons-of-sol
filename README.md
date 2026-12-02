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

**Want to run your own copy?** See [DEPLOYMENT.md](DEPLOYMENT.md) for
step-by-step instructions for your AWS account, the authentication model
(player tokens by default, Cognito optional), and CI-based deploys.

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

## Local development

See [CONTRIBUTING.md](CONTRIBUTING.md) for tests, the dev loop, and code
conventions.
