"""The table's seat ids, shared by the Lambda and the Svelte app.

`data/seats.json` is the only copy of the seat roster. The front end
imports that same file in `frontend/src/players/seats.ts`; this module
loads it for the Python side. Display names are derived by capitalizing
the id in each app.
"""

import json
from functools import lru_cache
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent / "data" / "seats.json"


class SeatsError(ValueError):
    """The seats file is not usable."""


@lru_cache(maxsize=1)
def load_seat_ids(path=None) -> tuple[str, ...]:
    path = DATA_PATH if path is None else Path(path)
    with path.open(encoding="utf-8") as handle:
        data = json.load(handle)
    seats = data.get("seats") if isinstance(data, dict) else None
    if (
        not isinstance(seats, list)
        or not seats
        or any(not isinstance(seat, str) or not seat for seat in seats)
    ):
        raise SeatsError("seats must be a non-empty list of seat ids")
    if len(set(seats)) != len(seats):
        raise SeatsError("seat ids must be unique")
    return tuple(seats)
