import os
import unittest

import _paths  # noqa: F401

_ENV_KEYS = ("TABLE_NAME", "STAGE")


class TestConfig(unittest.TestCase):
    def setUp(self):
        self._old = {key: os.environ.get(key) for key in _ENV_KEYS}
        for key in _ENV_KEYS:
            os.environ.pop(key, None)

    def tearDown(self):
        for key, value in self._old.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def test_defaults_fail_closed(self):
        import config

        cfg = config.load()
        self.assertEqual(cfg["stage"], "prod")
        self.assertEqual(cfg["table_name"], "barons-of-sol-state")

    def test_env_overrides(self):
        import config

        os.environ["TABLE_NAME"] = "test-table"
        os.environ["STAGE"] = "local"
        cfg = config.load()
        self.assertEqual(cfg["table_name"], "test-table")
        self.assertEqual(cfg["stage"], "local")

    def test_dev_tools_only_on_local_stage(self):
        import config

        self.assertFalse(config.dev_tools_enabled(config.load()))
        self.assertFalse(config.dev_tools_enabled({}))
        self.assertTrue(config.dev_tools_enabled({"stage": "local"}))
        os.environ["STAGE"] = "local"
        self.assertTrue(config.dev_tools_enabled(config.load()))


if __name__ == "__main__":
    unittest.main()
