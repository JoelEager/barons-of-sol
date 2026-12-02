import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))


def get(method="GET", path="/"):
    import api

    event = {"rawPath": path, "requestContext": {"http": {"method": method}}}
    return api.lambda_handler(event, None)


class TestApi(unittest.TestCase):
    def test_health(self):
        result = get(path="/api/health")
        self.assertEqual(result["statusCode"], 200)
        body = json.loads(result["body"])
        self.assertTrue(body["ok"])
        self.assertIn("stage", body)

    def test_config_endpoint(self):
        result = get(path="/api/config")
        self.assertEqual(result["statusCode"], 200)
        body = json.loads(result["body"])
        self.assertIn("cognitoIssuer", body)

    def test_not_found(self):
        result = get(path="/nope")
        self.assertEqual(result["statusCode"], 404)


if __name__ == "__main__":
    unittest.main()
