"""Local dev server for the API: run from the repo root with
`python -m dev.serve`. It listens on 127.0.0.1:8000 and answers /api routes.

The front end uses Vite's own dev server (`cd frontend && npm run dev`),
which proxies /api here (see frontend/vite.config.mjs).
Reads dev/config.json (gitignored) for deployment-time values; see
dev/config.example.json.
"""

from http.server import HTTPServer, SimpleHTTPRequestHandler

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
    import api

    return api.lambda_handler(event, None)


if __name__ == "__main__":
    cfg = config.load()
    print(f"API on http://127.0.0.1:8000 (stage={cfg['stage']}, table={cfg['table_name']})")
    print("Front end: cd frontend && npm run dev  (proxies /api here)")
    HTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
