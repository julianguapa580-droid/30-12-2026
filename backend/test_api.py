"""End-to-end backend API verification script for LLAMBAYEC EXPRESS."""
import os
import sys
import json
import base64
import io

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
os.environ["FLASK_ENV"] = "development"
os.environ["PAYMENT_SANDBOX_MODE"] = "false"

from app import app  # noqa: E402


def run_tests():
    client = app.test_client()

    # 1. Health check
    r = client.get("/api/health")
    assert r.status_code == 200, r.data
    assert r.get_json()["status"] == "ok"
    print("[PASS] GET /api/health")

    # 2. Public catalog
    r = client.get("/api/buses")
    assert r.status_code == 200
    buses = r.get_json()["buses"]
    assert len(buses) >= 3, f"Expected >=3 buses, got {len(buses)}"
    print(f"[PASS] GET /api/buses ({len(buses)} buses)")

    r = client.get("/api/routes")
    assert r.status_code == 200
    routes = r.get_json()["routes"]
    assert len(routes) >= 5
    print(f"[PASS] GET /api/routes ({len(routes)} routes)")

    r_footer = client.get("/api/site/footer")
    assert r_footer.status_code == 200
    footer_content = r_footer.get_json()["footer"]
    assert footer_content["brand_name"] == "AgenciadeViajesLlampayec"
    assert footer_content["home_fleet_title"] == "Nuestra flota"
    assert "home_fleet_bus_image" in footer_content
    assert "yape_qr_image" not in footer_content and "plin_qr_image" not in footer_content
    print("[PASS] Public footer content")
    r_footer_unauthorized = client.put("/api/admin/site/footer", json=footer_content)
    assert r_footer_unauthorized.status_code == 401
    assert client.get("/api/admin/site/footer").status_code == 401

    r = client.get("/api/terminal/live")
    assert r.status_code == 200
    departures = r.get_json()["departures"]
    assert len(departures) >= 1
    sched_id = departures[0]["id"]
    print(f"[PASS] GET /api/terminal/live ({len(departures)} departures)")

    # 3. Schedule detail with 60 seats
    r = client.get(f"/api/schedules/{sched_id}")
    assert r.status_code == 200
    sched = r.get_json()["schedule"]
    assert sched["capacity"] == 60
    occupied = set(sched["occupied_seats"]) | set(sched["blocked_seats"])
    free_seat = next(i for i in range(1, 61) if i not in occupied)
    print(f"[PASS] GET /api/schedules/{sched_id} (free seat #{free_seat})")

    # 4. Payment config & QR image
    r = client.get("/api/payments/config")
    assert r.status_code == 200
    assert r.get_json()["providers"]["yape"]["enabled"] is False
    r_qr = client.get("/api/payments/qr/yape")
    assert r_qr.status_code == 404
    print("[PASS] Unconfigured Yape does not expose a fake QR")

    # 5. Auth: register, login, profile, forgot/reset password
    test_email = "test.user.verify@llambayecexpress.pe"
    r = client.post("/api/auth/register", json={
        "full_name": "Usuario Prueba Verificación",
        "email": test_email,
        "phone": "999888777",
        "dni": "70112233",
        "password": "Password2026!",
    })
    assert r.status_code in (201, 409), r.data
    if r.status_code == 409:
        r = client.post("/api/auth/login", json={"email": test_email, "password": "Password2026!"})
    assert r.status_code == 200 or r.status_code == 201, r.data
    user_token = r.get_json()["token"]
    user_headers = {"Authorization": f"Bearer {user_token}"}
    print("[PASS] Auth register/login customer")

    r = client.get("/api/auth/me", headers=user_headers)
    assert r.status_code == 200
    assert r.get_json()["user"]["email"] == test_email
    print("[PASS] GET /api/auth/me")

    # Admin RBAC protection check
    r = client.get("/api/admin/dashboard", headers=user_headers)
    assert r.status_code == 403, f"Customer must not access admin: {r.status_code}"
    print("[PASS] RBAC blocks customer from /api/admin/dashboard")
    r_footer_forbidden = client.put("/api/admin/site/footer", headers=user_headers, json=footer_content)
    assert r_footer_forbidden.status_code == 403
    assert client.get("/api/admin/site/footer", headers=user_headers).status_code == 403
    print("[PASS] RBAC blocks customer from editing footer")

    r_adm_setup = client.post("/api/auth/login", json={
        "email": "admin@llambayecexpress.pe",
        "password": "Admin2026!",
    })
    assert r_adm_setup.status_code == 200, r_adm_setup.data
    adm_setup_headers = {"Authorization": f"Bearer {r_adm_setup.get_json()['token']}"}
    qr_buffer = io.BytesIO()
    Image.new("RGB", (4, 4), "#ffffff").save(qr_buffer, format="PNG")
    qr_image = "data:image/png;base64," + base64.b64encode(qr_buffer.getvalue()).decode("ascii")
    configured_footer = {
        **footer_content,
        "brand_name": "LLAMBAYEC EXPRESS PRUEBA",
        "brand_logo_image": qr_image,
        "yape_phone": "+51 999 888 777",
        "yape_holder": "LLAMBAYEC EXPRESS",
        "yape_qr_image": qr_image,
    }
    r_invalid_payment_settings = client.put(
        "/api/admin/site/footer",
        headers=adm_setup_headers,
        json={
            **footer_content,
            "yape_phone": "no-es-un-numero",
            "yape_qr_image": "data:image/svg+xml;base64,PHN2Zy8+",
        },
    )
    assert r_invalid_payment_settings.status_code == 400
    r_footer_config = client.put(
        "/api/admin/site/footer",
        headers=adm_setup_headers,
        json=configured_footer,
    )
    assert r_footer_config.status_code == 200, r_footer_config.data
    footer_content = r_footer_config.get_json()["footer"]
    assert footer_content["brand_name"] == configured_footer["brand_name"]
    assert client.get("/api/admin/site/footer", headers=adm_setup_headers).get_json()["footer"]["yape_qr_image"] == qr_image
    r_payment_configured = client.get("/api/payments/config")
    assert r_payment_configured.get_json()["providers"]["yape"]["enabled"] is True
    r_qr = client.get("/api/payments/qr/yape")
    assert r_qr.status_code == 200 and r_qr.mimetype == "image/png" and r_qr.data == qr_buffer.getvalue()
    print("[PASS] Admin-configured Yape number, logo and official QR are publicly served")

    # 6. Create booking + conflict protection + idempotency payment + PDF receipt
    r = client.post("/api/bookings", headers=user_headers, json={
        "schedule_id": sched_id,
        "contact_email": test_email,
        "contact_phone": "999888777",
        "seats": [{"seat_number": free_seat, "passenger_name": "Prueba Uno", "passenger_dni": "70112233"}],
    })
    assert r.status_code == 201, r.data
    booking = r.get_json()["booking"]
    booking_id = booking["id"]
    booking_code = booking["code"]
    print(f"[PASS] POST /api/bookings ({booking_code}, seat #{free_seat})")

    # Conflict check: booking same seat again must return 409
    r_dup = client.post("/api/bookings", headers=user_headers, json={
        "schedule_id": sched_id,
        "contact_email": test_email,
        "contact_phone": "999888777",
        "seats": [{"seat_number": free_seat, "passenger_name": "Intruso", "passenger_dni": "70998877"}],
    })
    assert r_dup.status_code == 409, f"Expected 409 conflict, got {r_dup.status_code}"
    print("[PASS] Double-booking seat conflict prevented (409)")

    # Unconfigured gateway honesty check
    r_mp = client.post("/api/payments/initiate", headers=user_headers, json={
        "booking_id": booking_id,
        "provider": "mercadopago",
        "idempotency_key": f"verify-mp-{booking_code}",
    })
    assert r_mp.status_code == 503, r_mp.data
    print("[PASS] Unconfigured gateway honestly returns 503")

    # Payment Yape + Idempotency protection
    idem_key = f"verify-idem-{booking_code}"
    r_pay1 = client.post("/api/payments/initiate", headers=user_headers, json={
        "booking_id": booking_id,
        "provider": "yape",
        "idempotency_key": idem_key,
        "operation_code": "YP776655",
    })
    assert r_pay1.status_code == 201, r_pay1.data
    payment_id = r_pay1.get_json()["payment"]["id"]

    r_pay2 = client.post("/api/payments/initiate", headers=user_headers, json={
        "booking_id": booking_id,
        "provider": "yape",
        "idempotency_key": idem_key,
        "operation_code": "YP776655",
    })
    assert r_pay2.status_code == 200 and r_pay2.get_json()["duplicate_prevented"] is True
    print("[PASS] Yape payment & idempotency duplicate prevention")

    # PDF Receipt
    r_pdf = client.get(f"/api/bookings/{booking_code}/receipt.pdf", headers=user_headers)
    assert r_pdf.status_code == 200 and r_pdf.data[:4] == b"%PDF"
    print(f"[PASS] GET /api/bookings/{booking_code}/receipt.pdf ({len(r_pdf.data)} bytes)")

    # 7. Admin Login, Verify Payment, Dashboard, PDF & Excel Reports
    r_adm = client.post("/api/auth/login", json={
        "email": "admin@llambayecexpress.pe",
        "password": "Admin2026!",
    })
    assert r_adm.status_code == 200, r_adm.data
    adm_headers = {"Authorization": f"Bearer {r_adm.get_json()['token']}"}

    r_footer_invalid = client.put(
        "/api/admin/site/footer",
        headers=adm_headers,
        json={**footer_content, "brand_name": " "},
    )
    assert r_footer_invalid.status_code == 400
    updated_footer = {
        **footer_content,
        "company_description": "Texto actualizado desde el panel de prueba.",
        "home_fleet_title": "Flota actualizada",
        "home_fleet_bus_image": qr_image,
        "home_fleet_bus_image_visible": False,
    }
    r_footer_update = client.put("/api/admin/site/footer", headers=adm_headers, json=updated_footer)
    assert r_footer_update.status_code == 200, r_footer_update.data
    r_footer_readback = client.get("/api/site/footer")
    public_footer = r_footer_readback.get_json()["footer"]
    assert public_footer["company_description"] == updated_footer["company_description"]
    assert public_footer["home_fleet_title"] == updated_footer["home_fleet_title"]
    assert public_footer["home_fleet_bus_image"] == qr_image
    assert public_footer["home_fleet_bus_image_visible"] is False
    print("[PASS] Admin footer and home fleet content edit, validation and public readback")

    r_ver = client.post(f"/api/payments/{payment_id}/verify", headers=adm_headers, json={"decision": "approve", "note": "OK prueba"})
    assert r_ver.status_code == 200 and r_ver.get_json()["payment"]["status"] == "paid"
    print("[PASS] Admin approved Yape payment -> booking confirmed")

    r_dash = client.get("/api/admin/dashboard", headers=adm_headers)
    assert r_dash.status_code == 200
    print(f"[PASS] GET /api/admin/dashboard (revenue_total={r_dash.get_json()['summary']['revenue_total']})")

    r_apdf = client.get("/api/admin/reports/pdf", headers=adm_headers)
    assert r_apdf.status_code == 200 and r_apdf.data[:4] == b"%PDF"
    print(f"[PASS] GET /api/admin/reports/pdf ({len(r_apdf.data)} bytes)")

    r_axls = client.get("/api/admin/reports/excel", headers=adm_headers)
    assert r_axls.status_code == 200 and r_axls.data[:2] == b"PK"
    print(f"[PASS] GET /api/admin/reports/excel ({len(r_axls.data)} bytes)")

    # Cleanup test booking so DB stays clean
    r_can = client.post(f"/api/bookings/{booking_id}/cancel", headers=adm_headers)
    assert r_can.status_code == 200
    print("[PASS] Booking cancelled & seat released cleanly")

    print("\nALL BACKEND VERIFICATION TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
