"""Seed a local game from a deployed game's public snapshot (not deployed).

The public GET /api/games/{id} view carries everything needed to rebuild the
state except the hidden Solar Flare deck order; a fresh shuffle is patched in
(same draw odds — the true order is unknowable from the API anyway). Prod is
only ever read once; prod tokens are never copied.
"""

import json
import urllib.error
import urllib.parse
import urllib.request

from flare import shuffled_deck_order
from state_store import NotFoundError, StoreError, public_view

FETCH_TIMEOUT_SECONDS = 10

# Keys the public view adds that are not part of the stored document.
_PUBLIC_ONLY_KEYS = ("deck_count", "currentPlayerId", "actingPlayerId")


def fetch_public_doc(base_url, game_id):
    """GET {base_url}/api/games/{game_id} and return its public state document."""
    base = base_url.strip().rstrip("/")
    url = f"{base}/api/games/{urllib.parse.quote(game_id, safe='')}"
    try:
        with urllib.request.urlopen(url, timeout=FETCH_TIMEOUT_SECONDS) as res:
            body = json.loads(res.read().decode())
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            raise NotFoundError("game not found") from exc
        raise StoreError(f"seed source returned HTTP {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise StoreError(f"could not reach seed source: {exc}") from exc
    doc = body.get("state") if isinstance(body, dict) else None
    if not isinstance(doc, dict):
        raise StoreError("seed source response had no game state")
    return doc


def seed_from_prod(store, game_id, base_url):
    """Copy a deployed game's current state into `store` under the same code."""
    doc = fetch_public_doc(base_url, game_id)
    for key in _PUBLIC_ONLY_KEYS:
        doc.pop(key, None)
    doc["deck"] = list(shuffled_deck_order())
    players = doc.get("players")
    if (
        not isinstance(players, list)
        or len(players) < 2
        or any(not isinstance(p, dict) or not p.get("id") for p in players)
    ):
        raise StoreError("seed source state has no usable player roster")
    record, seats = store.create(
        tuple(p["id"] for p in players),
        names={p["id"]: p["name"] for p in players if p.get("name")},
        ai_players=tuple(p["id"] for p in players if p.get("is_ai")),
        hotseat_players=tuple(p["id"] for p in players if p.get("is_hotseat")),
        dev_state=doc,
        game_id=game_id,
    )
    payload = public_view(record)
    payload["seats"] = seats
    return payload
