from datetime import date, timedelta
import os
from werkzeug.security import check_password_hash, generate_password_hash

from models import Booking, BookingSeat, Bus, Payment, Route, Schedule, User, db


def initialize_production_admin():
    email = os.getenv("INITIAL_ADMIN_EMAIL", "").strip().lower()
    password = os.getenv("INITIAL_ADMIN_PASSWORD", "")
    default_admin = User.query.filter_by(email="admin@llambayecexpress.pe").first()
    unsafe = default_admin and default_admin.is_active and check_password_hash(default_admin.password_hash, "Admin2026!")
    if unsafe and not (email and len(password) >= 12):
        raise RuntimeError("Cambia la contraseña del administrador de demostración o configura INITIAL_ADMIN_EMAIL e INITIAL_ADMIN_PASSWORD (12 caracteres).")
    if email and password:
        if len(password) < 12:
            raise RuntimeError("INITIAL_ADMIN_PASSWORD debe tener al menos 12 caracteres.")
        admin = User.query.filter_by(email=email).first()
        if admin and admin.role != "admin":
            raise RuntimeError("INITIAL_ADMIN_EMAIL pertenece a una cuenta sin privilegios administrativos.")
        if admin is None:
            admin = User(full_name="Administrador", email=email, role="admin",
                         password_hash=generate_password_hash(password))
            db.session.add(admin)
        elif unsafe and admin.id == default_admin.id:
            admin.password_hash = generate_password_hash(password)
            admin.token_version = (admin.token_version or 0) + 1
            admin.role, admin.is_active = "admin", True
        if unsafe and email != default_admin.email:
            default_admin.is_active = False
            default_admin.token_version = (default_admin.token_version or 0) + 1
        db.session.commit()
    if not User.query.filter_by(role="admin", is_active=True).first():
        raise RuntimeError("Configura INITIAL_ADMIN_EMAIL e INITIAL_ADMIN_PASSWORD para crear el administrador inicial.")
    demo = User.query.filter_by(email="cliente@llambayecexpress.pe").first()
    if demo and check_password_hash(demo.password_hash, "Cliente2026!"):
        demo.is_active = False
        demo.token_version = (demo.token_version or 0) + 1
        db.session.commit()


