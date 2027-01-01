"""Pruebas aisladas de numeración de asientos. Ejecutar con python test_seat_numbers.py."""
import os
import unittest

os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["FLASK_ENV"] = "development"

from app import app
from models import Bus, Route, Schedule, db
from seat_numbering import migrate_fleet_numbering


class SeatNumbersTest(unittest.TestCase):
    def test_standard_numbering_preserves_positions(self):
        client = app.test_client()
        with app.app_context():
            bus = Bus(name="Unidad anterior", plate="TEST-OLD", brand_model="Prueba",
                      capacity=32, vip_seat_count=12)
            db.session.add(bus)
            db.session.flush()
            schedule = Schedule(route_id=Route.query.first().id, bus_id=bus.id,
                                departure_date="2099-01-01", departure_time="08:00",
                                arrival_time="12:00", price=90, blocked_seats="13")
            db.session.add(schedule)
            db.session.commit()
            bus_id, schedule_id = bus.id, schedule.id
        response = client.post("/api/bookings", json={
            "schedule_id": schedule_id, "contact_email": "seat@example.com",
            "contact_phone": "999888777", "seats": [{
                "seat_number": 1, "passenger_name": "Pasajero Prueba",
                "passenger_dni": "70112233", "passenger_doc_type": "dni",
            }],
        })
        self.assertEqual(response.status_code, 201, response.data)
        with app.app_context():
            migrate_fleet_numbering(app.logger, bus_id)
            bus = db.session.get(Bus, bus_id)
            schedule = db.session.get(Schedule, schedule_id)
            self.assertEqual(bus.seat_number_list()[:12], list(range(49, 61)))
            self.assertEqual(bus.seat_number_list()[12:], list(range(1, 49)))
            self.assertEqual(schedule.occupied_seat_list(), [49])
            self.assertEqual(schedule.blocked_seat_list(), [1])
            migrate_fleet_numbering(app.logger, bus_id)
            self.assertEqual(schedule.occupied_seat_list(), [49])

    def test_numbering_and_existing_reservations(self):
        client = app.test_client()
        login = client.post("/api/auth/login", json={
            "email": "admin@llambayecexpress.pe", "password": "Admin2026!",
        })
        self.assertEqual(login.status_code, 200)
        headers = {"Authorization": "Bearer " + login.get_json()["token"]}
        with app.app_context():
            bus = Bus(name="Unidad de prueba", plate="TEST-001", brand_model="Prueba", capacity=32)
            db.session.add(bus)
            db.session.flush()
            schedule = Schedule(route_id=Route.query.first().id, bus_id=bus.id,
                                departure_date="2099-01-01", departure_time="08:00",
                                arrival_time="12:00", price=90)
            db.session.add(schedule)
            db.session.commit()
            schedule_id, bus_id = schedule.id, schedule.bus_id
            numbers = bus.seat_number_list().copy()
            self.assertFalse(schedule.occupied_seat_list())
            self.assertFalse(schedule.blocked_seat_list())

        endpoint = f"/api/admin/buses/{bus_id}/seat-numbers"
        self.assertEqual(app.test_client().put(endpoint, json={"seat_numbers": numbers}).status_code, 401)
        duplicate = numbers.copy()
        duplicate[0] = duplicate[1]
        self.assertEqual(client.put(endpoint, headers=headers, json={"seat_numbers": duplicate}).status_code, 400)
        numbers[0] = 101
        response = client.put(endpoint, headers=headers, json={"seat_numbers": numbers})
        self.assertEqual(response.status_code, 200, response.data)
        detail = client.get(f"/api/schedules/{schedule_id}").get_json()["schedule"]
        self.assertEqual(detail["bus"]["seat_numbers"][0], 101)

        booking = client.post("/api/bookings", json={
            "schedule_id": schedule_id, "contact_email": "seat@example.com",
            "contact_phone": "999888777", "seats": [{
                "seat_number": 101, "passenger_name": "Pasajero Prueba",
                "passenger_dni": "70112233", "passenger_doc_type": "dni",
            }],
        })
        self.assertEqual(booking.status_code, 201, booking.data)
        changed = numbers.copy()
        changed[0] = 102
        self.assertEqual(client.put(endpoint, headers=headers, json={"seat_numbers": changed}).status_code, 409)
        blocked = client.put(f"/api/admin/schedules/{schedule_id}", headers=headers, json={"blocked_seats": [numbers[1]]})
        self.assertEqual(blocked.status_code, 200, blocked.data)
        changed = numbers.copy()
        changed[1] = 103
        self.assertEqual(client.put(endpoint, headers=headers, json={"seat_numbers": changed}).status_code, 409)
        with app.app_context():
            bus = db.session.get(Bus, bus_id)
            payload = {
                "name": bus.name, "plate": bus.plate, "brand_model": bus.brand_model,
                "capacity": 60, "vip_seat_count": 18,
            }
        resized = client.put(f"/api/admin/buses/{bus_id}", headers=headers, json=payload)
        self.assertEqual(resized.status_code, 200, resized.data)
        expanded = resized.get_json()["bus"]
        self.assertEqual(expanded["capacity"], 60)
        self.assertEqual(expanded["vip_seat_count"], 18)
        self.assertEqual(expanded["seat_numbers"][0], 101)
        self.assertEqual(expanded["seat_numbers"][18], numbers[12])
        self.assertEqual(len(set(expanded["seat_numbers"])), 60)
        high_seat = expanded["seat_numbers"][-1]
        high_booking = client.post("/api/bookings", json={
            "schedule_id": schedule_id, "contact_email": "seat@example.com",
            "contact_phone": "999888777", "seats": [{
                "seat_number": high_seat, "passenger_name": "Pasajero Prueba",
                "passenger_dni": "70112234", "passenger_doc_type": "dni",
            }],
        })
        self.assertEqual(high_booking.status_code, 201, high_booking.data)
        payload.update(capacity=32, vip_seat_count=12)
        self.assertEqual(client.put(f"/api/admin/buses/{bus_id}", headers=headers, json=payload).status_code, 409)
        old = client.post("/api/bookings", json={
            "schedule_id": schedule_id, "contact_email": "seat@example.com",
            "contact_phone": "999888777", "seats": [{
                "seat_number": 1, "passenger_name": "Pasajero Prueba",
                "passenger_dni": "70112233", "passenger_doc_type": "dni",
            }],
        })
        self.assertEqual(old.status_code, 400, old.data)


if __name__ == "__main__":
    unittest.main()
