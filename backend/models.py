from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()


def utcnow():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(140), nullable=False)
    email = db.Column(db.String(180), unique=True, nullable=False, index=True)
    phone = db.Column(db.String(30), nullable=True)
    dni = db.Column(db.String(20), nullable=True)
    doc_type = db.Column(db.String(20), nullable=False, default="dni")  # dni | pasaporte | ce
    password_hash = db.Column(db.String(255), nullable=False)
    token_version = db.Column(db.Integer, nullable=False, default=0)
    role = db.Column(db.String(20), nullable=False, default="user")  # 'user' | 'admin'
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    bookings = db.relationship("Booking", back_populates="user", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "full_name": self.full_name,
            "email": self.email,
            "phone": self.phone or "",
            "dni": self.dni or "",
            "doc_type": self.doc_type or "dni",
            "role": self.role,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class PasswordResetToken(db.Model):
    __tablename__ = "password_reset_tokens"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = db.Column(db.String(128), unique=True, nullable=False, index=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    used_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)


class FooterSettings(db.Model):
    __tablename__ = "footer_settings"

    id = db.Column(db.Integer, primary_key=True, default=1)
    content = db.Column(db.JSON, nullable=False)
    updated_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class SeatDisplaySettings(db.Model):
    __tablename__ = "seat_display_settings"

    id = db.Column(db.Integer, primary_key=True)
    seat_3d_enabled = db.Column(db.Boolean, nullable=False, default=True)


class Bus(db.Model):
    __tablename__ = "buses"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    plate = db.Column(db.String(20), unique=True, nullable=False, index=True)
    model_key = db.Column(db.String(40), nullable=False, default="imperio")  # imperio | andes | quantum
    brand_model = db.Column(db.String(120), nullable=False)
    service_class = db.Column(db.String(60), nullable=False, default="VIP 160°")
    capacity = db.Column(db.Integer, nullable=False, default=60)
    vip_seat_count = db.Column(db.Integer, nullable=True)
    seat_numbers = db.Column(db.JSON, nullable=True)  # Physical seat order; displayed numbers
    seat_numbering_version = db.Column(db.Integer, nullable=True)
    color_hex = db.Column(db.String(12), nullable=False, default="#0ea5e9")
    glb_url = db.Column(db.String(255), nullable=True)
    amenities = db.Column(db.Text, nullable=False, default="Wi-Fi Starlink,Asientos 160°,Pantallas 4K,USB-C,Climatización IA,Baño Químico")
    status = db.Column(db.String(30), nullable=False, default="active")  # active | maintenance | retired
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    schedules = db.relationship("Schedule", back_populates="bus", lazy="dynamic")

    def vip_count(self):
        if self.vip_seat_count is None:
            return min(12, self.capacity)
        return max(0, min(self.vip_seat_count, self.capacity))

    def seat_number_list(self):
        values = self.seat_numbers
        if isinstance(values, list) and len(values) == self.capacity and all(type(n) is int and 1 <= n <= 2147483647 for n in values) and len(set(values)) == len(values):
            return values
        return list(range(1, self.capacity + 1))

    def seat_floor(self, number):
        """Los números guardados siguen el orden físico, primero piso 1 y luego piso 2."""
        try:
            return 1 if self.seat_number_list().index(number) < self.vip_count() else 2
        except ValueError:
            return None

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "plate": self.plate,
            "model_key": self.model_key,
            "brand_model": self.brand_model,
            "service_class": self.service_class,
            "capacity": self.capacity,
            "vip_seat_count": self.vip_count(),
            "seat_numbers": self.seat_number_list(),
            "numbering_pending": self.seat_numbering_version is None,
            "color_hex": self.color_hex,
            "glb_url": self.glb_url,
            "amenities": [a.strip() for a in (self.amenities or "").split(",") if a.strip()],
            "status": self.status,
        }


class Route(db.Model):
    __tablename__ = "routes"

    id = db.Column(db.Integer, primary_key=True)
    origin = db.Column(db.String(100), nullable=False, index=True)
    destination = db.Column(db.String(100), nullable=False, index=True)
    distance_km = db.Column(db.Integer, nullable=False, default=400)
    duration_hours = db.Column(db.Float, nullable=False, default=6.0)
    base_price = db.Column(db.Float, nullable=False, default=90.0)
    description = db.Column(db.Text, nullable=True)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    schedules = db.relationship("Schedule", back_populates="route", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "origin": self.origin,
            "destination": self.destination,
            "distance_km": self.distance_km,
            "duration_hours": self.duration_hours,
            "base_price": round(float(self.base_price), 2),
            "description": self.description or "",
            "is_active": self.is_active,
        }


