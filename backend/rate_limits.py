"""Límites locales por proceso para reducir intentos automatizados."""
from collections import OrderedDict, deque
from threading import Lock
from time import monotonic

_lock = Lock()
_attempts = OrderedDict()
_limits = {
    "/api/auth/login": (20, 300),
    "/api/auth/register": (10, 900),
    "/api/auth/forgot-password": (5, 900),
    "/api/auth/reset-password": (10, 900),
    "/api/bookings": (30, 60),
}


def retry_after(path, address):
    if path not in _limits:
        return 0
    limit, window = _limits[path]
    key = (path, address)
    now = monotonic()
    with _lock:
        queue = _attempts.pop(key, deque())
        while queue and queue[0] <= now - window:
            queue.popleft()
        if len(queue) >= limit:
            _attempts[key] = queue
            return max(1, int(window - (now - queue[0])) + 1)
        queue.append(now)
        _attempts[key] = queue
        while len(_attempts) > 10000:
            _attempts.popitem(last=False)
    return 0
