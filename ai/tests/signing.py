"""Signs test calls the way the web app does."""

import hashlib
import hmac
import time
import uuid

SECRET = "a" * 32
OTHER_SECRET = "b" * 32


def signed_headers(
    method: str,
    path: str,
    body: bytes = b"",
    *,
    secret: str = SECRET,
    age: int = 0,
    nonce: str | None = None,
    actor: tuple[str, str] = ("665f1c2ab1e4d3a2b1c0d9e8", "ADMIN"),
) -> dict[str, str]:
    sent = str(int(time.time()) - age)
    nonce = nonce or uuid.uuid4().hex
    parts = [sent, nonce, method, path, hashlib.sha256(body).hexdigest(), *actor]
    signature = hmac.new(secret.encode(), "\n".join(parts).encode(), hashlib.sha256)
    return {
        "content-type": "application/json",
        "x-prism-time": sent,
        "x-prism-nonce": nonce,
        "x-prism-actor-id": actor[0],
        "x-prism-actor-role": actor[1],
        "x-prism-signature": signature.hexdigest(),
    }
