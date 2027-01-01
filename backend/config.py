import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
if not os.getenv("DATABASE_URL"):
    if os.getenv("VERCEL"):
        raise RuntimeError("Configura DATABASE_URL en Vercel antes de iniciar la aplicación.")
    os.makedirs(DATA_DIR, exist_ok=True)

vercel_host = os.getenv("VERCEL_PROJECT_PRODUCTION_URL") or os.getenv("VERCEL_URL")
if os.getenv("VERCEL") and vercel_host:
    public_url = f"https://{vercel_host}"
    for key in ("FRONTEND_URL", "BACKEND_PUBLIC_URL", "CORS_ORIGINS"):
        os.environ.setdefault(key, public_url)


def _normalize_db_url(raw_url: str) -> str:
    if raw_url.startswith("postgres://"):
        return raw_url.replace("postgres://", "postgresql+psycopg2://", 1)
    if raw_url.startswith("postgresql://"):
        return raw_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return raw_url


class Config:
    MAX_CONTENT_LENGTH = 3 * 1024 * 1024
    SECRET_KEY = os.getenv("SECRET_KEY", "llambayec-express-dev-secret-change-in-production-2026")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", SECRET_KEY)
    JWT_ACCESS_EXPIRES = timedelta(hours=int(os.getenv("JWT_EXPIRE_HOURS", "12")))

    DEFAULT_SQLITE = f"sqlite:///{os.path.join(DATA_DIR, 'llambayec.db').replace(os.sep, '/')}"
    SQLALCHEMY_DATABASE_URI = _normalize_db_url(os.getenv("DATABASE_URL", DEFAULT_SQLITE))
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    CORS_ORIGINS = [
        o.strip()
        for o in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
        ).split(",")
        if o.strip()
    ]

    # Real Payment Gateways (set env vars in production)
    MERCADOPAGO_ACCESS_TOKEN = os.getenv("MERCADOPAGO_ACCESS_TOKEN", "").strip()
    MERCADOPAGO_PUBLIC_KEY = os.getenv("MERCADOPAGO_PUBLIC_KEY", "").strip()
    STRIPE_SECRET_KEY = os.getenv("STRIPE_SECRET_KEY", "").strip()
    CULQI_SECRET_KEY = os.getenv("CULQI_SECRET_KEY", "").strip()
    PAYMENT_WEBHOOK_SECRET = os.getenv("PAYMENT_WEBHOOK_SECRET", "").strip()
    STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET", "").strip()
    MERCADOPAGO_WEBHOOK_SECRET = os.getenv("MERCADOPAGO_WEBHOOK_SECRET", "").strip()

    # Explicit opt-in sandbox mode (NEVER silently fakes live charges)
    PAYMENT_SANDBOX_MODE = os.getenv("PAYMENT_SANDBOX_MODE", "false").lower() == "true"

    # SMTP settings for password reset emails
    SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "").strip()
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").strip()
    SMTP_FROM = os.getenv("SMTP_FROM", "no-reply@llambayecexpress.pe").strip()

    # App public URL (used for return URLs and password reset links)
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    BACKEND_PUBLIC_URL = os.getenv("BACKEND_PUBLIC_URL", "http://localhost:5000").rstrip("/")
    CURRENCY = os.getenv("CURRENCY", "PEN")
    ENV = os.getenv("FLASK_ENV", "development")
    ENABLE_DEV_RESET_TOKEN = os.getenv("ENABLE_DEV_RESET_TOKEN", "false").lower() == "true"
