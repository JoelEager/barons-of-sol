"""Deployment-time configuration for Barons of Sol.

One config shape everywhere: Lambda reads environment variables set by the
SAM template (filled from parameters), and the dev server sets the same
variables before importing this module. `stage` defaults to "prod" so dev
tools fail closed when nothing is configured.
"""

import os


def load():
    """Return the config dict: defaults overridden by environment variables."""
    return {
        "table_name": os.environ.get("TABLE_NAME", "barons-of-sol-state"),
        "stage": os.environ.get("STAGE", "prod"),
    }


def dev_tools_enabled(cfg: dict) -> bool:
    return cfg.get("stage") == "local"
