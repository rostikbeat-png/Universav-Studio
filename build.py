"""Compatibility entry point for the canonical Node.js build."""

from pathlib import Path
import subprocess


root = Path(__file__).resolve().parent
subprocess.run(["node", "node_modules/vite/bin/vite.js", "build", "--config", "vite.offline.config.mjs"], cwd=root, check=True)
