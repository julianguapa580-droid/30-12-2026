"""Pruebas aisladas de tarifas por piso y del interruptor 3D."""
import os
import unittest
import uuid

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["FLASK_ENV"] = "development"

from app import app
from models import Bus, Route, Schedule, db


class FloorPricingTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        response = self.client.post("/api/auth/login", json={
            "email": "admin@llambayecexpress.pe", "password": "Admin2026!",
        })
        self.assertEqual(response.status_code, 200, response.data)
        self.headers = {"Authorization": "Bearer " + response.get_json()["token"]}

    def test_display_requires_admin_and_persists(self):
        guest = app.test_client()
        path = "/api/admin/site/seat-display"
        self.assertIn(guest.put(path, json={"seat_3d_enabled": False}).status_code, (401, 403))
        self.assertEqual(self.client.put(path, headers=self.headers, json={"seat_3d_enabled": False}).status_code, 200)
        self.assertFalse(guest.get("/api/site/seat-display").get_json()["seat_3d_enabled"])
        self.assertEqual(self.client.put(path, headers=self.headers, json={"seat_3d_enabled": "false"}).status_code, 400)
        self.client.put(path, headers=self.headers, json={"seat_3d_enabled": True})

    def test_mixed_floors_use_physical_seat_order(self):
        with app.app_context():
            bus = Bus(name="Prueba", plate="F-" + uuid.uuid4().hex[:8], brand_model="Prueba",
                      capacity=4, vip_seat_count=2, seat_numbers=[901, 902, 10, 11],
                      seat_numbering_version=1)
            db.session.add(bus)
            db.session.flush()
            schedule = Schedule(route_id=Route.query.first().id, bus_id=bus.id,
                                departure_date="2099-01-01", departure_time="08:00",
                                arrival_time="12:00", price=70)
            db.session.add(schedule)
            db.session.commit()
            sid = schedule.id
        result = self.client.put(f"/api/admin/schedules/{sid}", headers=self.headers,
                                 json={"price_first_floor": 110.50, "price_second_floor": 70.25})
        self.assertEqual(result.status_code, 200, result.data)
        detail = self.client.get(f"/api/schedules/{sid}").get_json()["schedule"]
        self.assertEqual(detail["seat_floors"]["901"], 1)
        self.assertEqual(detail["seat_floors"]["10"], 2)
        booking = self.client.post("/api/bookings", json={
            "schedule_id": sid, "contact_email": "guest@example.com", "contact_phone": "999888777",
            "seats": [{"seat_number": n, "passenger_name": "Pasajero Prueba", "passenger_dni": "70112233"}
                      for n in (901, 10)],
        })
        self.assertEqual(booking.status_code, 201, booking.data)
        self.assertEqual(booking.get_json()["booking"]["total_amount"], 180.75)
        self.assertEqual(sorted(s["unit_price"] for s in booking.get_json()["booking"]["seats"]), [70.25, 110.5])


if __name__ == "__main__":
    unittest.main()
