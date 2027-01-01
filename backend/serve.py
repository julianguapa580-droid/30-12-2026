"""Serve the production frontend and API from the same origin on Render."""
import os
from pathlib import Path

from flask import abort, send_from_directory

public_url = os.getenv("RENDER_EXTERNAL_URL", "").rstrip("/")
if public_url:
    for key in ("FRONTEND_URL", "BACKEND_PUBLIC_URL", "CORS_ORIGINS"):
        os.environ.setdefault(key, public_url)

from app import app

dist = Path(__file__).resolve().parent.parent / "frontend" / "dist"


@app.get("/", defaults={"path": ""})
@app.get("/<path:path>")
def frontend(path):
    if path == "api" or path.startswith("api/"):
        abort(404)
    if path and (dist / path).is_file():
        return send_from_directory(dist, path)
    if path.startswith("assets/") or Path(path).suffix:
        abort(404)
    return send_from_directory(dist, "index.html")
