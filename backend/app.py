import base64
import binascii
import io
import os
import re
import secrets
import string
from datetime import date, datetime, timedelta, timezone

from flask import Flask, g, jsonify, request, send_file
from flask_cors import CORS
from typing import Annotated
from pydantic import BaseModel, Field, ValidationError, ValidationInfo, field_validator

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
EmailField = Annotated[str, Field(min_length=5, max_length=180, pattern=EMAIL_PATTERN)]
from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from PIL import Image

from auth import auth_bp, get_current_user_optional, require_admin, require_auth
from config import Config
from documents import normalize_doc_type, normalize_document_number, validate_document_number
from models import AuditLog, Booking, BookingSeat, Bus, FooterSettings, Payment, Route, Schedule, SeatDisplaySettings, User, db
from payments import payments_bp
from reports import build_admin_report_excel, build_admin_report_pdf, build_booking_receipt_pdf
from seed import initialize_production_admin, seed_initial_data
from seat_numbering import migrate_fleet_numbering, upper_first_numbers
from booking_access import can_access_booking, guest_token_hash
from rate_limits import retry_after

PERU_TZ = timezone(timedelta(hours=-5))


def departure_is_available(schedule):
    if (schedule.status not in ("scheduled", "boarding") or not schedule.bus
            or schedule.bus.status != "active" or not schedule.route or not schedule.route.is_active):
        return False
    try:
        departure = datetime.fromisoformat(f"{schedule.departure_date}T{schedule.departure_time}").replace(tzinfo=PERU_TZ)
        return departure > datetime.now(PERU_TZ)
    except (ValueError, TypeError):
        return False


def public_schedule_query():
    from sqlalchemy import and_, or_
    now = datetime.now(PERU_TZ)
    today, time = now.date().isoformat(), now.strftime("%H:%M")
    return (Schedule.query.join(Route, Schedule.route_id == Route.id).join(Bus, Schedule.bus_id == Bus.id)
            .filter(Schedule.status.in_(["scheduled", "boarding"]), Route.is_active.is_(True), Bus.status == "active",
                    or_(Schedule.departure_date > today,
                        and_(Schedule.departure_date == today, Schedule.departure_time > time))))


class SeatPassengerPayload(BaseModel):
    seat_number: int = Field(ge=1, le=2147483647)
    passenger_name: str = Field(min_length=2, max_length=140)
    passenger_dni: str = Field(min_length=6, max_length=20)
    passenger_doc_type: str = Field(default="dni", max_length=20)
    passenger_email: str = Field(default="", max_length=180)


class CreateBookingPayload(BaseModel):
    schedule_id: int
    contact_email: EmailField
    contact_phone: str = Field(min_length=6, max_length=30)
    notes: str = Field(default="", max_length=300)
    seats: list[SeatPassengerPayload] = Field(min_length=1, max_length=12)


