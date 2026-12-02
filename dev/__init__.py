import os
import sys

# Put backend/ on sys.path so dev scripts see the flat Lambda modules.
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
