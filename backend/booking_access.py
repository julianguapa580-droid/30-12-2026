import hashlib
import hmac

from flask import request
from auth import get_current_user_optional


def guest_token_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def can_access_booking(booking, user=None):
    user = user or get_current_user_optional()
    if user and (user.role == "admin" or booking.user_id == user.id):
        return True
    token = request.headers.get("X-Booking-Token", "")
    return bool(booking.user_id is None and booking.guest_access_hash and token
                and hmac.compare_digest(booking.guest_access_hash, guest_token_hash(token)))
