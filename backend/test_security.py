"""Pruebas de seguridad con una base SQLite exclusivamente en memoria."""
import hashlib
import hmac
import json
import os
import time
import unittest
import uuid

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["FLASK_ENV"] = "development"

from app import app
from models import Booking, Bus, FooterSettings, Payment, Route, Schedule, db


class SecurityTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        with app.app_context():
            bus = Bus(name="Prueba seguridad", plate="SEC-" + uuid.uuid4().hex[:8], brand_model="Prueba",
                      capacity=60, vip_seat_count=12, seat_numbering_version=1,
                      seat_numbers=list(range(49, 61)) + list(range(1, 49)))
            db.session.add(bus)
            db.session.flush()
            schedule = Schedule(route_id=Route.query.first().id, bus_id=bus.id,
                                departure_date="2099-01-01", departure_time="08:00",
                                arrival_time="12:00", price=90)
            db.session.add(schedule)
            db.session.commit()
            self.schedule_id = schedule.id

    def create_guest(self):
        response = self.client.post("/api/bookings", json={
            "schedule_id": self.schedule_id, "contact_email": "guest@example.com",
            "contact_phone": "999888777", "seats": [{
                "seat_number": 1, "passenger_name": "Pasajero Prueba", "passenger_dni": "70112233",
            }],
        })
        self.assertEqual(response.status_code, 201, response.data)
        return response.get_json()

    def test_guest_isolation(self):
        data = self.create_guest()
        booking, token = data["booking"], data["access_token"]
        stranger = app.test_client()
        lookup = f"/api/bookings/lookup/{booking['code']}"
        receipt = f"/api/bookings/{booking['code']}/receipt.pdf"
        self.assertEqual(stranger.get(lookup).status_code, 403)
        self.assertEqual(stranger.get(receipt).status_code, 403)
        self.assertEqual(stranger.get(lookup, headers={"X-Booking-Token": token}).status_code, 200)
        self.assertEqual(stranger.get(receipt, headers={"X-Booking-Token": token}).status_code, 200)
        payment = {"booking_id": booking["id"], "provider": "yape",
                   "idempotency_key": "security-test-key", "operation_code": "123456"}
        self.assertEqual(stranger.post("/api/payments/initiate", json=payment).status_code, 403)
        with app.app_context():
            settings = db.session.get(FooterSettings, 1)
            settings.content = {**settings.content, "yape_phone": "999888777", "yape_qr_image": "test"}
            db.session.commit()
        headers = {"X-Booking-Token": token}
        self.assertEqual(stranger.post("/api/payments/initiate", json=payment, headers=headers).status_code, 201)
        self.assertEqual(stranger.post("/api/payments/initiate", json=payment).status_code, 403)
        self.assertEqual(stranger.post("/api/payments/initiate", json=payment, headers=headers).status_code, 200)
        self.assertEqual(stranger.post("/api/payments/initiate", json={
            **payment, "idempotency_key": "another-payment-key",
        }, headers=headers).status_code, 409)

    def test_stripe_requires_signature_and_matching_amount(self):
        data = self.create_guest()
        with app.app_context():
            payment = Payment(booking_id=data["booking"]["id"], provider="stripe", idempotency_key="stripe-test-key",
                              external_reference="cs_test_example", amount=90, currency="PEN", status="pending")
            db.session.add(payment)
            db.session.commit()
        old = app.config.get("STRIPE_WEBHOOK_SECRET")
        app.config["STRIPE_WEBHOOK_SECRET"] = "test-secret"
        try:
            payload = {"type": "checkout.session.completed", "data": {"object": {
                "id": "cs_test_example", "payment_status": "paid", "amount_total": 9000, "currency": "pen",
            }}}
            raw = json.dumps(payload).encode()
            self.assertEqual(self.client.post("/api/payments/webhook/stripe", data=raw,
                                              content_type="application/json").status_code, 401)
            timestamp = str(int(time.time()))
            payload["data"]["object"]["amount_total"] = 1
            wrong_amount = json.dumps(payload).encode()
            wrong_sig = hmac.new(b"test-secret", timestamp.encode() + b"." + wrong_amount, hashlib.sha256).hexdigest()
            self.client.post("/api/payments/webhook/stripe", data=wrong_amount, content_type="application/json",
                             headers={"Stripe-Signature": f"t={timestamp},v1={wrong_sig}"})
            with app.app_context():
                self.assertEqual(db.session.get(Booking, data["booking"]["id"]).status, "pending_payment")
            sig = hmac.new(b"test-secret", timestamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
            response = self.client.post("/api/payments/webhook/stripe", data=raw, content_type="application/json",
                                        headers={"Stripe-Signature": f"t={timestamp},v1={sig}"})
            self.assertEqual(response.status_code, 200, response.data)
            with app.app_context():
                self.assertEqual(db.session.get(Booking, data["booking"]["id"]).status, "confirmed")
        finally:
            app.config["STRIPE_WEBHOOK_SECRET"] = old

    def test_password_change_revokes_old_token(self):
        result = self.client.post("/api/auth/register", json={
            "full_name": "Cuenta Prueba", "email": "security@example.com", "password": "Password2026!",
        })
        self.assertEqual(result.status_code, 201, result.data)
        old = result.get_json()["token"]
        changed = self.client.post("/api/auth/change-password", json={
            "current_password": "Password2026!", "new_password": "NewPassword2026!",
        })
        self.assertEqual(changed.status_code, 200, changed.data)
        other = app.test_client()
        self.assertEqual(other.get("/api/auth/me", headers={"Authorization": f"Bearer {old}"}).status_code, 401)
        self.assertEqual(other.get("/api/auth/me", headers={"Authorization": f"Bearer {changed.get_json()['token']}"}).status_code, 200)


if __name__ == "__main__":
    unittest.main()
