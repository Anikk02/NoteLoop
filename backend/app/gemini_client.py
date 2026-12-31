import httpx

_gemini_client: httpx.AsyncClient | None = None


def get_gemini_client() -> httpx.AsyncClient:
    """Return a shared async HTTP client so Gemini requests reuse TLS connections."""
    global _gemini_client
    if _gemini_client is None or _gemini_client.is_closed:
        _gemini_client = httpx.AsyncClient(
            timeout=90,
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
        )
    return _gemini_client


async def close_gemini_client() -> None:
    """Close the shared Gemini HTTP client on application shutdown."""
    global _gemini_client
    if _gemini_client is not None and not _gemini_client.is_closed:
        await _gemini_client.aclose()
    _gemini_client = None
