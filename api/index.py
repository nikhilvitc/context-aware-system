"""Vercel entry. Serves the rhyme API from the FastAPI app, without EasyOCR."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from main import app as fastapi_app  # noqa: E402

_PATH_HEADERS = (
    "x-vercel-original-path",
    "x-invoke-path",
    "x-forwarded-uri",
    "x-original-uri",
    "x-forwarded-path",
)


class _RestoreApiPath:
    """Vercel rewrites /api/* onto /api. Put the real path back before routing."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http":
            headers = {
                key.decode("latin1").lower(): value.decode("latin1")
                for key, value in scope.get("headers") or []
            }
            for name in _PATH_HEADERS:
                raw = headers.get(name, "")
                path = raw.split("?", 1)[0]
                if path.startswith("/api/") or path == "/api":
                    scope = dict(scope)
                    scope["path"] = path
                    scope["raw_path"] = path.encode("utf-8")
                    break
        await self.app(scope, receive, send)


app = _RestoreApiPath(fastapi_app)

__all__ = ["app"]
