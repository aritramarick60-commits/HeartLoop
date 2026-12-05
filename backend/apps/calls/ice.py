from django.conf import settings


def get_ice_servers() -> list[dict]:
    """Return STUN/TURN ICE server configuration for WebRTC peer connections."""
    servers: list[dict] = [{"urls": ["stun:stun.l.google.com:19302"]}]
    turn_urls = getattr(settings, "TURN_URLS", [])
    if turn_urls:
        turn_entry: dict = {"urls": turn_urls}
        if getattr(settings, "TURN_USERNAME", ""):
            turn_entry["username"] = settings.TURN_USERNAME
        if getattr(settings, "TURN_CREDENTIAL", ""):
            turn_entry["credential"] = settings.TURN_CREDENTIAL
        servers.append(turn_entry)
    return servers
