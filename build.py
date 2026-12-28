"""Compatibility entry point for the canonical Node.js build."""

from pathlib import Path
import subprocess


root = Path(__file__).resolve().parent
subprocess.run(["node", "vite-build.mjs"], cwd=root, check=True)
