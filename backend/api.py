"""API entrypoint for Barons of Sol.

Deployed flat to Lambda (CodeUri: apps, Handler: api.lambda_handler), so
root-level modules use flat sibling imports: `from config import ...`.
"""

import json

import config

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
        # Non-secret shape the front end may need for sign-in.
        return _response(200, {
            "stage": cfg["stage"],
            "cognitoIssuer": cfg["cognito_issuer"],
            "cognitoAudience": cfg["cognito_audience"],
        })
    if path == "/api/state" and method == "GET":
        return _response(200, {"table": cfg["table_name"], "players": [], "note": "not implemented yet"})
    return _response(404, {"error": "not found", "path": path})


def lambda_handler(event, context):
    return route(event, config.load())
