import hashlib
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from functools import wraps

import jwt
from flask import Blueprint, current_app, g, jsonify, request
from typing import Annotated
from pydantic import BaseModel, Field, ValidationError

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
EmailField = Annotated[str, Field(min_length=5, max_length=180, pattern=EMAIL_PATTERN)]
from werkzeug.security import check_password_hash, generate_password_hash

from documents import normalize_doc_type, normalize_document_number, validate_document_number
from models import AuditLog, PasswordResetToken, User, db

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


class RegisterPayload(BaseModel):
    full_name: str = Field(min_length=3, max_length=140)
    email: EmailField
    phone: str = Field(default="", max_length=30)
    dni: str = Field(default="", max_length=20)
    doc_type: str = Field(default="dni", max_length=20)
    password: str = Field(min_length=8, max_length=128)


class LoginPayload(BaseModel):
    email: EmailField
    password: str = Field(min_length=1, max_length=128)


class ProfilePayload(BaseModel):
    full_name: str = Field(min_length=3, max_length=140)
    phone: str = Field(default="", max_length=30)
    dni: str = Field(default="", max_length=20)
    doc_type: str = Field(default="dni", max_length=20)


class ChangePasswordPayload(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class ForgotPasswordPayload(BaseModel):
    email: EmailField


class ResetPasswordPayload(BaseModel):
    token: str = Field(min_length=16, max_length=200)
    new_password: str = Field(min_length=8, max_length=128)


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "ver": user.token_version or 0,
        "iat": int(now.timestamp()),
        "exp": int((now + current_app.config["JWT_ACCESS_EXPIRES"]).timestamp()),
    }
    return jwt.encode(payload, current_app.config["JWT_SECRET_KEY"], algorithm="HS256")


def _extract_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    cookie_token = request.cookies.get("llambayec_token")
    if cookie_token:
        return cookie_token
    return None


def get_current_user_optional() -> User | None:
    token = _extract_token()
    if not token:
        return None
    try:
        payload = jwt.decode(token, current_app.config["JWT_SECRET_KEY"], algorithms=["HS256"])
        user_id = int(payload.get("sub", 0))
    except (jwt.PyJWTError, ValueError, TypeError):
        return None
    user = db.session.get(User, user_id)
    if not user or not user.is_active or payload.get("ver", 0) != (user.token_version or 0):
        return None
    return user


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user_optional()
        if not user:
            return jsonify({"error": "No autorizado. Inicia sesión para continuar."}), 401
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


