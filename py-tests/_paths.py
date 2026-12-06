"""Put the repo root and backend/ on sys.path for the test modules."""

import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parent.parent
for entry in (str(_ROOT / "backend"), str(_ROOT)):
    if entry not in sys.path:
        sys.path.insert(0, entry)