class Schedule(db.Model):
    __tablename__ = "schedules"

    id = db.Column(db.Integer, primary_key=True)
    route_id = db.Column(db.Integer, db.ForeignKey("routes.id", ondelete="CASCADE"), nullable=False, index=True)
    bus_id = db.Column(db.Integer, db.ForeignKey("buses.id", ondelete="RESTRICT"), nullable=False, index=True)
    departure_date = db.Column(db.String(10), nullable=False, index=True)  # YYYY-MM-DD
    departure_time = db.Column(db.String(5), nullable=False)  # HH:MM
    arrival_time = db.Column(db.String(5), nullable=False)  # HH:MM
    platform = db.Column(db.String(20), nullable=False, default="Andén 1")
    price = db.Column(db.Float, nullable=False)
    price_first_floor = db.Column(db.Float, nullable=True)
    price_second_floor = db.Column(db.Float, nullable=True)
    status = db.Column(db.String(30), nullable=False, default="scheduled")  # scheduled | boarding | departed | completed | cancelled
    blocked_seats = db.Column(db.Text, nullable=False, default="")  # comma-separated ints controlled by admin
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    route = db.relationship("Route", back_populates="schedules")
    bus = db.relationship("Bus", back_populates="schedules")
    bookings = db.relationship("Booking", back_populates="schedule", lazy="dynamic")

    def floor_price(self, floor):
        price = self.price_first_floor if floor == 1 else self.price_second_floor
        return round(float(self.price if price is None else price), 2)

    def seat_price(self, number):
        floor = self.bus.seat_floor(number) if self.bus else None
        return self.floor_price(floor or 2)

    def blocked_seat_list(self):
        out = []
        for token in (self.blocked_seats or "").split(","):
            token = token.strip()
            if token.isdigit():
                out.append(int(token))
        return sorted(set(out))

    def occupied_seat_list(self):
        rows = (
            db.session.query(BookingSeat.seat_number)
            .join(Booking, Booking.id == BookingSeat.booking_id)
            .filter(
                Booking.schedule_id == self.id,
                Booking.status.in_(["pending_payment", "confirmed"]),
            )
            .all()
        )
        return sorted(set(r[0] for r in rows))

    def to_dict(self, include_seats=False):
        occupied = self.occupied_seat_list()
        blocked = self.blocked_seat_list()
        unavailable = set(occupied) | set(blocked)
        capacity = self.bus.capacity if self.bus else 32
        data = {
            "id": self.id,
            "route_id": self.route_id,
            "bus_id": self.bus_id,
            "origin": self.route.origin if self.route else "",
            "destination": self.route.destination if self.route else "",
            "distance_km": self.route.distance_km if self.route else 0,
            "duration_hours": self.route.duration_hours if self.route else 0,
            "departure_date": self.departure_date,
            "departure_time": self.departure_time,
            "arrival_time": self.arrival_time,
            "platform": self.platform,
            "price": min(self.floor_price(floor) for floor in (
                ([1] if self.bus and self.bus.vip_count() else []) +
                ([2] if not self.bus or self.bus.capacity > self.bus.vip_count() else [])
            ) or [2]),
            "price_first_floor": self.floor_price(1),
            "price_second_floor": self.floor_price(2),
            "status": self.status,
            "bus": self.bus.to_dict() if self.bus else None,
            "capacity": capacity,
            "available_count": max(0, capacity - len(unavailable)),
            "occupied_count": len(occupied),
            "blocked_count": len(blocked),
        }
        if include_seats:
            data["occupied_seats"] = occupied
            data["blocked_seats"] = blocked
            numbers = self.bus.seat_number_list() if self.bus else []
            vip_count = self.bus.vip_count() if self.bus else 0
            floors = {str(n): 1 if index < vip_count else 2 for index, n in enumerate(numbers)}
            data["seat_floors"] = floors
            data["seat_prices"] = {n: self.floor_price(floor) for n, floor in floors.items()}
        return data