def require_admin(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user_optional()
        if not user:
            return jsonify({"error": "No autorizado. Inicia sesión para continuar."}), 401
        if user.role != "admin":
            return jsonify({"error": "Acceso denegado. Se requieren privilegios de administrador."}), 403
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


def _send_reset_email(to_email: str, reset_link: str) -> bool:
    host = current_app.config.get("SMTP_HOST")
    if not host:
        return False
    msg = EmailMessage()
    msg["Subject"] = "Recuperación de contraseña - LLAMBAYEC EXPRESS"
    msg["From"] = current_app.config["SMTP_FROM"]
    msg["To"] = to_email
    msg.set_content(
        f"Hola,\n\nSolicitaste restablecer tu contraseña en LLAMBAYEC EXPRESS.\n"
        f"Abre el siguiente enlace (válido por 30 minutos):\n{reset_link}\n\n"
        f"Si no realizaste esta solicitud, ignora este correo."
    )
    try:
        with smtplib.SMTP(host, current_app.config["SMTP_PORT"], timeout=10) as server:
            server.starttls()
            if current_app.config.get("SMTP_USER"):
                server.login(current_app.config["SMTP_USER"], current_app.config["SMTP_PASSWORD"])
            server.send_message(msg)
        return True
    except Exception:
        return False


def _validation_err(exc: ValidationError):
    first = exc.errors()[0]
    field = ".".join(str(p) for p in first.get("loc", []))
    return jsonify({"error": f"Dato inválido en {field}: {first.get('msg', 'revise el campo')}"}), 400


def _normalize_identity_document(dni: str, doc_type: str):
    """Normaliza y valida el documento opcional del usuario. Devuelve (tipo, número, error)."""
    code = normalize_doc_type(doc_type)
    number = normalize_document_number(dni, code)
    if number:
        error = validate_document_number(number, code)
        if error:
            return code, number, error
    return code, number, None


@auth_bp.post("/register")
def register():
    try:
        data = RegisterPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return _validation_err(exc)

    email = data.email.lower().strip()
    if User.query.filter_by(email=email).first():
        return jsonify({"error": "Ya existe una cuenta registrada con ese correo electrónico."}), 409

    doc_type, doc_number, doc_error = _normalize_identity_document(data.dni, data.doc_type)
    if doc_error:
        return jsonify({"error": doc_error}), 400

    user = User(
        full_name=data.full_name.strip(),
        email=email,
        phone=data.phone.strip(),
        dni=doc_number,
        doc_type=doc_type,
        password_hash=generate_password_hash(data.password, method="pbkdf2:sha256", salt_length=16),
        role="user",
    )
    db.session.add(user)
    db.session.flush()
    db.session.add(
        AuditLog(
            actor_id=user.id,
            action="USER_REGISTER",
            entity_type="user",
            entity_id=str(user.id),
            details=f"Registro de cliente {user.email}",
        )
    )
    db.session.commit()

    token = create_access_token(user)
    resp = jsonify({"token": token, "user": user.to_dict()})
    resp.set_cookie(
        "llambayec_token",
        token,
        httponly=True,
        samesite="Lax",
        secure=current_app.config.get("ENV") == "production",
        max_age=int(current_app.config["JWT_ACCESS_EXPIRES"].total_seconds()),
    )
    return resp, 201


@auth_bp.post("/login")
def login():
    try:
        data = LoginPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return _validation_err(exc)

    email = data.email.lower().strip()
    user = User.query.filter_by(email=email).first()
    if not user or not check_password_hash(user.password_hash, data.password):
        return jsonify({"error": "Correo electrónico o contraseña incorrectos."}), 401
    if not user.is_active:
        return jsonify({"error": "Tu cuenta está desactivada. Contacta a soporte."}), 403

    token = create_access_token(user)
    resp = jsonify({"token": token, "user": user.to_dict()})
    resp.set_cookie(
        "llambayec_token",
        token,
        httponly=True,
        samesite="Lax",
        secure=current_app.config.get("ENV") == "production",
        max_age=int(current_app.config["JWT_ACCESS_EXPIRES"].total_seconds()),
    )
    return resp, 200


@auth_bp.post("/logout")
def logout():
    resp = jsonify({"message": "Sesión cerrada correctamente."})
    resp.delete_cookie("llambayec_token")
    return resp, 200


@auth_bp.get("/me")
@require_auth
def me():
    return jsonify({"user": g.current_user.to_dict()})


@auth_bp.put("/profile")
@require_auth
def update_profile():
    try:
        data = ProfilePayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return _validation_err(exc)

    doc_type, doc_number, doc_error = _normalize_identity_document(data.dni, data.doc_type)
    if doc_error:
        return jsonify({"error": doc_error}), 400

    user = g.current_user
    user.full_name = data.full_name.strip()
    user.phone = data.phone.strip()
    user.dni = doc_number
    user.doc_type = doc_type
    db.session.commit()
    return jsonify({"user": user.to_dict(), "message": "Perfil actualizado correctamente."})


@auth_bp.post("/change-password")
@require_auth
def change_password():
    try:
        data = ChangePasswordPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return _validation_err(exc)

    user = g.current_user
    if not check_password_hash(user.password_hash, data.current_password):
        return jsonify({"error": "La contraseña actual no es correcta."}), 400
    user.password_hash = generate_password_hash(data.new_password, method="pbkdf2:sha256", salt_length=16)
    user.token_version = (user.token_version or 0) + 1
    db.session.commit()
    token = create_access_token(user)
    resp = jsonify({"message": "Contraseña actualizada con éxito.", "token": token})
    resp.set_cookie("llambayec_token", token, httponly=True, samesite="Lax",
                    secure=current_app.config.get("ENV") == "production",
                    max_age=int(current_app.config["JWT_ACCESS_EXPIRES"].total_seconds()))
    return resp


@auth_bp.post("/forgot-password")
def forgot_password():
    try:
        data = ForgotPasswordPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return _validation_err(exc)

    user = User.query.filter_by(email=data.email.lower().strip()).first()
    response_payload = {
        "message": "Si el correo existe en nuestra base de datos, recibirás instrucciones para restablecer tu contraseña.",
    }
    if user:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        expires = datetime.now(timezone.utc) + timedelta(minutes=30)
        db.session.add(PasswordResetToken(user_id=user.id, token_hash=token_hash, expires_at=expires))
        db.session.commit()
        reset_link = f"{current_app.config['FRONTEND_URL']}/auth?mode=reset&token={raw_token}"
        sent = _send_reset_email(user.email, reset_link)
        if (not sent and current_app.config.get("ENV") != "production"
                and current_app.config.get("ENABLE_DEV_RESET_TOKEN")
                and request.remote_addr in ("127.0.0.1", "::1")):
            response_payload["dev_reset_token"] = raw_token
            response_payload["dev_notice"] = (
                "SMTP no configurado en este entorno local. Usa este token temporal para probar el flujo real de recuperación."
            )
    return jsonify(response_payload), 200


@auth_bp.post("/reset-password")
def reset_password():
    try:
        data = ResetPasswordPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return _validation_err(exc)

    token_hash = hashlib.sha256(data.token.encode("utf-8")).hexdigest()
    record = PasswordResetToken.query.filter_by(token_hash=token_hash).first()
    if not record:
        return jsonify({"error": "Token de recuperación inválido."}), 400
    if record.used_at is not None:
        return jsonify({"error": "Este token ya fue utilizado."}), 400
    exp = record.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        return jsonify({"error": "El token de recuperación ha expirado."}), 400

    user = db.session.get(User, record.user_id)
    if not user:
        return jsonify({"error": "Usuario no encontrado."}), 404

    user.password_hash = generate_password_hash(data.new_password, method="pbkdf2:sha256", salt_length=16)
    user.token_version = (user.token_version or 0) + 1
    record.used_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"message": "Contraseña restablecida con éxito. Ahora puedes iniciar sesión."})
