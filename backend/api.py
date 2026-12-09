"""API entrypoint for Barons of Sol.

Deployed flat to Lambda (CodeUri: backend, Handler: api.lambda_handler), so
root-level modules use flat sibling imports: `from config import ...`.
"""

import json
import logging

import config
import game_routes
from state_store import StoreError

_log = logging.getLogger(__name__)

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


def route(event, cfg, *, client=None, store=None, create_extras=None):
    """Dispatch one API Gateway-shaped event.

    `store`/`create_extras` let the local dev server reuse this router with
    its in-memory store and playtest create options; the Lambda path passes
    a real DynamoDB client and the default store.
    """
    path = event.get("rawPath", "/")
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")

    if path == "/api/health":
        return _response(200, {"ok": True, "stage": cfg["stage"]})
    if path == "/api/config" and method == "GET":
        return _response(200, {
            "stage": cfg["stage"],
            "devTools": config.dev_tools_enabled(cfg),
        })
    try:
        # The DynamoDB client is created lazily here, only on the Lambda
        # path: a custom store (the local dev server) never touches boto3.
        if client is None and store is None:
            client = get_client()
        game_result = game_routes.handle_games(
            method,
            path,
            event,
            cfg,
            client,
            store=store,
            create_extras=create_extras,
        )
        if game_result is not None:
            status, body = game_result
            return _response(status, body)
    except Exception as exc:
        if not isinstance(exc, (StoreError, json.JSONDecodeError)):
            _log.exception("unhandled API error")
        status, body = game_routes.map_error(exc)
        return _response(status, body)
    return _response(404, {"error": "not found", "path": path})


def lambda_handler(event, context):
    return route(event, config.load())
