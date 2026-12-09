# Agent notes

## Before committing

Run every check in CONTRIBUTING.md's Tests section, plus `npm run build`
in `frontend/` (and `cfn-lint aws-template.yaml` if it changed). CI runs
all of them on every PR. Fix failures before committing; if a check cannot
run locally, say so instead of skipping it silently.
