"""API entrypoint for Barons of Sol.

Deployed flat to Lambda (CodeUri: backend, Handler: api.lambda_handler), so
root-level modules use flat sibling imports: `from config import ...`.
"""

import json

import config
import game_routes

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


def route(event, cfg):
    path = event.get("rawPath", "/")
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")

    if path == "/api/health":
        return _response(200, {"ok": True, "stage": cfg["stage"]})
    if path == "/api/config" and method == "GET":
        return _response(200, {
            "stage": cfg["stage"],
            "cognitoIssuer": cfg["cognito_issuer"],
            "cognitoAudience": cfg["cognito_audience"],
        })
    if path == "/api/state" and method == "GET":
        return _response(410, {
            "error": "use GET /api/games/{gameId}",
            "code": "deprecated",
        })
    try:
        from state_store import use_memory_store

        client = None if use_memory_store(cfg["table_name"]) else get_client()
        game_result = game_routes.handle_games(method, path, event, cfg, client)
        if game_result is not None:
            status, body = game_result
            return _response(status, body)
    except Exception as exc:  # routed through game_routes.map_error
        status, body = game_routes.map_error(exc)
        return _response(status, body)
    return _response(404, {"error": "not found", "path": path})


def lambda_handler(event, context):
    return route(event, config.load())