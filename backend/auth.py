"""Player identity: who is acting on this request?

Two modes, one seam (`get_player`):

- Cognito configured: the API Gateway JWT authorizer already verified the
  token; the Lambda only reads the `sub` claim the gateway injects.
- No Cognito: the front end sends a player token in a header; that token
  IS the identity. Dev and unit tests use this mode with fake events.

The game never trusts a display name, only the token: a player can claim any
name, the token decides whose turn it is.
"""


class AuthError(Exception):
    """No player identity on the request. Maps to HTTP 401."""

    status = 401


def get_player(event, cfg):
    """Return {"id": ..., "auth": "cognito"|"token"} for the caller.

    Raises AuthError when the request carries no identity.
    """
    # Cognito path: claims injected by the API Gateway JWT authorizer.
    authorizer = (event.get("requestContext", {}) or {}).get("authorizer", {})
    claims = (authorizer.get("jwt", {}) or {}).get("claims", {}) or {}
    sub = claims.get("sub")
    if sub:
        return {"id": "cognito:" + sub, "auth": "cognito"}

    # Token path: identity by possession of the seat's secret.
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    token = headers.get("x-player-token")
    if token:
        return {"id": "player:" + token, "auth": "token"}

    raise AuthError("no player identity on request")