def seed_initial_data():
    """Idempotent seed for LLAMBAYEC EXPRESS."""
    if Bus.query.count() > 0:
        return

    # Default admin & customer accounts
    admin = User(
        full_name="Administrador Llambayec",
        email="admin@llambayecexpress.pe",
        phone="979000100",
        dni="40112233",
        password_hash=generate_password_hash("Admin2026!", method="pbkdf2:sha256", salt_length=16),
        role="admin",
    )
    customer = User(
        full_name="Valeria Quispe Mendoza",
        email="cliente@llambayecexpress.pe",
        phone="979555222",
        dni="72334455",
        password_hash=generate_password_hash("Cliente2026!", method="pbkdf2:sha256", salt_length=16),
        role="user",
    )
    db.session.add_all([admin, customer])
    db.session.flush()

    # 3 Distinct Luxury Bus Models
    buses = [
        Bus(
            name="Imperio Gold 01",
            plate="LMB-801",
            model_key="imperio",
            brand_model="Scania Marcopolo Paradiso G8 DD",
            service_class="Suite VIP 180°",
            capacity=32,
            color_hex="#0ea5e9",
            amenities="Wi-Fi Starlink,Asientos Cama 180°,Pantallas 4K HDR,USB-C 65W,Cena Gourmet,Climatización IA,Baño Químico",
            status="active",
        ),
        Bus(
            name="Andes Aero 02",
            plate="LMB-802",
            model_key="andes",
            brand_model="Volvo Irizar i8 Ejecutivo",
            service_class="Executive Glass",
            capacity=32,
            color_hex="#38bdf8",
            amenities="Wi-Fi Starlink,Asientos 160°,Techo Panorámico,Audio Bose,Snacks Premium,USB-C,GPS Telemetría",
            status="active",
        ),
        Bus(
            name="Cúspide Quantum 03",
            plate="LMB-803",
            model_key="quantum",
            brand_model="Mercedes-Benz Quantum CyberCoach",
            service_class="Quantum Future",
            capacity=32,
            color_hex="#6366f1",
            amenities="Cabina Holográfica,Wi-Fi 6 Satelital,Asientos Masajeadores,Iluminación Ambiental,Carga Inalámbrica,Purificador HEPA",
            status="active",
        ),
    ]
    db.session.add_all(buses)
    db.session.flush()

    # Real northern Peru interprovincial routes anchored in Lambayeque / Chiclayo
    routes_data = [
        ("Chiclayo", "Lima", 770, 11.5, 135.0, "Ruta insignia costa norte - capital con servicio nocturno de lujo."),
        ("Lima", "Chiclayo", 770, 11.5, 135.0, "Regreso express capital hacia la ciudad de la amistad."),
        ("Chiclayo", "Trujillo", 210, 3.5, 55.0, "Conexión rápida interprovincial por la Panamericana Norte."),
        ("Trujillo", "Chiclayo", 210, 3.5, 55.0, "Salida frecuente desde Trujillo hacia Lambayeque y Chiclayo."),
        ("Chiclayo", "Piura", 215, 3.5, 60.0, "Servicio ejecutivo hacia la tierra del sol eterno."),
        ("Lambayeque", "Cajamarca", 265, 6.0, 85.0, "Ascenso panorámico hacia la sierra norte con cabinas climatizadas."),
        ("Chiclayo", "Tarapoto", 615, 12.0, 150.0, "Travesía interregional costa-selva en bus cama panorámico."),
    ]
    routes = [
        Route(
            origin=o,
            destination=d,
            distance_km=km,
            duration_hours=hrs,
            base_price=price,
            description=desc,
            is_active=True,
        )
        for o, d, km, hrs, price, desc in routes_data
    ]
    db.session.add_all(routes)
    db.session.flush()

    # Schedules for today + next 7 days
    today = date.today()
    slots = [
        (0, 0, "20:30", "08:00", "Andén 1", 135.0, "boarding"),
        (0, 2, "22:00", "09:30", "Andén 2", 165.0, "scheduled"),
        (1, 0, "21:00", "08:30", "Andén 1", 135.0, "scheduled"),
        (2, 1, "08:00", "11:30", "Andén 3", 55.0, "boarding"),
        (2, 2, "16:30", "20:00", "Andén 3", 65.0, "scheduled"),
        (3, 1, "14:00", "17:30", "Andén 4", 55.0, "scheduled"),
        (4, 1, "09:30", "13:00", "Andén 2", 60.0, "scheduled"),
        (5, 0, "07:00", "13:00", "Andén 4", 85.0, "scheduled"),
        (6, 2, "19:00", "07:00", "Andén 1", 150.0, "scheduled"),
    ]

    created_schedules = []
    for day_offset in range(0, 7):
        travel_date = (today + timedelta(days=day_offset)).isoformat()
        for r_idx, b_idx, dep_t, arr_t, plat, price, st in slots:
            status = st if day_offset == 0 else "scheduled"
            sched = Schedule(
                route_id=routes[r_idx].id,
                bus_id=buses[b_idx].id,
                departure_date=travel_date,
                departure_time=dep_t,
                arrival_time=arr_t,
                platform=plat,
                price=price,
                status=status,
                blocked_seats="32" if (r_idx == 0 and day_offset == 0) else "",
            )
            db.session.add(sched)
            created_schedules.append(sched)
    db.session.flush()

    # Realistic initial confirmed bookings so 3D seat map & admin analytics immediately reflect real DB rows
    s0 = created_schedules[0]  # Chiclayo -> Lima today 20:30
    demo_booking_1 = Booking(
        code="LX9A2K4P",
        user_id=customer.id,
        schedule_id=s0.id,
        contact_email=customer.email,
        contact_phone=customer.phone,
        total_amount=270.0,
        currency="PEN",
        status="confirmed",
    )
    db.session.add(demo_booking_1)
    db.session.flush()
    db.session.add_all([
        BookingSeat(booking_id=demo_booking_1.id, seat_number=5, passenger_name="Valeria Quispe Mendoza", passenger_dni="72334455", unit_price=135.0),
        BookingSeat(booking_id=demo_booking_1.id, seat_number=6, passenger_name="Mateo Salazar Ruiz", passenger_dni="71998822", unit_price=135.0),
    ])
    db.session.add(
        Payment(
            booking_id=demo_booking_1.id,
            provider="yape",
            idempotency_key="seed-idem-001",
            external_reference="LMB-LX9A2K4P-INIT",
            operation_code="YP842910",
            amount=270.0,
            currency="PEN",
            status="paid",
            status_detail="Verificado en registro inicial.",
            verified_by=admin.id,
        )
    )

    s1 = created_schedules[1]  # Chiclayo -> Lima today 22:00
    demo_booking_2 = Booking(
        code="LX7Q4M9B",
        user_id=None,
        schedule_id=s1.id,
        contact_email="diego.fernandez@ejemplo.pe",
        contact_phone="987441122",
        total_amount=330.0,
        currency="PEN",
        status="confirmed",
    )
    db.session.add(demo_booking_2)
    db.session.flush()
    db.session.add_all([
        BookingSeat(booking_id=demo_booking_2.id, seat_number=1, passenger_name="Diego Fernández", passenger_dni="46221199", unit_price=165.0),
        BookingSeat(booking_id=demo_booking_2.id, seat_number=2, passenger_name="Lucía Paredes", passenger_dni="47883321", unit_price=165.0),
    ])
    db.session.add(
        Payment(
            booking_id=demo_booking_2.id,
            provider="plin",
            idempotency_key="seed-idem-002",
            external_reference="LMB-LX7Q4M9B-INIT",
            operation_code="PL330118",
            amount=330.0,
            currency="PEN",
            status="awaiting_verification",
            status_detail="Pendiente de verificación por administración.",
        )
    )

    s3 = created_schedules[3]  # Chiclayo -> Trujillo today 08:00
    demo_booking_3 = Booking(
        code="LX3T8N2C",
        user_id=customer.id,
        schedule_id=s3.id,
        contact_email=customer.email,
        contact_phone=customer.phone,
        total_amount=165.0,
        currency="PEN",
        status="confirmed",
    )
    db.session.add(demo_booking_3)
    db.session.flush()
    db.session.add_all([
        BookingSeat(booking_id=demo_booking_3.id, seat_number=9, passenger_name="Valeria Quispe Mendoza", passenger_dni="72334455", unit_price=55.0),
        BookingSeat(booking_id=demo_booking_3.id, seat_number=10, passenger_name="Carlos Huamán", passenger_dni="45661100", unit_price=55.0),
        BookingSeat(booking_id=demo_booking_3.id, seat_number=11, passenger_name="Sofía Díaz", passenger_dni="70123456", unit_price=55.0),
    ])
    db.session.add(
        Payment(
            booking_id=demo_booking_3.id,
            provider="yape",
            idempotency_key="seed-idem-003",
            external_reference="LMB-LX3T8N2C-INIT",
            operation_code="YP993311",
            amount=165.0,
            currency="PEN",
            status="paid",
            status_detail="Verificado en registro inicial.",
            verified_by=admin.id,
        )
    )

    db.session.commit()
