<p align="center">
  <img src="banner.png" width="1280" alt="Barons of Sol" />
</p>

**Become a space-age land baron charging rent across the solar system in this turn-based, 
Monopoly-style real estate game. [Click here to play](https://sol.joeleager.me).**

Inspired by [SolarQuest](https://en.wikipedia.org/wiki/Solarquest) (Western Publishing, 
1986). This is an independent fan project, not affiliated with or endorsed by 
the rights holders. All code, art, and text are original.

## About the game

Barons of Sol is a turn-based, multiplayer game. Ships circle the solar
system buying deeds on planets, moons, and space stations, then charging rent
to anyone who lands on them. Moving burns Fusion Pellets, refueled at
docks and Fuel Depots, and rolling doubles draws a Solar Flare card. Players who 
go bankrupt, run out of fuel, or camp on one space for five turns are
eliminated, and the last player left wins. 
Join a table with a game code, no accounts needed.

## Repository structure

- `backend/` - Python 3.14 Lambda: `api.py` (routing), `config.py` (deployment-time 
  config)
- `frontend/` - Svelte 5 + TypeScript front end, built by Vite
- `dev/` - Development tooling: local API server, dev config, asset generators
- `py-tests/` - Python tests; JS tests live in `frontend/tests/`
- `aws-template.yaml` - SAM template: HTTP API, Lambda, DynamoDB game-state table, 
  S3 bucket + CloudFront distribution

## Architecture highlights

- **Scale to zero:** No warmers, no always-on compute. The static front end
  is served from S3 through CloudFront; `/api/*` routes through the same
  CloudFront domain to Lambda.
- **Identity, not accounts:** Players join with a game code and hold a
  player token; that token decides whose turn it is.
- **Turn updates:** The front end polls a version-stamped state endpoint;
  only a real turn change returns the full state.

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) - Local development, tests, and rules implementation
- [DEPLOYMENT.md](DEPLOYMENT.md) - Hosting your own copy, CI deploy, and configuration

---

Created using AI coding agents.