class Booking(db.Model):
    __tablename__ = "bookings"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(24), unique=True, nullable=False, index=True)
    guest_access_hash = db.Column(db.String(64), nullable=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    schedule_id = db.Column(db.Integer, db.ForeignKey("schedules.id", ondelete="RESTRICT"), nullable=False, index=True)
    contact_email = db.Column(db.String(180), nullable=False)
    contact_phone = db.Column(db.String(30), nullable=False)
    total_amount = db.Column(db.Float, nullable=False)
    currency = db.Column(db.String(6), nullable=False, default="PEN")
    status = db.Column(db.String(30), nullable=False, default="pending_payment")  # pending_payment | confirmed | cancelled | refunded
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    user = db.relationship("User", back_populates="bookings")
    schedule = db.relationship("Schedule", back_populates="bookings")
    seats = db.relationship("BookingSeat", back_populates="booking", cascade="all, delete-orphan")
    payments = db.relationship("Payment", back_populates="booking", cascade="all, delete-orphan", order_by="Payment.created_at.desc()")

    def to_dict(self):
        latest_payment = self.payments[0] if self.payments else None
        return {
            "id": self.id,
            "code": self.code,
            "user_id": self.user_id,
            "schedule_id": self.schedule_id,
            "schedule": self.schedule.to_dict(include_seats=False) if self.schedule else None,
            "contact_email": self.contact_email,
            "contact_phone": self.contact_phone,
            "total_amount": round(float(self.total_amount), 2),
            "currency": self.currency,
            "status": self.status,
            "notes": self.notes or "",
            "seats": [s.to_dict() for s in sorted(self.seats, key=lambda x: x.seat_number)],
            "latest_payment": latest_payment.to_dict() if latest_payment else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class BookingSeat(db.Model):
    __tablename__ = "booking_seats"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False, index=True)
    seat_number = db.Column(db.Integer, nullable=False)
    passenger_name = db.Column(db.String(140), nullable=False)
    passenger_dni = db.Column(db.String(20), nullable=False)
    passenger_doc_type = db.Column(db.String(20), nullable=False, default="dni")  # dni | pasaporte | ce
    passenger_email = db.Column(db.String(180), nullable=True)
    unit_price = db.Column(db.Float, nullable=False)

    booking = db.relationship("Booking", back_populates="seats")

    def to_dict(self):
        return {
            "id": self.id,
            "seat_number": self.seat_number,
            "passenger_name": self.passenger_name,
            "passenger_dni": self.passenger_dni,
            "passenger_doc_type": self.passenger_doc_type or "dni",
            "passenger_email": self.passenger_email or "",
            "unit_price": round(float(self.unit_price), 2),
        }


class Payment(db.Model):
    __tablename__ = "payments"

    id = db.Column(db.Integer, primary_key=True)
    booking_id = db.Column(db.Integer, db.ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False, index=True)
    provider = db.Column(db.String(40), nullable=False)  # yape | plin | mercadopago | stripe | culqi | sandbox
    idempotency_key = db.Column(db.String(120), unique=True, nullable=False, index=True)
    external_reference = db.Column(db.String(140), nullable=True, index=True)
    operation_code = db.Column(db.String(80), nullable=True)  # e.g., Yape/Plin operation code submitted by user
    amount = db.Column(db.Float, nullable=False)
    currency = db.Column(db.String(6), nullable=False, default="PEN")
    status = db.Column(db.String(30), nullable=False, default="pending")  # pending | awaiting_verification | paid | failed | rejected | refunded
    checkout_url = db.Column(db.String(500), nullable=True)
    status_detail = db.Column(db.String(255), nullable=True)
    raw_metadata = db.Column(db.Text, nullable=True)
    verified_by = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    paid_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    booking = db.relationship("Booking", back_populates="payments")

    def to_dict(self):
        return {
            "id": self.id,
            "booking_id": self.booking_id,
            "booking_code": self.booking.code if self.booking else None,
            "provider": self.provider,
            "idempotency_key": self.idempotency_key,
            "external_reference": self.external_reference,
            "operation_code": self.operation_code or "",
            "amount": round(float(self.amount), 2),
            "currency": self.currency,
            "status": self.status,
            "checkout_url": self.checkout_url,
            "status_detail": self.status_detail or "",
            "paid_at": self.paid_at.isoformat() if self.paid_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class AuditLog(db.Model):
    __tablename__ = "audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = db.Column(db.String(80), nullable=False)
    entity_type = db.Column(db.String(50), nullable=False)
    entity_id = db.Column(db.String(50), nullable=True)
    details = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "actor_id": self.actor_id,
            "action": self.action,
            "entity_type": self.entity_type,
            "entity_id": self.entity_id,
            "details": self.details or "",
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
