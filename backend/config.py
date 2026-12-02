"""Deployment-time configuration for Barons of Sol.

One config shape everywhere: Lambda reads environment variables set by the
SAM template (filled from parameters), the dev server reads dev/config.json
(gitignored), and defaults keep unit tests zero-setup.
"""

import json
import os

_DEFAULTS = {
    "table_name": "barons-of-sol-state",
    "stage": "local",
    "cognito_issuer": "",   # empty = auth disabled
    "cognito_audience": "",
}


def load():
    """Return the merged config dict: file values over defaults, env over file."""
    cfg = dict(_DEFAULTS)

    path = os.environ.get("BOS_CONFIG_FILE", os.path.join("dev", "config.json"))
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cfg.update(json.load(f))

    for key, env_name in (
        ("table_name", "TABLE_NAME"),
        ("stage", "STAGE"),
        ("cognito_issuer", "COGNITO_ISSUER"),
        ("cognito_audience", "COGNITO_AUDIENCE"),
    ):
        value = os.environ.get(env_name)
        if value is not None:
            cfg[key] = value

    return cfg