class BusPayload(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    plate: str = Field(min_length=4, max_length=20)
    model_key: str = Field(default="imperio", pattern="^(imperio|andes|quantum)$")
    brand_model: str = Field(min_length=2, max_length=120)
    service_class: str = Field(default="VIP 160°", max_length=60)
    capacity: int = Field(default=60, ge=1)
    vip_seat_count: int | None = Field(default=None, ge=0)
    color_hex: str = Field(default="#0ea5e9", max_length=12)
    glb_url: str | None = None
    amenities: str = Field(default="Wi-Fi Starlink,Asientos 160°,USB-C,Climatización IA")
    status: str = Field(default="active", pattern="^(active|maintenance|retired)$")


class RoutePayload(BaseModel):
    origin: str = Field(min_length=2, max_length=100)
    destination: str = Field(min_length=2, max_length=100)
    distance_km: int = Field(ge=10, le=5000)
    duration_hours: float = Field(gt=0.2, le=72)
    base_price: float = Field(gt=0, le=10000)
    description: str = Field(default="", max_length=400)
    is_active: bool = True


class SchedulePayload(BaseModel):
    route_id: int
    bus_id: int
    departure_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    departure_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    arrival_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    platform: str = Field(default="Andén 1", max_length=20)
    price: float = Field(ge=0.01, le=10000, allow_inf_nan=False)
    price_first_floor: float | None = Field(default=None, ge=0.01, le=10000, allow_inf_nan=False)
    price_second_floor: float | None = Field(default=None, ge=0.01, le=10000, allow_inf_nan=False)
    status: str = Field(default="scheduled", pattern="^(scheduled|boarding|departed|completed|cancelled)$")

    @field_validator("price", "price_first_floor", "price_second_floor")
    @classmethod
    def validate_price_precision(cls, value):
        if value is not None and round(value, 2) != value:
            raise ValueError("El precio admite hasta dos decimales.")
        return value


DEFAULT_FOOTER_CONTENT = {
    "brand_name": "AgenciadeViajesLlampayec",
    "brand_logo_image": "",
    "company_description": "Servicio de transporte interprovincial que conecta Chiclayo con destinos del norte y la capital.",
    "home_fleet_eyebrow": "Conoce nuestros servicios",
    "home_fleet_title": "Nuestra flota",
    "home_fleet_description": "Conoce las unidades y servicios disponibles para cada ruta.",
    "home_fleet_link_label": "Ver flota",
    "home_fleet_bus_image": "",
    "home_fleet_bus_image_visible": True,
    "home_fleet_bus_alt": "Vista exterior de un autobús de transporte interprovincial en Perú",
    "home_fleet_bus_title": "Transporte interprovincial",
    "home_fleet_bus_caption": "Fotografía referencial · Mmartin 18 / Wikimedia Commons · Dominio público",
    "home_fleet_interior_image": "",
    "home_fleet_interior_image_visible": True,
    "home_fleet_interior_alt": "Asientos de pasajeros en el interior de un autobús",
    "home_fleet_interior_title": "Comodidad durante el recorrido",
    "home_fleet_interior_caption": "Fotografía referencial · ZidaneHartono / Wikimedia Commons · CC BY-SA 4.0",
    "travel_heading": "VIAJES",
    "fleet_link_label": "Nuestra flota",
    "schedules_link_label": "Horarios y salidas",
    "bookings_link_label": "Reservar pasajes",
    "account_link_label": "Mi cuenta y reservas",
    "contact_heading": "CONTACTO CENTRAL",
    "contact_address": "Av. Leguía & Panamericana Norte, Chiclayo",
    "contact_phone": "+51 979 000 123",
    "contact_email": "reservas@llambayecexpress.pe",
    "security_heading": "SEGURIDAD & PAGOS",
    "security_description": "Protección contra pagos duplicados mediante claves de idempotencia, contraseñas cifradas y soporte para Yape, Plin, Mercado Pago y Stripe.",
    "security_badge": "Conexión Protegida",
    "copyright_text": "© 2026 LLAMBAYEC EXPRESS S.A.C. Todos los derechos reservados.",
    "service_status_text": "Reservas y atención en línea",
    "yape_phone": "",
    "yape_holder": "",
    "yape_qr_image": "",
    "plin_phone": "",
    "plin_holder": "",
    "plin_qr_image": "",
}


class FooterContentPayload(BaseModel):
    brand_name: str = Field(min_length=1, max_length=120)
    brand_logo_image: str = Field(default="", max_length=1_400_000)
    company_description: str = Field(min_length=1, max_length=400)
    home_fleet_eyebrow: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_eyebrow"], max_length=80)
    home_fleet_title: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_title"], max_length=100)
    home_fleet_description: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_description"], max_length=240)
    home_fleet_link_label: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_link_label"], max_length=80)
    home_fleet_bus_image: str = Field(default="", max_length=750_000)
    home_fleet_bus_image_visible: bool = True
    home_fleet_bus_alt: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_bus_alt"], max_length=240)
    home_fleet_bus_title: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_bus_title"], max_length=120)
    home_fleet_bus_caption: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_bus_caption"], max_length=300)
    home_fleet_interior_image: str = Field(default="", max_length=750_000)
    home_fleet_interior_image_visible: bool = True
    home_fleet_interior_alt: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_interior_alt"], max_length=240)
    home_fleet_interior_title: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_interior_title"], max_length=120)
    home_fleet_interior_caption: str = Field(default=DEFAULT_FOOTER_CONTENT["home_fleet_interior_caption"], max_length=300)
    travel_heading: str = Field(min_length=1, max_length=80)
    fleet_link_label: str = Field(min_length=1, max_length=80)
    schedules_link_label: str = Field(min_length=1, max_length=80)
    bookings_link_label: str = Field(min_length=1, max_length=80)
    account_link_label: str = Field(min_length=1, max_length=80)
    contact_heading: str = Field(min_length=1, max_length=80)
    contact_address: str = Field(min_length=1, max_length=180)
    contact_phone: str = Field(min_length=1, max_length=40)
    contact_email: str = Field(min_length=1, max_length=180)
    security_heading: str = Field(min_length=1, max_length=80)
    security_description: str = Field(min_length=1, max_length=500)
    security_badge: str = Field(min_length=1, max_length=80)
    copyright_text: str = Field(min_length=1, max_length=180)
    service_status_text: str = Field(min_length=1, max_length=120)
    yape_phone: str = Field(default="", max_length=25)
    yape_holder: str = Field(default="", max_length=120)
    yape_qr_image: str = Field(default="", max_length=350_000)
    plin_phone: str = Field(default="", max_length=25)
    plin_holder: str = Field(default="", max_length=120)
    plin_qr_image: str = Field(default="", max_length=350_000)

    @field_validator("*")
    @classmethod
    def trim_footer_text(cls, value: str | bool, info: ValidationInfo) -> str | bool:
        if isinstance(value, bool):
            return value
        normalized = value.strip()
        if not normalized:
            if info.field_name in {
                "brand_logo_image",
                "home_fleet_bus_image",
                "home_fleet_interior_image",
                "yape_phone",
                "yape_holder",
                "yape_qr_image",
                "plin_phone",
                "plin_holder",
                "plin_qr_image",
            }:
                return ""
            raise ValueError("Este campo no puede quedar vacío.")
        return normalized

    @field_validator("yape_phone", "plin_phone")
    @classmethod
    def validate_merchant_phone(cls, value: str) -> str:
        normalized = value.strip()
        if normalized and not re.fullmatch(r"\+?[0-9][0-9\s()-]{6,18}", normalized):
            raise ValueError("Ingresa un número telefónico válido.")
        return normalized

    @field_validator(
        "brand_logo_image",
        "home_fleet_bus_image",
        "home_fleet_interior_image",
        "yape_qr_image",
        "plin_qr_image",
    )
    @classmethod
    def validate_site_image(cls, value: str, info: ValidationInfo) -> str:
        if not value:
            return ""
        try:
            header, encoded = value.split(",", 1)
            image_bytes = base64.b64decode(encoded, validate=True)
            max_bytes = (
                1024 * 1024
                if info.field_name == "brand_logo_image"
                else 512 * 1024
                if info.field_name in {"home_fleet_bus_image", "home_fleet_interior_image"}
                else 256 * 1024
            )
            if len(image_bytes) > max_bytes:
                raise ValueError("La imagen supera el límite permitido.")
            expected_format = {
                "data:image/png;base64": "PNG",
                "data:image/jpeg;base64": "JPEG",
                "data:image/webp;base64": "WEBP",
                "data:image/bmp;base64": "BMP",
            }.get(header)
            if not expected_format:
                raise ValueError("Usa una imagen BMP, PNG, JPEG o WebP.")
            with Image.open(io.BytesIO(image_bytes), formats=[expected_format]) as image:
                if image.format != expected_format or image.width > 4096 or image.height > 4096:
                    raise ValueError("La imagen debe ser válida y no superar 4096 × 4096 píxeles.")
                image.verify()
        except (ValueError, TypeError, binascii.Error, OSError) as exc:
            raise ValueError("La imagen no es válida o supera el límite permitido.") from exc
        return value


def _generate_booking_code() -> str:
    alphabet = string.ascii_uppercase + string.digits
    for _ in range(12):
        code = "LX" + "".join(secrets.choice(alphabet) for _ in range(6))
        if not Booking.query.filter_by(code=code).first():
            return code
    return "LX" + secrets.token_hex(4).upper()


def _compute_admin_summary() -> dict:
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_start = today_start - timedelta(days=7)
    month_start = today_start - timedelta(days=30)

    paid_payments = Payment.query.filter_by(status="paid").all()

    def _sum_since(dt_start):
        total = 0.0
        for p in paid_payments:
            ref_dt = p.paid_at or p.created_at
            if ref_dt is None:
                continue
            if ref_dt.tzinfo is None:
                ref_dt = ref_dt.replace(tzinfo=timezone.utc)
            if ref_dt >= dt_start:
                total += float(p.amount)
        return round(total, 2)

    revenue_total = round(sum(float(p.amount) for p in paid_payments), 2)
    revenue_daily = _sum_since(today_start)
    revenue_weekly = _sum_since(week_start)
    revenue_monthly = _sum_since(month_start)

    bookings_total = Booking.query.count()
    bookings_confirmed = Booking.query.filter_by(status="confirmed").count()
    bookings_pending = Booking.query.filter_by(status="pending_payment").count()
    bookings_cancelled = Booking.query.filter_by(status="cancelled").count()

    # Daily revenue series (last 7 days)
    daily_series = []
    for i in range(6, -1, -1):
        d = (now - timedelta(days=i)).date()
        day_sum = 0.0
        day_count = 0
        for p in paid_payments:
            ref_dt = p.paid_at or p.created_at
            if ref_dt and ref_dt.date() == d:
                day_sum += float(p.amount)
                day_count += 1
        daily_series.append({
            "date": d.isoformat(),
            "label": d.strftime("%d/%m"),
            "revenue": round(day_sum, 2),
            "sales": day_count,
        })

    # Route performance breakdown
    route_stats = {}
    for b in Booking.query.filter(Booking.status.in_(["confirmed", "pending_payment"])).all():
        if b.schedule and b.schedule.route:
            key = f"{b.schedule.route.origin} → {b.schedule.route.destination}"
            entry = route_stats.setdefault(key, {"route": key, "bookings": 0, "revenue": 0.0, "seats": 0})
            entry["bookings"] += 1
            entry["seats"] += len(b.seats)
            if b.status == "confirmed":
                entry["revenue"] = round(entry["revenue"] + float(b.total_amount), 2)

    return {
        "revenue_total": revenue_total,
        "revenue_daily": revenue_daily,
        "revenue_weekly": revenue_weekly,
        "revenue_monthly": revenue_monthly,
        "bookings_total": bookings_total,
        "bookings_confirmed": bookings_confirmed,
        "bookings_pending": bookings_pending,
        "bookings_cancelled": bookings_cancelled,
        "payments_awaiting": Payment.query.filter_by(status="awaiting_verification").count(),
        "users_total": User.query.count(),
        "buses_total": Bus.query.count(),
        "buses_active": Bus.query.filter_by(status="active").count(),
        "routes_active": Route.query.filter_by(is_active=True).count(),
        "schedules_total": Schedule.query.count(),
        "daily_series": daily_series,
        "route_stats": sorted(route_stats.values(), key=lambda x: x["revenue"], reverse=True)[:8],
    }


def ensure_identity_document_columns():
    """Agrega las columnas de tipo de documento a bases de datos existentes (SQLite/PostgreSQL)."""
    from sqlalchemy import inspect, text

    additions = {
        "users": ("doc_type", "VARCHAR(20) NOT NULL DEFAULT 'dni'"),
        "booking_seats": ("passenger_doc_type", "VARCHAR(20) NOT NULL DEFAULT 'dni'"),
    }
    inspector = inspect(db.engine)
    existing_tables = set(inspector.get_table_names())
    for table, (column, ddl) in additions.items():
        if table not in existing_tables:
            continue
        columns = {col["name"] for col in inspector.get_columns(table)}
        if column in columns:
            continue
        try:
            with db.engine.begin() as connection:
                connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
        except Exception:
            # Otro proceso pudo agregar la columna al mismo tiempo; verificar antes de fallar.
            refreshed = {col["name"] for col in inspect(db.engine).get_columns(table)}
            if column not in refreshed:
                raise


def ensure_bus_seat_numbers_column():
    from sqlalchemy import inspect, text
    for name, sql_type in (("seat_numbers", "JSON"), ("vip_seat_count", "INTEGER"), ("seat_numbering_version", "INTEGER")):
        if name not in {col["name"] for col in inspect(db.engine).get_columns("buses")}:
            try:
                with db.engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE buses ADD COLUMN {name} {sql_type}"))
            except Exception:
                if name not in {col["name"] for col in inspect(db.engine).get_columns("buses")}:
                    raise


def ensure_security_columns():
    from sqlalchemy import inspect, text
    for table, name, ddl in (("users", "token_version", "INTEGER NOT NULL DEFAULT 0"),
                            ("bookings", "guest_access_hash", "VARCHAR(64)")):
        if name not in {col["name"] for col in inspect(db.engine).get_columns(table)}:
            try:
                with db.engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
            except Exception:
                if name not in {col["name"] for col in inspect(db.engine).get_columns(table)}:
                    raise


def ensure_schedule_price_columns():
    from sqlalchemy import inspect, text
    for name in ("price_first_floor", "price_second_floor"):
        if name not in {col["name"] for col in inspect(db.engine).get_columns("schedules")}:
            try:
                with db.engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE schedules ADD COLUMN {name} DOUBLE PRECISION"))
            except Exception:
                if name not in {col["name"] for col in inspect(db.engine).get_columns("schedules")}:
                    raise


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    if app.config["ENV"] == "production":
        for key in ("SECRET_KEY", "JWT_SECRET_KEY"):
            value = app.config[key]
            if len(value) < 32 or value.startswith(("llambayec-express-dev-", "cambia-")):
                raise RuntimeError(f"Configura {key} con una clave aleatoria de al menos 32 caracteres.")
        if app.config["PAYMENT_SANDBOX_MODE"]:
            raise RuntimeError("PAYMENT_SANDBOX_MODE debe estar desactivado en producción.")

    db.init_app(app)
    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
    )

    app.register_blueprint(auth_bp)
    app.register_blueprint(payments_bp)

    @app.before_request
    def protect_cookie_mutations():
        if request.method == "POST":
            wait = retry_after(request.path, request.remote_addr or "unknown")
            if wait:
                response = jsonify({"error": "Demasiados intentos. Inténtalo de nuevo más tarde."})
                response.status_code = 429
                response.headers["Retry-After"] = str(wait)
                return response
        if (request.method in ("POST", "PUT", "PATCH", "DELETE") and request.cookies.get("llambayec_token")
                and not request.headers.get("Authorization", "").startswith("Bearer ")):
            origin = request.headers.get("Origin")
            allowed = set(app.config["CORS_ORIGINS"]) | {request.host_url.rstrip("/")}
            if (origin and origin.rstrip("/") not in allowed) or request.headers.get("Sec-Fetch-Site") == "cross-site" and not origin:
                return jsonify({"error": "Origen de solicitud no permitido."}), 403

    @app.after_request
    def set_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if request.path.startswith(("/api/auth", "/api/bookings", "/api/admin", "/api/payments")):
            response.headers["Cache-Control"] = "no-store"
            response.vary.add("Authorization")
            response.vary.add("Cookie")
        return response

    with app.app_context():
        db.create_all()
        ensure_identity_document_columns()
        ensure_security_columns()
        ensure_schedule_price_columns()
        ensure_bus_seat_numbers_column()
        if db.engine.dialect.name == "postgresql":
            with db.engine.begin() as connection:
                roles = connection.exec_driver_sql(
                    "SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')"
                ).scalars().all()
                for table in ("footer_settings", "seat_display_settings"):
                    connection.exec_driver_sql(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
                    connection.exec_driver_sql(f"REVOKE ALL ON TABLE {table} FROM PUBLIC")
                    for role in roles:
                        connection.exec_driver_sql(f'REVOKE ALL ON TABLE {table} FROM "{role}"')
        if app.config["ENV"] == "production":
            initialize_production_admin()
        else:
            seed_initial_data()
        migrate_fleet_numbering(app.logger)
        if db.session.get(FooterSettings, 1) is None:
            db.session.add(FooterSettings(id=1, content=DEFAULT_FOOTER_CONTENT))
            db.session.commit()
        if db.session.get(SeatDisplaySettings, 1) is None:
            db.session.add(SeatDisplaySettings(id=1, seat_3d_enabled=True))
            db.session.commit()

    # ---------------- HEALTH ----------------
    @app.get("/api/health")
    def health():
        return jsonify({
            "status": "ok",
            "service": "LLAMBAYEC EXPRESS API",
            "database": "connected",
            "today": date.today().isoformat(),
        })

    # ---------------- PUBLIC CATALOG ----------------
    @app.get("/api/site/seat-display")
    def get_seat_display():
        settings = db.session.get(SeatDisplaySettings, 1)
        response = jsonify({"seat_3d_enabled": bool(settings and settings.seat_3d_enabled)})
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.put("/api/admin/site/seat-display")
    @require_admin
    def update_seat_display():
        enabled = (request.get_json(silent=True) or {}).get("seat_3d_enabled")
        if not isinstance(enabled, bool):
            return jsonify({"error": "Indica si el visor 3D está encendido."}), 400
        settings = db.session.get(SeatDisplaySettings, 1)
        if settings is None:
            settings = SeatDisplaySettings(id=1)
            db.session.add(settings)
        settings.seat_3d_enabled = enabled
        db.session.commit()
        return jsonify({"seat_3d_enabled": enabled})

    @app.get("/api/buses")
    def list_buses():
        buses = Bus.query.order_by(Bus.id.asc()).all()
        return jsonify({"buses": [b.to_dict() for b in buses]})

    @app.get("/api/site/footer")
    def get_site_footer():
        settings = db.session.get(FooterSettings, 1)
        content = {**DEFAULT_FOOTER_CONTENT, **(settings.content if settings else {})}
        public_content = {
            key: value
            for key, value in content.items()
            if key not in {"yape_qr_image", "plin_qr_image"}
        }
        return jsonify({"footer": public_content})

    @app.get("/api/routes")
    def list_routes():
        include_all = request.args.get("all") == "1"
        if include_all:
            user = get_current_user_optional()
            if not user or user.role != "admin":
                return jsonify({"error": "Acceso administrativo requerido."}), 403
        q = Route.query
        if not include_all:
            q = q.filter_by(is_active=True)
        routes = q.order_by(Route.origin.asc(), Route.destination.asc()).all()
        origins = sorted(set(r.origin for r in routes))
        destinations = sorted(set(r.destination for r in routes))
        route_rows = []
        for r in routes:
            row = r.to_dict()
            if include_all:
                row["schedules_count"] = r.schedules.count()
            route_rows.append(row)
        return jsonify({
            "routes": route_rows,
            "origins": origins,
            "destinations": destinations,
        })

    @app.get("/api/schedules")
    def list_schedules():
        origin = request.args.get("origin", "").strip()
        destination = request.args.get("destination", "").strip()
        dep_date = request.args.get("date", "").strip()
        include_past = request.args.get("all") == "1"
        if include_past:
            user = get_current_user_optional()
            if not user or user.role != "admin":
                return jsonify({"error": "Acceso administrativo requerido."}), 403

        q = Schedule.query.join(Route, Schedule.route_id == Route.id) if include_past else public_schedule_query()
        if origin:
            q = q.filter(func.lower(Route.origin) == origin.lower())
        if destination:
            q = q.filter(func.lower(Route.destination) == destination.lower())
        if dep_date:
            q = q.filter(Schedule.departure_date == dep_date)
        elif not include_past:
            q = q.filter(Schedule.departure_date >= datetime.now(PERU_TZ).date().isoformat())

        schedules = q.order_by(Schedule.departure_date.asc(), Schedule.departure_time.asc()).limit(100).all()
        if not include_past:
            schedules = [s for s in schedules if departure_is_available(s)]
        return jsonify({"schedules": [s.to_dict(include_seats=False) for s in schedules]})

    @app.get("/api/schedules/<int:schedule_id>")
    def get_schedule_detail(schedule_id: int):
        sched = db.session.get(Schedule, schedule_id)
        if not sched:
            return jsonify({"error": "Horario no encontrado."}), 404
        user = get_current_user_optional()
        if not departure_is_available(sched) and not (user and user.role == "admin"):
            return jsonify({"error": "Este horario ya no está disponible."}), 404
        return jsonify({"schedule": sched.to_dict(include_seats=True)})

    @app.get("/api/terminal/live")
    def terminal_live():
        today_str = datetime.now(PERU_TZ).date().isoformat()
        schedules = (
            public_schedule_query().filter(Schedule.departure_date >= today_str)
            .order_by(Schedule.departure_date.asc(), Schedule.departure_time.asc())
            .limit(12)
            .all()
        )
        schedules = [s for s in schedules if departure_is_available(s)]
        active_buses = Bus.query.filter_by(status="active").count()
        total_passengers = (
            db.session.query(func.count(BookingSeat.id))
            .join(Booking, Booking.id == BookingSeat.booking_id)
            .filter(Booking.status.in_(["confirmed", "pending_payment"]))
            .scalar()
            or 0
        )
        return jsonify({
            "server_time": datetime.now(timezone.utc).isoformat(),
            "departures": [s.to_dict(include_seats=False) for s in schedules],
            "metrics": {
                "active_buses": active_buses,
                "active_platforms": 4,
                "routes_active": Route.query.filter_by(is_active=True).count(),
                "booked_passengers": total_passengers,
            },
        })

    @app.get("/api/payments/qr/<provider>")
    def payment_qr_image(provider: str):
        if provider not in ("yape", "plin"):
            return jsonify({"error": "Proveedor QR no soportado."}), 404
        settings = db.session.get(FooterSettings, 1)
        content = settings.content if settings else {}
        qr_data = content.get(f"{provider}_qr_image", "")
        phone = content.get(f"{provider}_phone", "")
        if not phone or not qr_data:
            return jsonify({"error": f"El QR oficial de {provider.upper()} aún no está configurado."}), 404

        try:
            header, encoded = qr_data.split(",", 1)
            image_bytes = base64.b64decode(encoded, validate=True)
            mimetype = header.removeprefix("data:").removesuffix(";base64")
        except (ValueError, binascii.Error):
            app.logger.exception("QR de pago %s almacenado con formato inválido", provider)
            return jsonify({"error": "El QR de pago configurado no es válido."}), 500
        return send_file(io.BytesIO(image_bytes), mimetype=mimetype, max_age=300)

    # ---------------- BOOKINGS ----------------
    @app.post("/api/bookings")
    def create_booking():
        try:
            data = CreateBookingPayload(**(request.get_json(silent=True) or {}))
        except ValidationError as exc:
            first = exc.errors()[0]
            return jsonify({"error": f"Revisa los datos de la reserva ({first.get('loc', [''])[0]}): {first.get('msg', '')}"}), 400

        # Serialize seat allocation for the same departure.
        from sqlalchemy import select, text
        if db.engine.dialect.name == "sqlite":
            db.session.execute(text("BEGIN IMMEDIATE"))
        sched = db.session.execute(select(Schedule).where(Schedule.id == data.schedule_id).with_for_update()).scalar_one_or_none()
        if not sched:
            return jsonify({"error": "El horario seleccionado no existe."}), 404
        if not departure_is_available(sched):
            return jsonify({"error": "Este horario ya no acepta nuevas reservas."}), 400

        requested_seats = [s.seat_number for s in data.seats]
        if len(requested_seats) != len(set(requested_seats)):
            return jsonify({"error": "No puedes seleccionar el mismo asiento más de una vez."}), 400

        passenger_docs = []
        for s in data.seats:
            doc_type = normalize_doc_type(s.passenger_doc_type)
            doc_number = normalize_document_number(s.passenger_dni, doc_type)
            doc_error = validate_document_number(doc_number, doc_type)
            if doc_error:
                return jsonify({"error": f"Asiento #{s.seat_number}: {doc_error}"}), 400
            passenger_docs.append((doc_type, doc_number))

        capacity = sched.bus.capacity if sched.bus else 32
        valid_numbers = set(sched.bus.seat_number_list() if sched.bus else range(1, capacity + 1))
        out_of_range = [sn for sn in requested_seats if sn not in valid_numbers]
        if out_of_range:
            return jsonify({"error": f"Asientos no disponibles en esta unidad: {out_of_range}"}), 400

        # Real conflict check against database inside transaction
        occupied = set(sched.occupied_seat_list())
        blocked = set(sched.blocked_seat_list())
        conflict = sorted(set(requested_seats) & (occupied | blocked))
        if conflict:
            return jsonify({
                "error": f"Los asientos {', '.join(map(str, conflict))} ya están ocupados o bloqueados. Elige otros asientos.",
                "conflict_seats": conflict,
            }), 409

        user = get_current_user_optional()
        guest_token = secrets.token_urlsafe(32) if not user else None
        seat_prices = {s.seat_number: sched.seat_price(s.seat_number) for s in data.seats}
        total = round(sum(seat_prices.values()), 2)

        booking = Booking(
            code=_generate_booking_code(),
            user_id=user.id if user else None,
            guest_access_hash=guest_token_hash(guest_token) if guest_token else None,
            schedule_id=sched.id,
            contact_email=data.contact_email.lower().strip(),
            contact_phone=data.contact_phone.strip(),
            total_amount=total,
            currency=app.config["CURRENCY"],
            status="pending_payment",
            notes=data.notes.strip(),
        )
        db.session.add(booking)
        db.session.flush()

        for s, (doc_type, doc_number) in zip(data.seats, passenger_docs):
            db.session.add(
                BookingSeat(
                    booking_id=booking.id,
                    seat_number=s.seat_number,
                    passenger_name=s.passenger_name.strip(),
                    passenger_dni=doc_number,
                    passenger_doc_type=doc_type,
                    passenger_email=s.passenger_email.strip(),
                    unit_price=seat_prices[s.seat_number],
                )
            )
        db.session.add(
            AuditLog(
                actor_id=user.id if user else None,
                action="BOOKING_CREATE",
                entity_type="booking",
                entity_id=booking.code,
                details=f"Asientos {requested_seats} | Total {total} {booking.currency}",
            )
        )
        db.session.commit()
        return jsonify({"booking": booking.to_dict(), "access_token": guest_token}), 201

    @app.get("/api/bookings/mine")
    @require_auth
    def my_bookings():
        bookings = (
            Booking.query.filter_by(user_id=g.current_user.id)
            .order_by(Booking.created_at.desc())
            .all()
        )
        return jsonify({"bookings": [b.to_dict() for b in bookings]})

    @app.get("/api/bookings/lookup/<code>")
    def lookup_booking(code: str):
        booking = Booking.query.filter_by(code=code.upper().strip()).first()
        if not booking:
            return jsonify({"error": "No se encontró ninguna reserva con ese código."}), 404
        if not can_access_booking(booking):
            return jsonify({"error": "No autorizado para ver esta reserva."}), 403
        return jsonify({"booking": booking.to_dict()})

    @app.post("/api/bookings/<int:booking_id>/cancel")
    @require_auth
    def cancel_booking(booking_id: int):
        booking = db.session.get(Booking, booking_id)
        if not booking:
            return jsonify({"error": "Reserva no encontrada."}), 404
        if booking.user_id != g.current_user.id and g.current_user.role != "admin":
            return jsonify({"error": "No autorizado para cancelar esta reserva."}), 403
        if booking.status == "cancelled":
            return jsonify({"error": "La reserva ya estaba cancelada."}), 400
        booking.status = "cancelled"
        db.session.add(
            AuditLog(
                actor_id=g.current_user.id,
                action="BOOKING_CANCEL",
                entity_type="booking",
                entity_id=booking.code,
                details="Reserva cancelada y asientos liberados.",
            )
        )
        db.session.commit()
        return jsonify({"booking": booking.to_dict(), "message": "Reserva cancelada y asientos liberados."})

    @app.get("/api/bookings/<code>/receipt.pdf")
    def download_receipt_pdf(code: str):
        booking = Booking.query.filter_by(code=code.upper().strip()).first()
        if not booking:
            return jsonify({"error": "Reserva no encontrada."}), 404
        if not can_access_booking(booking):
            return jsonify({"error": "No autorizado para descargar este comprobante."}), 403
        pdf_io = build_booking_receipt_pdf(booking)
        return send_file(
            pdf_io,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"comprobante-llambayec-{booking.code}.pdf",
        )

    # ---------------- ADMIN PANEL ----------------
    @app.get("/api/admin/dashboard")
    @require_admin
    def admin_dashboard():
        summary = _compute_admin_summary()
        recent_logs = AuditLog.query.order_by(AuditLog.created_at.desc()).limit(15).all()
        return jsonify({
            "summary": summary,
            "logs": [l.to_dict() for l in recent_logs],
        })

    @app.delete("/api/admin/summary")
    @require_admin
    def admin_clear_summary():
        try:
            deleted_payments = Payment.query.delete(synchronize_session=False)
            deleted_seats = BookingSeat.query.delete(synchronize_session=False)
            deleted_bookings = Booking.query.delete(synchronize_session=False)
            deleted_logs = AuditLog.query.delete(synchronize_session=False)
            db.session.add(
                AuditLog(
                    actor_id=g.current_user.id,
                    action="SUMMARY_CLEAR",
                    entity_type="summary",
                    entity_id="all",
                    details=(
                        f"Resumen reiniciado: {deleted_bookings} reservas, {deleted_payments} pagos "
                        f"y {deleted_logs} registros de actividad eliminados."
                    ),
                )
            )
            db.session.commit()
        except SQLAlchemyError:
            db.session.rollback()
            app.logger.exception("No se pudo borrar el resumen")
            return jsonify({"error": "No se pudo borrar el resumen. Inténtalo nuevamente."}), 500
        return jsonify({
            "message": "Resumen borrado. Las reservas, pagos y movimientos fueron eliminados.",
            "deleted": {
                "bookings": deleted_bookings,
                "payments": deleted_payments,
                "booking_seats": deleted_seats,
                "logs": deleted_logs,
            },
        })

    @app.get("/api/admin/site/footer")
    @require_admin
    def admin_get_site_footer():
        settings = db.session.get(FooterSettings, 1)
        return jsonify({"footer": {**DEFAULT_FOOTER_CONTENT, **(settings.content if settings else {})}})

    @app.put("/api/admin/site/footer")
    @require_admin
    def admin_update_site_footer():
        try:
            payload = FooterContentPayload.model_validate(request.get_json(silent=True) or {})
        except ValidationError as exc:
            details = [
                {"field": ".".join(str(part) for part in error["loc"]), "message": error["msg"]}
                for error in exc.errors()
            ]
            return jsonify({"error": "Revisa los campos del pie de página.", "details": details}), 400

        settings = db.session.get(FooterSettings, 1)
        if settings is None:
            settings = FooterSettings(id=1, content=payload.model_dump())
            db.session.add(settings)
        else:
            settings.content = payload.model_dump()
        settings.updated_by = g.current_user.id

        try:
            db.session.commit()
        except SQLAlchemyError:
            db.session.rollback()
            app.logger.exception("No se pudo guardar la configuración del pie de página")
            return jsonify({"error": "No se pudo guardar el pie de página. Inténtalo nuevamente."}), 500

        return jsonify({"footer": settings.content})

    # Admin Buses CRUD
    @app.post("/api/admin/buses")
    @require_admin
    def admin_create_bus():
        try:
            data = BusPayload(**(request.get_json(silent=True) or {}))
        except ValidationError as exc:
            return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400
        if Bus.query.filter_by(plate=data.plate.upper().strip()).first():
            return jsonify({"error": "Ya existe un autobús con esa placa."}), 409
        if data.vip_seat_count is not None and data.vip_seat_count > data.capacity:
            return jsonify({"error": "Los asientos VIP no pueden superar la capacidad total."}), 400
        vip_count = data.vip_seat_count if data.vip_seat_count is not None else min(12, data.capacity)
        bus = Bus(
            name=data.name.strip(),
            plate=data.plate.upper().strip(),
            model_key=data.model_key,
            brand_model=data.brand_model.strip(),
            service_class=data.service_class.strip(),
            capacity=data.capacity,
            vip_seat_count=vip_count,
            seat_numbers=upper_first_numbers(data.capacity, vip_count),
            seat_numbering_version=1,
            color_hex=data.color_hex.strip(),
            glb_url=data.glb_url,
            amenities=data.amenities,
            status=data.status,
        )
        db.session.add(bus)
        db.session.commit()
        return jsonify({"bus": bus.to_dict()}), 201

    @app.put("/api/admin/buses/<int:bus_id>")
    @require_admin
    def admin_update_bus(bus_id: int):
        bus = db.session.get(Bus, bus_id)
        if not bus:
            return jsonify({"error": "Autobús no encontrado."}), 404
        try:
            data = BusPayload(**(request.get_json(silent=True) or {}))
        except ValidationError as exc:
            return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400
        other = Bus.query.filter(Bus.plate == data.plate.upper().strip(), Bus.id != bus_id).first()
        if other:
            return jsonify({"error": "Otra unidad ya usa esa placa."}), 409
        vip_count = data.vip_seat_count if data.vip_seat_count is not None else min(bus.vip_count(), data.capacity)
        if vip_count > data.capacity:
            return jsonify({"error": "Los asientos VIP no pueden superar la capacidad total."}), 400
        previous = bus.seat_number_list()
        previous_vip = bus.vip_count()
        numbers = previous[:previous_vip][:vip_count]
        upper = previous[previous_vip:][:data.capacity - vip_count]
        candidate = max(previous, default=0) + 1
        used = set(previous)
        def append_new_seats(target, count):
            nonlocal candidate
            while len(target) < count:
                if candidate > 2147483647:
                    candidate = 1
                while candidate in used:
                    candidate += 1
                    if candidate > 2147483647:
                        candidate = 1
                target.append(candidate)
                used.add(candidate)
                candidate += 1
        append_new_seats(numbers, vip_count)
        append_new_seats(upper, data.capacity - vip_count)
        numbers.extend(upper)
        valid_numbers = set(numbers)
        for schedule in bus.schedules.all():
            occupied = schedule.occupied_seat_list()
            removed = (set(occupied) | set(schedule.blocked_seat_list())) - valid_numbers
            if removed:
                return jsonify({
                    "error": (
                        f"No se puede reducir la capacidad a {data.capacity}: el horario #{schedule.id} "
                        f"({schedule.departure_date} {schedule.departure_time}) tiene una reserva o bloqueo en el asiento #{min(removed)}."
                    )
                }), 409
        bus.name = data.name.strip()
        bus.plate = data.plate.upper().strip()
        bus.model_key = data.model_key
        bus.brand_model = data.brand_model.strip()
        bus.service_class = data.service_class.strip()
        bus.capacity = data.capacity
        bus.vip_seat_count = vip_count
        bus.seat_numbers = numbers
        bus.color_hex = data.color_hex.strip()
        bus.glb_url = data.glb_url
        bus.amenities = data.amenities
        bus.status = data.status
        for schedule in bus.schedules.all():
            kept_blocked = [seat for seat in schedule.blocked_seat_list() if seat in valid_numbers]
            schedule.blocked_seats = ",".join(map(str, kept_blocked))
        db.session.commit()
        return jsonify({"bus": bus.to_dict()})

    @app.put("/api/admin/buses/<int:bus_id>/seat-numbers")
    @require_admin
    def admin_update_seat_numbers(bus_id: int):
        bus = db.session.get(Bus, bus_id)
        if not bus:
            return jsonify({"error": "Autobús no encontrado."}), 404
        numbers = (request.get_json(silent=True) or {}).get("seat_numbers")
        if (not isinstance(numbers, list) or len(numbers) != bus.capacity
                or any(type(n) is not int or not 1 <= n <= 2147483647 for n in numbers)
                or len(set(numbers)) != len(numbers)):
            return jsonify({"error": "Ingresa un número entero positivo único para cada asiento."}), 400
        previous = bus.seat_number_list()
        moved = {old for i, old in enumerate(previous) if numbers[i] != old}
        for schedule in bus.schedules.all():
            protected = set(schedule.occupied_seat_list()) | set(schedule.blocked_seat_list())
            conflict = sorted(moved & protected)
            if conflict:
                return jsonify({"error": f"El asiento #{conflict[0]} tiene una reserva o bloqueo en el horario #{schedule.id}. Su número debe conservarse."}), 409
        bus.seat_numbers = numbers
        db.session.commit()
        return jsonify({"bus": bus.to_dict()})

    @app.post("/api/admin/buses/<int:bus_id>/standard-numbering")
    @require_admin
    def admin_standard_numbering(bus_id: int):
        bus = db.session.get(Bus, bus_id)
        if not bus:
            return jsonify({"error": "Autobús no encontrado."}), 404
        if bus.seat_numbering_version is not None:
            return jsonify({"error": "Esta unidad ya tiene la numeración aplicada."}), 409
        migrate_fleet_numbering(app.logger, bus_id)
        db.session.refresh(bus)
        if bus.seat_numbering_version is None:
            return jsonify({"error": "Hay reservas o bloqueos en posiciones fuera de los 12 asientos VIP o 48 del segundo piso. Revisa esta unidad antes de migrarla."}), 409
        return jsonify({"bus": bus.to_dict()})

    @app.delete("/api/admin/buses/<int:bus_id>")
    @require_admin
    def admin_delete_bus(bus_id: int):
        bus = db.session.get(Bus, bus_id)
        if not bus:
            return jsonify({"error": "Autobús no encontrado."}), 404
        if bus.schedules.count() > 0:
            return jsonify({"error": "Este autobús tiene horarios asignados. Cámbialo a estado 'retired' o elimina sus horarios primero."}), 409
        db.session.delete(bus)
        db.session.commit()
        return jsonify({"message": "Autobús eliminado."})

    # Admin Routes CRUD
    @app.post("/api/admin/routes")
    @require_admin
    def admin_create_route():
        try:
            data = RoutePayload(**(request.get_json(silent=True) or {}))
        except ValidationError as exc:
            return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400
        route = Route(
            origin=data.origin.strip(),
            destination=data.destination.strip(),
            distance_km=data.distance_km,
            duration_hours=data.duration_hours,
            base_price=data.base_price,
            description=data.description.strip(),
            is_active=data.is_active,
        )
        db.session.add(route)
        db.session.commit()
        return jsonify({"route": route.to_dict()}), 201

    @app.put("/api/admin/routes/<int:route_id>")
    @require_admin
    def admin_update_route(route_id: int):
        route = db.session.get(Route, route_id)
        if not route:
            return jsonify({"error": "Ruta no encontrada."}), 404
        try:
            data = RoutePayload(**(request.get_json(silent=True) or {}))
        except ValidationError as exc:
            return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400
        route.origin = data.origin.strip()
        route.destination = data.destination.strip()
        route.distance_km = data.distance_km
        route.duration_hours = data.duration_hours
        route.base_price = data.base_price
        route.description = data.description.strip()
        route.is_active = data.is_active
        db.session.commit()
        return jsonify({"route": route.to_dict()})

    @app.delete("/api/admin/routes/<int:route_id>")
    @require_admin
    def admin_delete_route(route_id: int):
        route = db.session.get(Route, route_id)
        if not route:
            return jsonify({"error": "Ruta no encontrada."}), 404
        route_name = f"{route.origin} → {route.destination}"
        schedule_ids = [s.id for s in route.schedules.all()]
        if schedule_ids:
            active_bookings = Booking.query.filter(
                Booking.schedule_id.in_(schedule_ids),
                Booking.status.in_(["pending_payment", "confirmed"]),
            ).count()
            if active_bookings:
                return jsonify({
                    "error": (
                        f"No se puede borrar la ruta: tiene {active_bookings} reserva(s) activa(s) en sus horarios. "
                        "Cancela esas reservas o borra el resumen primero."
                    )
                }), 409
            booking_ids = [b.id for b in Booking.query.filter(Booking.schedule_id.in_(schedule_ids)).all()]
            if booking_ids:
                Payment.query.filter(Payment.booking_id.in_(booking_ids)).delete(synchronize_session=False)
                BookingSeat.query.filter(BookingSeat.booking_id.in_(booking_ids)).delete(synchronize_session=False)
                Booking.query.filter(Booking.id.in_(booking_ids)).delete(synchronize_session=False)
            Schedule.query.filter(Schedule.id.in_(schedule_ids)).delete(synchronize_session=False)
        Route.query.filter_by(id=route_id).delete(synchronize_session=False)
        db.session.add(
            AuditLog(
                actor_id=g.current_user.id,
                action="ROUTE_DELETE",
                entity_type="route",
                entity_id=str(route_id),
                details=f"Ruta eliminada: {route_name} ({len(schedule_ids)} horarios).",
            )
        )
        db.session.commit()
        if schedule_ids:
            return jsonify({
                "message": f"Ruta eliminada junto con {len(schedule_ids)} horario(s).",
                "deleted_schedules": len(schedule_ids),
            })
        return jsonify({"message": "Ruta eliminada.", "deleted_schedules": 0})

    # Admin Schedules CRUD & Seat Blocking
    @app.post("/api/admin/schedules")
    @require_admin
    def admin_create_schedule():
        try:
            data = SchedulePayload(**(request.get_json(silent=True) or {}))
        except ValidationError as exc:
            return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400
        if not db.session.get(Route, data.route_id) or not db.session.get(Bus, data.bus_id):
            return jsonify({"error": "Ruta o autobús inválido."}), 400
        sched = Schedule(
            route_id=data.route_id,
            bus_id=data.bus_id,
            departure_date=data.departure_date,
            departure_time=data.departure_time,
            arrival_time=data.arrival_time,
            platform=data.platform.strip(),
            price=data.price,
            price_first_floor=data.price_first_floor,
            price_second_floor=data.price_second_floor,
            status=data.status,
        )
        db.session.add(sched)
        db.session.commit()
        return jsonify({"schedule": sched.to_dict(include_seats=True)}), 201

    @app.put("/api/admin/schedules/<int:schedule_id>")
    @require_admin
    def admin_update_schedule(schedule_id: int):
        sched = db.session.get(Schedule, schedule_id)
        if not sched:
            return jsonify({"error": "Horario no encontrado."}), 404
        payload = request.get_json(silent=True) or {}
        editable_fields = {
            "route_id", "bus_id", "departure_date", "departure_time",
            "arrival_time", "platform", "price", "price_first_floor", "price_second_floor", "status",
        }
        if any(key in payload for key in editable_fields):
            merged = {
                "route_id": payload.get("route_id", sched.route_id),
                "bus_id": payload.get("bus_id", sched.bus_id),
                "departure_date": payload.get("departure_date", sched.departure_date),
                "departure_time": payload.get("departure_time", sched.departure_time),
                "arrival_time": payload.get("arrival_time", sched.arrival_time),
                "platform": payload.get("platform", sched.platform),
                "price": payload.get("price", sched.price),
                "price_first_floor": payload.get("price_first_floor", sched.price_first_floor),
                "price_second_floor": payload.get("price_second_floor", sched.price_second_floor),
                "status": payload.get("status", sched.status),
            }
            try:
                data = SchedulePayload.model_validate(merged)
            except ValidationError as exc:
                return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400
            new_route = db.session.get(Route, data.route_id)
            new_bus = db.session.get(Bus, data.bus_id)
            if not new_route or not new_bus:
                return jsonify({"error": "Ruta o autobús inválido."}), 400
            occupied = sched.occupied_seat_list()
            missing = set(occupied) - set(new_bus.seat_number_list())
            if missing:
                return jsonify({
                    "error": (
                        f"El autobús {new_bus.name} solo tiene {new_bus.capacity} asientos, "
                        f"pero este horario tiene una reserva en el asiento #{min(missing)}."
                    )
                }), 409
            sched.route_id = data.route_id
            sched.bus_id = data.bus_id
            sched.bus = new_bus
            sched.departure_date = data.departure_date
            sched.departure_time = data.departure_time
            sched.arrival_time = data.arrival_time
            sched.platform = data.platform.strip() or "Andén 1"
            sched.price = data.price
            sched.price_first_floor = data.price_first_floor
            sched.price_second_floor = data.price_second_floor
            sched.status = data.status
            kept_blocked = [seat for seat in sched.blocked_seat_list() if seat in new_bus.seat_number_list()]
            sched.blocked_seats = ",".join(map(str, kept_blocked))
        if "blocked_seats" in payload and isinstance(payload["blocked_seats"], list):
            valid = set(sched.bus.seat_number_list() if sched.bus else range(1, 33))
            occupied_set = set(sched.occupied_seat_list())
            clean = sorted(set(
                int(x) for x in payload["blocked_seats"]
                if str(x).isdigit() and int(x) in valid
            ))
            if occupied_set.intersection(clean):
                return jsonify({"error": "No puedes bloquear asientos que ya tienen una reserva activa."}), 409
            sched.blocked_seats = ",".join(map(str, clean))
        db.session.commit()
        return jsonify({"schedule": sched.to_dict(include_seats=True)})

    @app.delete("/api/admin/schedules/<int:schedule_id>")
    @require_admin
    def admin_delete_schedule(schedule_id: int):
        sched = db.session.get(Schedule, schedule_id)
        if not sched:
            return jsonify({"error": "Horario no encontrado."}), 404
        active_bookings = Booking.query.filter(
            Booking.schedule_id == schedule_id,
            Booking.status.in_(["pending_payment", "confirmed"]),
        ).count()
        if active_bookings:
            return jsonify({
                "error": (
                    f"No se puede borrar el horario: tiene {active_bookings} reserva(s) activa(s). "
                    "Cancélalas primero o borra el resumen."
                )
            }), 409
        label = (
            f"{sched.route.origin} → {sched.route.destination} "
            f"{sched.departure_date} {sched.departure_time}"
            if sched.route
            else f"Horario #{schedule_id}"
        )
        booking_ids = [b.id for b in Booking.query.filter(Booking.schedule_id == schedule_id).all()]
        if booking_ids:
            Payment.query.filter(Payment.booking_id.in_(booking_ids)).delete(synchronize_session=False)
            BookingSeat.query.filter(BookingSeat.booking_id.in_(booking_ids)).delete(synchronize_session=False)
            Booking.query.filter(Booking.id.in_(booking_ids)).delete(synchronize_session=False)
        Schedule.query.filter_by(id=schedule_id).delete(synchronize_session=False)
        db.session.add(
            AuditLog(
                actor_id=g.current_user.id,
                action="SCHEDULE_DELETE",
                entity_type="schedule",
                entity_id=str(schedule_id),
                details=f"Horario eliminado: {label}.",
            )
        )
        db.session.commit()
        if booking_ids:
            return jsonify({
                "message": f"Horario eliminado junto con {len(booking_ids)} reserva(s) cancelada(s).",
                "deleted_cancelled_bookings": len(booking_ids),
            })
        return jsonify({"message": "Horario eliminado.", "deleted_cancelled_bookings": 0})

    # Admin Bookings, Payments, Passengers, Users
    @app.get("/api/admin/bookings")
    @require_admin
    def admin_bookings():
        bookings = Booking.query.order_by(Booking.created_at.desc()).limit(200).all()
        return jsonify({"bookings": [b.to_dict() for b in bookings]})

    @app.get("/api/admin/payments")
    @require_admin
    def admin_payments():
        payments = Payment.query.order_by(Payment.created_at.desc()).limit(200).all()
        return jsonify({"payments": [p.to_dict() for p in payments]})

    @app.get("/api/admin/passengers")
    @require_admin
    def admin_passengers():
        rows = (
            db.session.query(BookingSeat, Booking)
            .join(Booking, Booking.id == BookingSeat.booking_id)
            .order_by(Booking.created_at.desc())
            .limit(250)
            .all()
        )
        passengers = []
        for seat, booking in rows:
            sched = booking.schedule
            passengers.append({
                "id": seat.id,
                "passenger_name": seat.passenger_name,
                "passenger_dni": seat.passenger_dni,
                "passenger_doc_type": seat.passenger_doc_type or "dni",
                "passenger_email": seat.passenger_email or booking.contact_email,
                "seat_number": seat.seat_number,
                "booking_code": booking.code,
                "booking_status": booking.status,
                "route": f"{sched.route.origin} → {sched.route.destination}" if sched and sched.route else "-",
                "departure_date": sched.departure_date if sched else "",
                "departure_time": sched.departure_time if sched else "",
            })
        return jsonify({"passengers": passengers})

    @app.get("/api/admin/users")
    @require_admin
    def admin_users():
        users = User.query.order_by(User.created_at.desc()).all()
        return jsonify({"users": [u.to_dict() for u in users]})

    @app.put("/api/admin/users/<int:user_id>")
    @require_admin
    def admin_update_user(user_id: int):
        user = db.session.get(User, user_id)
        if not user:
            return jsonify({"error": "Usuario no encontrado."}), 404
        payload = request.get_json(silent=True) or {}
        if user.id == g.current_user.id and payload.get("role") == "user":
            return jsonify({"error": "No puedes quitarte tus propios privilegios."}), 400
        if "is_active" in payload and not isinstance(payload["is_active"], bool):
            return jsonify({"error": "El estado debe ser verdadero o falso."}), 400
        old_role, old_active = user.role, user.is_active
        if "role" in payload and payload["role"] in ("user", "admin"):
            user.role = payload["role"]
        if "is_active" in payload:
            if user.id == g.current_user.id and not bool(payload["is_active"]):
                return jsonify({"error": "No puedes desactivar tu propia cuenta."}), 400
            user.is_active = bool(payload["is_active"])
        if old_role == "admin" and old_active and (user.role != "admin" or not user.is_active):
            if User.query.filter(User.role == "admin", User.is_active.is_(True), User.id != user.id).count() == 0:
                db.session.rollback()
                return jsonify({"error": "Debe quedar al menos un administrador activo."}), 400
        if user.role != old_role or user.is_active != old_active:
            user.token_version = (user.token_version or 0) + 1
        db.session.commit()
        return jsonify({"user": user.to_dict()})

    @app.delete("/api/admin/users/<int:user_id>")
    @require_admin
    def admin_delete_user(user_id: int):
        user = db.session.get(User, user_id)
        if not user:
            return jsonify({"error": "Usuario no encontrado."}), 404
        if user.id == g.current_user.id:
            return jsonify({"error": "No puedes eliminar tu propia cuenta."}), 400
        if user.role == "admin" and user.is_active:
            active_admins = User.query.filter_by(role="admin", is_active=True).count()
            if active_admins <= 1:
                return jsonify({"error": "No puedes eliminar al último administrador activo."}), 400
        email = user.email
        Booking.query.filter_by(user_id=user_id).update({"user_id": None}, synchronize_session=False)
        Payment.query.filter_by(verified_by=user_id).update({"verified_by": None}, synchronize_session=False)
        AuditLog.query.filter_by(actor_id=user_id).update({"actor_id": None}, synchronize_session=False)
        User.query.filter_by(id=user_id).delete(synchronize_session=False)
        db.session.add(
            AuditLog(
                actor_id=g.current_user.id,
                action="USER_DELETE",
                entity_type="user",
                entity_id=str(user_id),
                details=f"Usuario eliminado: {email}.",
            )
        )
        db.session.commit()
        return jsonify({"message": "Usuario eliminado."})

    # Admin Reports Export (PDF & Excel)
    @app.get("/api/admin/reports/pdf")
    @require_admin
    def admin_report_pdf():
        summary = _compute_admin_summary()
        bookings = Booking.query.order_by(Booking.created_at.desc()).all()
        pdf_io = build_admin_report_pdf(summary, bookings)
        return send_file(
            pdf_io,
            mimetype="application/pdf",
            as_attachment=True,
            download_name=f"reporte-llambayec-{date.today().isoformat()}.pdf",
        )

    @app.get("/api/admin/reports/excel")
    @require_admin
    def admin_report_excel():
        summary = _compute_admin_summary()
        bookings = Booking.query.order_by(Booking.created_at.desc()).all()
        payments = Payment.query.order_by(Payment.created_at.desc()).all()
        buses = Bus.query.order_by(Bus.id.asc()).all()
        xlsx_io = build_admin_report_excel(summary, bookings, payments, buses)
        return send_file(
            xlsx_io,
            mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            as_attachment=True,
            download_name=f"reporte-llambayec-{date.today().isoformat()}.xlsx",
        )

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=port, debug=os.getenv("FLASK_DEBUG") == "1")
