import os
import tempfile
import unittest

import _paths  # noqa: F401

class TestConfig(unittest.TestCase):
    def test_defaults(self):
        import config

        os.environ["BOS_CONFIG_FILE"] = os.path.join(os.path.dirname(__file__), "no-such-config.json")
        try:
            cfg = config.load()
        finally:
            os.environ.pop("BOS_CONFIG_FILE", None)
        self.assertEqual(cfg["stage"], "local")
        self.assertEqual(cfg["table_name"], "barons-of-sol-state")

    def test_env_overrides(self):
        import config

        os.environ["TABLE_NAME"] = "test-table"
        try:
            cfg = config.load()
            self.assertEqual(cfg["table_name"], "test-table")
        finally:
            del os.environ["TABLE_NAME"]

    def test_file_over_defaults(self):
        import config

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json_path = f.name
            f.write('{"stage": "staging"}')
        os.environ["BOS_CONFIG_FILE"] = json_path
        try:
            cfg = config.load()
            self.assertEqual(cfg["stage"], "staging")
        finally:
            os.environ.pop("BOS_CONFIG_FILE", None)
            os.unlink(json_path)

    def test_env_beats_file(self):
        import config

        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            json_path = f.name
            f.write('{"stage": "staging"}')
        os.environ["BOS_CONFIG_FILE"] = json_path
        os.environ["STAGE"] = "prod"
        try:
            cfg = config.load()
            self.assertEqual(cfg["stage"], "prod")
        finally:
            os.environ.pop("BOS_CONFIG_FILE", None)
            os.environ.pop("STAGE", None)
            os.unlink(json_path)


if __name__ == "__main__":
    unittest.main()
