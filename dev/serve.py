"""Local dev server for the API: run from the repo root with
`python -m dev.serve`. It listens on 127.0.0.1:8000 and answers /api routes.

Uses dev/local_api.py (in-memory store, playtest actions), not the Lambda
api.py entrypoint.
"""

import logging
import os
import socket
import sys
import time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

HOST, PORT = "127.0.0.1", 8000

# Artificial latency for local testing
API_DELAY_MS = int(os.environ.get("API_DELAY_MS", "0"))

_ROOT = Path(__file__).resolve().parent.parent
for entry in (str(_ROOT), str(_ROOT / "backend")):
    if entry not in sys.path:
        sys.path.insert(0, entry)

os.environ.setdefault("TABLE_NAME", ":memory:")
os.environ.setdefault("STAGE", "local")

import config


class Handler(SimpleHTTPRequestHandler):
    def _api(self, method, body=b""):
        length = int(self.headers.get("content-length") or 0)
        if length and not body:
            body = self.rfile.read(length)
        headers = {key: value for key, value in self.headers.items()}
        event = {
            "rawPath": self.path.split("?", 1)[0],
            "headers": headers,
            "body": body.decode() if body else "",
            "requestContext": {"http": {"method": method}},
        }
        result = api_lambda(event)
        self.send_response(result["statusCode"])
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(result["body"].encode())

    def do_GET(self):
        if self.path.startswith("/api/"):
            self._api("GET")
            return
        super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            self._api("POST")
            return
        self.send_error(405)


def api_lambda(event):
    if API_DELAY_MS:
        time.sleep(API_DELAY_MS / 1000)
    from dev.local_api import lambda_handler

    return lambda_handler(event, None)


def _port_in_use():
    """Windows lets several HTTPServers share a port, so ask before binding."""
    with socket.socket() as probe:
        probe.settimeout(0.5)
        return probe.connect_ex((HOST, PORT)) == 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    if _port_in_use():
        sys.exit(f"port {PORT} is already in use — is the API already running?")
    cfg = config.load()
    print(f"API on http://{HOST}:{PORT} (stage={cfg['stage']}, table={cfg['table_name']})")
    print("Front end: npm run dev  (proxies /api here)")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()