"""Serialize GameState and pending blobs for DynamoDB and JSON responses."""

from dataclasses import asdict, fields

from turn import (
    CHOOSE_FLARE_DEED,
    BuyOffer,
    ChooseMove,
    DebtDue,
    DeedState,
    Event,
    FlareChooseDeed,
    FlareMultiplierPending,
    FlareReveal,
    GameState,
    Player,
    StrandedPending,
    TakeoverOffer,
)

# Kinds saved before the three deed picks unified still load as
# FlareChooseDeed; their phases are rewritten in `state_from_document`.
_PENDING_BY_KIND = {
    "choose_move": ChooseMove,
    "buy": BuyOffer,
    "takeover": TakeoverOffer,
    "solar_flare": FlareReveal,
    "flare_multiplier": FlareMultiplierPending,
    "choose_flare_deed": FlareChooseDeed,
    "choose_flare_lose": FlareChooseDeed,
    "choose_flare_win": FlareChooseDeed,
    "choose_flare_steal": FlareChooseDeed,
    "debt": DebtDue,
    "stranded": StrandedPending,
}


def state_to_document(state: GameState) -> dict:
    pending = None
    if state.pending is not None:
        pending = asdict(state.pending)
    return {
        "players": [asdict(player) for player in state.players],
        "turn_index": state.turn_index,
        "phase": state.phase,
        "deeds": {node_id: asdict(deed) for node_id, deed in state.deeds.items()},
        "station_supply": state.station_supply,
        "deck": list(state.deck),
        "pending": pending,
        "last_roll": list(state.last_roll) if state.last_roll is not None else None,
        "log": [_event_to_dict(event) for event in state.log],
    }


def state_from_document(doc: dict) -> GameState:
    allowed_player_fields = {field.name for field in fields(Player)}
    # Ignore the removed auto-roll setting when loading older saved games.
    players = tuple(
        Player(**{key: value for key, value in player.items() if key in allowed_player_fields})
        for player in doc["players"]
    )
    deeds = {node_id: DeedState(**deed) for node_id, deed in doc["deeds"].items()}
    pending = doc.get("pending")
    if pending is not None:
        kind = pending.get("kind")
        cls = _PENDING_BY_KIND.get(kind)
        if cls is None:
            raise ValueError(f"unknown pending kind: {kind}")
        allowed = {field.name for field in fields(cls)} - {"kind"}
        kwargs = {key: value for key, value in pending.items() if key in allowed}
        if kind == "choose_move" and "destinations" in kwargs:
            kwargs["destinations"] = tuple(kwargs["destinations"])
        pending = cls(**kwargs)
    last_roll = doc.get("last_roll")
    if last_roll is not None:
        last_roll = tuple(last_roll)
    log = tuple(_event_from_dict(event) for event in doc.get("log", []))
    deck = tuple(doc.get("deck") or ())
    phase = doc["phase"]
    if phase in ("choose_flare_lose", "choose_flare_win", "choose_flare_steal"):
        phase = CHOOSE_FLARE_DEED
    return GameState(
        players=players,
        turn_index=doc["turn_index"],
        phase=phase,
        deeds=deeds,
        station_supply=doc["station_supply"],
        deck=deck,
        pending=pending,
        last_roll=last_roll,
        log=log,
    )


def state_to_public(state: GameState) -> dict:
    """API-safe snapshot (full table knowledge; no hidden information in the rules)."""
    doc = state_to_document(state)
    doc.pop("deck", None)
    doc["deck_count"] = len(state.deck)
    doc["currentPlayerId"] = state.players[state.turn_index].id
    return doc


def _event_to_dict(event: Event) -> dict:
    data = asdict(event)
    for key in ("dice", "path"):
        if data.get(key) is not None:
            data[key] = list(data[key])
    return {key: value for key, value in data.items() if value is not None or key == "kind"}


def _event_from_dict(data: dict) -> Event:
    path = data.get("path")
    return Event(
        kind=data["kind"],
        player_id=data["player_id"],
        node_id=data.get("node_id"),
        amount=data.get("amount"),
        other_id=data.get("other_id"),
        dice=tuple(data["dice"]) if data.get("dice") is not None else None,
        detail=data.get("detail"),
        path=tuple(path) if path is not None else None,
    )