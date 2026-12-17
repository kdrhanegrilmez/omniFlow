"""Origin helpers shared by project settings, ingestion and previews.

A project has a primary website address plus optional extra origins. For local
development, ``localhost`` and ``127.0.0.1`` on the same scheme and port are
treated as the same site, so opening a dev server either way keeps tracking on.
"""
from urllib.parse import urlsplit

LOOPBACK_HOSTS = ("localhost", "127.0.0.1")


def normalize_origin(value) -> str:
    """Return ``scheme://host[:port]`` for a URL that has no path, query or credentials."""
    parts = urlsplit(str(value).strip())
    if (
        parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password
        or parts.path not in ("", "/") or parts.query or parts.fragment
    ):
        raise ValueError("Website URL must be a valid origin")
    port = parts.port
    default = {"http": 80, "https": 443}[parts.scheme]
    host = parts.hostname.lower()
    if ":" in host:
        host = f"[{host}]"
    origin = f"{parts.scheme}://{host}" + (f":{port}" if port and port != default else "")
    if len(origin) > 2048:
        raise ValueError("Website URL must be a valid origin")
    return origin


def is_loopback(origin: str) -> bool:
    return urlsplit(origin).hostname in LOOPBACK_HOSTS


def origin_candidates(origin: str) -> set[str]:
    """The origin itself plus its loopback twin (localhost <-> 127.0.0.1)."""
    parts = urlsplit(origin)
    candidates = {origin}
    if parts.hostname in LOOPBACK_HOSTS:
        twin = LOOPBACK_HOSTS[1 - LOOPBACK_HOSTS.index(parts.hostname)]
        candidates.add(f"{parts.scheme}://{twin}" + (f":{parts.port}" if parts.port else ""))
    return candidates


def project_origins(project) -> list[str]:
    """Every origin a project accepts events from, primary address first."""
    return list(dict.fromkeys([project.website_url, *(project.allowed_origins or [])]))


def origin_allowed(project, origin: str) -> bool:
    return not origin_candidates(origin).isdisjoint(project_origins(project))
