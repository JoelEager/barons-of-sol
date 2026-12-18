"""API entrypoint for Barons of Sol.

Deployed flat to Lambda (CodeUri: backend, Handler: api.lambda_handler), so
root-level modules use flat sibling imports: `from config import ...`.
"""

import json
import logging
import time

import config
import game_routes
import state_store
from state_store import StoreError

# Lambda's runtime attaches a root handler but leaves the root level at
# WARNING unless the function sets AWS_LAMBDA_LOG_LEVEL; pin ours to INFO.
_log = logging.getLogger(__name__)
_log.setLevel(logging.INFO)

_client = None


def get_client():
    """Get the DynamoDB client lazily, reused across warm invokes."""
    global _client
    if _client is None:
        import boto3  # imported lazily so unit tests need no AWS SDK

        _client = boto3.client("dynamodb")
    return _client


def _response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body),
    }


def route(event, cfg, *, store=None, create_extras=None):
    """Dispatch one API Gateway-shaped event.

    `store`/`create_extras` let the local dev server reuse this router with
    its in-memory store and playtest create options; the Lambda path builds
    a DynamoDB store.
    """
    request_context = event.get("requestContext", {})
    http = request_context.get("http", {})
    method = http.get("method", "GET")
    path = event.get("rawPath", "/")
    started = time.monotonic()
    meta = {}
    try:
        status, body = _dispatch(
            method,
            path,
            event,
            cfg,
            store=store,
            create_extras=create_extras,
            meta=meta,
        )
    except Exception:
        _log.exception("unhandled API error")
        status, body = 500, {"error": "internal error", "code": "server_error"}
    if not _is_poll(method, path) or meta.get("aiAdvanced"):
        _log_request(event, status, body, started, meta)
    return _response(status, body)


def _dispatch(method, path, event, cfg, *, store, create_extras, meta):
    if path == "/api/health":
        return 200, {"ok": True, "stage": cfg["stage"]}
    if path == "/api/config" and method == "GET":
        return 200, {
            "stage": cfg["stage"],
            "devTools": config.dev_tools_enabled(cfg),
        }
    try:
        # The DynamoDB client is created lazily here, only on the Lambda
        # path: a custom store (the local dev server) never touches boto3.
        if store is None:
            store = state_store.DynamoGameStore(cfg["table_name"], get_client())
        game_result = game_routes.handle_games(
            method,
            path,
            event,
            cfg,
            store,
            create_extras=create_extras,
            meta=meta,
        )
        if game_result is not None:
            return game_result
    except Exception as exc:
        if not isinstance(exc, (StoreError, json.JSONDecodeError)):
            _log.exception("unhandled API error")
        return game_routes.map_error(exc)
    return 404, {"error": "not found", "path": path}


def _is_poll(method, path):
    """GET /api/games/{id} — the client's constant polling path."""
    rest = path[len("/api/games/"):] if path.startswith("/api/games/") else ""
    return method == "GET" and bool(rest) and "/" not in rest


# Headers carrying credentials; replaced in the logged event copy.
_REDACTED_HEADERS = frozenset({"x-player-token", "authorization", "cookie"})


def _log_request(event, status, body, started, meta):
    logged_event = dict(event)
    headers = logged_event.get("headers")
    if headers:
        logged_event["headers"] = {
            key: "[redacted]" if key.lower() in _REDACTED_HEADERS else value
            for key, value in headers.items()
        }
    entry = {
        "event": logged_event,
        "status": status,
        "durationMs": round((time.monotonic() - started) * 1000, 1),
    }
    entry.update(meta)
    if status >= 400:
        entry["error"] = body.get("error")
        if body.get("code"):
            entry["errorCode"] = body["code"]
    (_log.error if status >= 500 else _log.info)(json.dumps(entry, default=str))


def lambda_handler(event, context):
    return route(event, config.load())
