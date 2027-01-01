-- ==========================================================
-- LLAMBAYEC EXPRESS — Esquema PostgreSQL / Supabase
-- Ejecuta este script en el SQL Editor de Supabase si deseas
-- usar Supabase Postgres como base de datos de producción.
-- ==========================================================

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  full_name VARCHAR(140) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  phone VARCHAR(30),
  dni VARCHAR(20),
  password_hash VARCHAR(255) NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0,
  role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buses (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  plate VARCHAR(20) NOT NULL UNIQUE,
  model_key VARCHAR(40) NOT NULL DEFAULT 'imperio',
  brand_model VARCHAR(120) NOT NULL,
  service_class VARCHAR(60) NOT NULL DEFAULT 'VIP 160°',
  capacity INTEGER NOT NULL DEFAULT 32,
  seat_numbers JSON,
  vip_seat_count INTEGER,
  seat_numbering_version INTEGER,
  color_hex VARCHAR(12) NOT NULL DEFAULT '#0ea5e9',
  glb_url VARCHAR(255),
  amenities TEXT NOT NULL DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE buses ADD COLUMN IF NOT EXISTS seat_numbers JSON;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS vip_seat_count INTEGER;
ALTER TABLE buses ADD COLUMN IF NOT EXISTS seat_numbering_version INTEGER;

CREATE TABLE IF NOT EXISTS routes (
  id SERIAL PRIMARY KEY,
  origin VARCHAR(100) NOT NULL,
  destination VARCHAR(100) NOT NULL,
  distance_km INTEGER NOT NULL DEFAULT 400,
  duration_hours DOUBLE PRECISION NOT NULL DEFAULT 6.0,
  base_price DOUBLE PRECISION NOT NULL DEFAULT 90.0,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS schedules (
  id SERIAL PRIMARY KEY,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE RESTRICT,
  departure_date VARCHAR(10) NOT NULL,
  departure_time VARCHAR(5) NOT NULL,
  arrival_time VARCHAR(5) NOT NULL,
  platform VARCHAR(20) NOT NULL DEFAULT 'Andén 1',
  price DOUBLE PRECISION NOT NULL,
  price_first_floor DOUBLE PRECISION,
  price_second_floor DOUBLE PRECISION,
  status VARCHAR(30) NOT NULL DEFAULT 'scheduled',
  blocked_seats TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  code VARCHAR(24) NOT NULL UNIQUE,
  guest_access_hash VARCHAR(64),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  schedule_id INTEGER NOT NULL REFERENCES schedules(id) ON DELETE RESTRICT,
  contact_email VARCHAR(180) NOT NULL,
  contact_phone VARCHAR(30) NOT NULL,
  total_amount DOUBLE PRECISION NOT NULL,
  currency VARCHAR(6) NOT NULL DEFAULT 'PEN',
  status VARCHAR(30) NOT NULL DEFAULT 'pending_payment',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS guest_access_hash VARCHAR(64);

CREATE TABLE IF NOT EXISTS booking_seats (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  seat_number INTEGER NOT NULL,
  passenger_name VARCHAR(140) NOT NULL,
  passenger_dni VARCHAR(20) NOT NULL,
  passenger_email VARCHAR(180),
  unit_price DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  provider VARCHAR(40) NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  external_reference VARCHAR(140),
  operation_code VARCHAR(80),
  amount DOUBLE PRECISION NOT NULL,
  currency VARCHAR(6) NOT NULL DEFAULT 'PEN',
  status VARCHAR(30) NOT NULL DEFAULT 'pending',
  checkout_url VARCHAR(500),
  status_detail VARCHAR(255),
  raw_metadata TEXT,
  verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(50),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS footer_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  content JSONB NOT NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO footer_settings (id, content)
VALUES (
  1,
  '{
    "brand_name": "LLAMBAYEC EXPRESS",
    "company_description": "Servicio de transporte interprovincial que conecta Chiclayo con destinos del norte y la capital.",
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
    "service_status_text": "Reservas y atención en línea"
  }'::jsonb
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE footer_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE footer_settings FROM PUBLIC, anon, authenticated;

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS price_first_floor DOUBLE PRECISION;
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS price_second_floor DOUBLE PRECISION;

CREATE TABLE IF NOT EXISTS seat_display_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seat_3d_enabled BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO seat_display_settings (id, seat_3d_enabled) VALUES (1, TRUE)
ON CONFLICT (id) DO NOTHING;
ALTER TABLE seat_display_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE seat_display_settings FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_schedules_date ON schedules(departure_date);
CREATE INDEX IF NOT EXISTS idx_bookings_code ON bookings(code);
CREATE INDEX IF NOT EXISTS idx_payments_idem ON payments(idempotency_key);
