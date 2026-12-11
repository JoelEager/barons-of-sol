# Agent notes

## Before committing

Run the suites in CONTRIBUTING.md's Tests section that cover what changed:
frontend for `frontend/`, Python for `backend/` or `py-tests/`, and both
for shared code like `backend/data/board.json`. Also run `npm run lint`
and `npm run build` in `frontend/` when it changed and `cfn-lint
aws-template.yaml` if it changed. Fix failures before committing; if a
check cannot run locally, say so instead of skipping it silently.
