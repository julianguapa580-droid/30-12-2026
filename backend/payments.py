import hashlib
import hmac
import re
import time
import uuid
from datetime import datetime, timezone

import httpx
from flask import Blueprint, current_app, g, jsonify, request
from pydantic import BaseModel, Field, ValidationError

from auth import require_admin
from booking_access import can_access_booking
from models import AuditLog, Booking, FooterSettings, Payment, db

payments_bp = Blueprint("payments", __name__, url_prefix="/api/payments")


class InitiatePaymentPayload(BaseModel):
    booking_id: int
    provider: str = Field(pattern="^(yape|plin|mercadopago|stripe|culqi|sandbox)$")
    idempotency_key: str = Field(min_length=8, max_length=120)
    operation_code: str = Field(default="", max_length=80)


class VerifyManualPaymentPayload(BaseModel):
    decision: str = Field(pattern="^(approve|reject)$")
    note: str = Field(default="", max_length=255)


def get_payment_capabilities():
    cfg = current_app.config
    settings = db.session.get(FooterSettings, 1)
    content = settings.content if settings else {}
    yape_phone = content.get("yape_phone", "")
    plin_phone = content.get("plin_phone", "")
    return {
        "currency": cfg["CURRENCY"],
        "sandbox_enabled": bool(cfg["PAYMENT_SANDBOX_MODE"]),
        "providers": {
            "yape": {
                "enabled": bool(yape_phone and content.get("yape_qr_image")),
                "mode": "manual_qr_verification",
                "phone": yape_phone,
                "holder": content.get("yape_holder", ""),
                "label": "Yape (QR + Verificación)",
            },
            "plin": {
                "enabled": bool(plin_phone and content.get("plin_qr_image")),
                "mode": "manual_qr_verification",
                "holder": content.get("plin_holder", ""),
                "phone": plin_phone,
                "label": "Plin (QR + Verificación)",
            },
            "mercadopago": {
                "enabled": bool(cfg["MERCADOPAGO_ACCESS_TOKEN"] and (cfg["MERCADOPAGO_WEBHOOK_SECRET"] or cfg["PAYMENT_WEBHOOK_SECRET"])),
                "mode": "api_checkout",
                "label": "Mercado Pago (Tarjetas / Yape API)",
            },
            "stripe": {
                "enabled": bool(cfg["STRIPE_SECRET_KEY"] and (cfg["STRIPE_WEBHOOK_SECRET"] or cfg["PAYMENT_WEBHOOK_SECRET"])),
                "mode": "api_checkout",
                "label": "Stripe (Tarjetas Internacionales)",
            },
            "culqi": {
                "enabled": False,
                "mode": "unavailable",
                "label": "Culqi Perú (integración pendiente)",
            },
            "sandbox": {
                "enabled": bool(cfg["PAYMENT_SANDBOX_MODE"]),
                "mode": "sandbox_testing",
                "label": "Modo Prueba (Solo desarrollo)",
            },
        },
    }


@payments_bp.get("/config")
def payment_config():
    return jsonify(get_payment_capabilities())


@payments_bp.post("/initiate")
def initiate_payment():
    try:
        data = InitiatePaymentPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return jsonify({"error": f"Datos de pago inválidos: {exc.errors()[0].get('msg', '')}"}), 400

    booking = db.session.get(Booking, data.booking_id)
    if not booking:
        return jsonify({"error": "Reserva no encontrada."}), 404
    if not can_access_booking(booking):
        return jsonify({"error": "No autorizado para pagar esta reserva."}), 403
    existing = Payment.query.filter_by(idempotency_key=data.idempotency_key).first()
    if existing:
        if existing.booking_id != booking.id or existing.provider != data.provider:
            return jsonify({"error": "La clave de operación ya está en uso."}), 409
        return jsonify({"payment": existing.to_dict(), "booking": booking.to_dict(),
                        "duplicate_prevented": True, "message": "Se devolvió la transacción existente."}), 200
    if booking.status == "cancelled":
        return jsonify({"error": "No se puede pagar una reserva cancelada."}), 400
    if booking.status == "confirmed":
        return jsonify({"error": "Esta reserva ya está confirmada y pagada."}), 409

    # Prevent multiple active paid payments on the same booking
    paid_existing = Payment.query.filter_by(booking_id=booking.id, status="paid").first()
    if paid_existing:
        return jsonify({"error": "Esta reserva ya registra un pago aprobado."}), 409
    active_payment = Payment.query.filter(
        Payment.booking_id == booking.id,
        Payment.status.in_(("pending", "awaiting_verification")),
    ).first()
    if active_payment:
        return jsonify({"error": "Esta reserva ya tiene un pago pendiente. Consulta su estado antes de iniciar otro.",
                        "payment": active_payment.to_dict()}), 409

    cfg = current_app.config
    amount = round(float(booking.total_amount), 2)
    currency = booking.currency or cfg["CURRENCY"]
    ext_ref = f"LMB-{booking.code}-{uuid.uuid4().hex[:6].upper()}"

    provider = data.provider

    # 1. Yape / Plin: Honest manual QR verification flow
    if provider in ("yape", "plin"):
        settings = db.session.get(FooterSettings, 1)
        content = settings.content if settings else {}
        if not content.get(f"{provider}_phone") or not content.get(f"{provider}_qr_image"):
            return jsonify({
                "error": f"{provider.upper()} no está listo: el administrador debe configurar el número y subir el QR oficial de cobro."
            }), 503
        op_code = data.operation_code.strip()
        if not op_code or len(op_code) < 4:
            return jsonify({
                "error": f"Ingresa el código de operación de {provider.upper()} (mínimo 4 caracteres) después de transferir."
            }), 400
        payment = Payment(
            booking_id=booking.id,
            provider=provider,
            idempotency_key=data.idempotency_key,
            external_reference=ext_ref,
            operation_code=op_code,
            amount=amount,
            currency=currency,
            status="awaiting_verification",
            status_detail=(
                f"Operación {provider.upper()} #{op_code} registrada. "
                "Pendiente de verificación por el equipo administrativo."
            ),
        )
        db.session.add(payment)
        db.session.commit()
        return jsonify({
            "payment": payment.to_dict(),
            "booking": booking.to_dict(),
            "message": (
                f"Pago {provider.upper()} registrado y pendiente de verificación. "
                "Un administrador confirmará la operación para emitir el comprobante final."
            ),
        }), 201

    # 2. Mercado Pago real API checkout preference
    if provider == "mercadopago":
        token = cfg["MERCADOPAGO_ACCESS_TOKEN"]
        if not (cfg["MERCADOPAGO_WEBHOOK_SECRET"] or cfg["PAYMENT_WEBHOOK_SECRET"]):
            return jsonify({"error": "Configura MERCADOPAGO_WEBHOOK_SECRET para confirmar pagos de forma segura."}), 503
        if not token:
            return jsonify({
                "error": "Mercado Pago no está configurado. Agrega MERCADOPAGO_ACCESS_TOKEN en backend/.env para habilitar pagos reales."
            }), 503
        try:
            mp_payload = {
                "items": [
                    {
                        "title": f"Pasaje LLAMBAYEC EXPRESS {booking.code}",
                        "quantity": 1,
                        "unit_price": amount,
                        "currency_id": currency,
                    }
                ],
                "external_reference": ext_ref,
                "payer": {"email": booking.contact_email},
                "back_urls": {
                    "success": f"{cfg['FRONTEND_URL']}/reservas?payment=success&code={booking.code}",
                    "failure": f"{cfg['FRONTEND_URL']}/reservas?payment=failure&code={booking.code}",
                    "pending": f"{cfg['FRONTEND_URL']}/reservas?payment=pending&code={booking.code}",
                },
                "auto_return": "approved",
                "notification_url": f"{cfg['BACKEND_PUBLIC_URL']}/api/payments/webhook/mercadopago",
            }
            with httpx.Client(timeout=15.0) as client:
                res = client.post(
                    "https://api.mercadopago.com/checkout/preferences",
                    headers={
                        "Authorization": f"Bearer {token}",
                        "X-Idempotency-Key": data.idempotency_key,
                        "Content-Type": "application/json",
                    },
                    json=mp_payload,
                )
            if res.status_code not in (200, 201):
                return jsonify({"error": f"Error de Mercado Pago ({res.status_code}): {res.text[:200]}"}), 502
            body = res.json()
            checkout_url = body.get("init_point") or body.get("sandbox_init_point")
            payment = Payment(
                booking_id=booking.id,
                provider="mercadopago",
                idempotency_key=data.idempotency_key,
                external_reference=str(body.get("id", ext_ref)),
                amount=amount,
                currency=currency,
                status="pending",
                checkout_url=checkout_url,
                status_detail="Redirige al checkout seguro de Mercado Pago para completar el pago.",
            )
            db.session.add(payment)
            db.session.commit()
            return jsonify({"payment": payment.to_dict(), "booking": booking.to_dict(), "checkout_url": checkout_url}), 201
        except Exception as exc:
            return jsonify({"error": f"No se pudo conectar con Mercado Pago: {str(exc)}"}), 502

    # 3. Stripe real Checkout Session API
    if provider == "stripe":
        secret = cfg["STRIPE_SECRET_KEY"]
        if not (cfg["STRIPE_WEBHOOK_SECRET"] or cfg["PAYMENT_WEBHOOK_SECRET"]):
            return jsonify({"error": "Configura STRIPE_WEBHOOK_SECRET para confirmar pagos de forma segura."}), 503
        if not secret:
            return jsonify({
                "error": "Stripe no está configurado. Agrega STRIPE_SECRET_KEY en backend/.env para habilitar pagos con tarjeta."
            }), 503
        try:
            unit_amount = int(round(amount * 100))
            form_data = {
                "mode": "payment",
                "success_url": f"{cfg['FRONTEND_URL']}/reservas?payment=success&code={booking.code}",
                "cancel_url": f"{cfg['FRONTEND_URL']}/reservas?payment=cancelled&code={booking.code}",
                "customer_email": booking.contact_email,
                "client_reference_id": booking.code,
                "line_items[0][quantity]": "1",
                "line_items[0][price_data][currency]": currency.lower(),
                "line_items[0][price_data][unit_amount]": str(unit_amount),
                "line_items[0][price_data][product_data][name]": f"Pasaje LLAMBAYEC EXPRESS {booking.code}",
            }
            with httpx.Client(timeout=15.0) as client:
                res = client.post(
                    "https://api.stripe.com/v1/checkout/sessions",
                    headers={
                        "Authorization": f"Bearer {secret}",
                        "Idempotency-Key": data.idempotency_key,
                    },
                    data=form_data,
                )
            if res.status_code not in (200, 201):
                return jsonify({"error": f"Error de Stripe ({res.status_code}): {res.text[:200]}"}), 502
            body = res.json()
            checkout_url = body.get("url")
            payment = Payment(
                booking_id=booking.id,
                provider="stripe",
                idempotency_key=data.idempotency_key,
                external_reference=body.get("id", ext_ref),
                amount=amount,
                currency=currency,
                status="pending",
                checkout_url=checkout_url,
                status_detail="Redirige al checkout seguro de Stripe para completar el pago.",
            )
            db.session.add(payment)
            db.session.commit()
            return jsonify({"payment": payment.to_dict(), "booking": booking.to_dict(), "checkout_url": checkout_url}), 201
        except Exception as exc:
            return jsonify({"error": f"No se pudo conectar con Stripe: {str(exc)}"}), 502

    # 4. Culqi API check
    if provider == "culqi":
        if not cfg["CULQI_SECRET_KEY"]:
            return jsonify({
                "error": "Culqi no está configurado. Agrega CULQI_SECRET_KEY en backend/.env para cobrar con Culqi Perú."
            }), 503
        return jsonify({
            "error": "Culqi requiere un token de tarjeta generado por Culqi Checkout en frontend. Configura CULQI_PUBLIC_KEY y realiza el cargo con el token."
        }), 501

    # 5. Explicit opt-in Sandbox Testing Mode
    if provider == "sandbox":
        if not cfg["PAYMENT_SANDBOX_MODE"]:
            return jsonify({
                "error": "El modo de prueba está desactivado. Usa Yape/Plin o configura una pasarela real (PAYMENT_SANDBOX_MODE=true solo para desarrollo)."
            }), 403
        payment = Payment(
            booking_id=booking.id,
            provider="sandbox",
            idempotency_key=data.idempotency_key,
            external_reference=ext_ref,
            amount=amount,
            currency=currency,
            status="paid",
            status_detail="MODO PRUEBA LOCAL (PAYMENT_SANDBOX_MODE=true) — Sin cargo monetario real.",
            paid_at=datetime.now(timezone.utc),
        )
        booking.status = "confirmed"
        db.session.add(payment)
        db.session.commit()
        return jsonify({
            "payment": payment.to_dict(),
            "booking": booking.to_dict(),
            "message": "Pago de prueba confirmado en entorno local (sin cargo real).",
        }), 201

    return jsonify({"error": "Proveedor de pago no soportado."}), 400


def _valid_webhook_signature(provider, raw_body):
    cfg = current_app.config
    secret = cfg.get("STRIPE_WEBHOOK_SECRET" if provider == "stripe" else "MERCADOPAGO_WEBHOOK_SECRET") or cfg.get("PAYMENT_WEBHOOK_SECRET")
    if not secret:
        return False
    try:
        if provider == "stripe":
            parts = [part.split("=", 1) for part in request.headers.get("Stripe-Signature", "").split(",") if "=" in part]
            timestamp = next(value for key, value in parts if key == "t")
            if abs(time.time() - int(timestamp)) > 300:
                return False
            signed = timestamp.encode() + b"." + raw_body
            signatures = [value for key, value in parts if key == "v1"]
        else:
            parts = dict(part.strip().split("=", 1) for part in request.headers.get("x-signature", "").split(",") if "=" in part)
            timestamp = parts["ts"]
            data_id = request.args.get("data.id", "").lower()
            request_id = request.headers.get("x-request-id", "")
            if not re.fullmatch(r"[0-9]+", data_id) or not request_id or not timestamp.isdigit():
                return False
            signed = f"id:{data_id};request-id:{request_id};ts:{timestamp};".encode()
            signatures = [parts["v1"]]
        expected = hmac.new(secret.encode(), signed, hashlib.sha256).hexdigest()
        return any(hmac.compare_digest(expected, sig) for sig in signatures)
    except (ValueError, KeyError, StopIteration, TypeError):
        return False


def _record_verified_payment(payment, amount, currency, provider):
    if not payment or not payment.booking:
        return
    if round(float(amount), 2) != round(payment.amount, 2) or str(currency).upper() != payment.currency.upper():
        current_app.logger.warning("Importe o moneda incorrectos en webhook %s", provider)
        return
    if payment.status == "paid":
        return
    payment.status = "paid"
    payment.paid_at = datetime.now(timezone.utc)
    if payment.booking.status == "pending_payment":
        payment.booking.status = "confirmed"
        payment.status_detail = f"Confirmado por webhook de {provider}."
    else:
        payment.status_detail = "Pago recibido para una reserva no activa. Requiere revisión y posible devolución."
        current_app.logger.warning("Pago recibido para reserva no activa: %s", payment.booking.code)
    db.session.commit()


@payments_bp.post("/webhook/<provider>")
def payment_webhook(provider: str):
    if provider not in ("stripe", "mercadopago"):
        return jsonify({"error": "Proveedor desconocido."}), 404
    raw_body = request.get_data()
    if not _valid_webhook_signature(provider, raw_body):
        return jsonify({"error": "Firma de webhook inválida o sin configurar."}), 401
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Notificación inválida."}), 400
    if provider == "stripe":
        if payload.get("type") in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
            session = (payload.get("data") or {}).get("object") or {}
            if session.get("payment_status") == "paid" and session.get("amount_total") is not None:
                payment = Payment.query.filter_by(external_reference=session.get("id"), provider="stripe").first()
                _record_verified_payment(payment, session["amount_total"] / 100, session.get("currency"), provider)
    else:
        payment_id = request.args["data.id"]
        token = current_app.config["MERCADOPAGO_ACCESS_TOKEN"]
        if not token:
            return jsonify({"error": "Mercado Pago no configurado."}), 503
        try:
            with httpx.Client(timeout=12.0) as client:
                response = client.get(f"https://api.mercadopago.com/v1/payments/{payment_id}",
                                      headers={"Authorization": f"Bearer {token}"})
            response.raise_for_status()
            result = response.json()
        except (httpx.HTTPError, ValueError):
            current_app.logger.exception("No se pudo verificar el pago de Mercado Pago")
            return jsonify({"error": "No se pudo verificar el pago."}), 502
        reference = str(result.get("external_reference") or "")
        match = re.fullmatch(r"LMB-([A-Z0-9]+)-[A-F0-9]+", reference)
        if result.get("status") == "approved" and match and result.get("transaction_amount") is not None:
            booking = Booking.query.filter_by(code=match.group(1)).first()
            if booking:
                payment = Payment.query.filter_by(booking_id=booking.id, provider="mercadopago").order_by(Payment.id.desc()).first()
                _record_verified_payment(payment, result["transaction_amount"], result.get("currency_id"), provider)
    return jsonify({"received": True}), 200


@payments_bp.post("/<int:payment_id>/verify")
@require_admin
def admin_verify_payment(payment_id: int):
    try:
        data = VerifyManualPaymentPayload(**(request.get_json(silent=True) or {}))
    except ValidationError as exc:
        return jsonify({"error": exc.errors()[0].get("msg", "Datos inválidos")}), 400

    payment = db.session.get(Payment, payment_id)
    if not payment:
        return jsonify({"error": "Pago no encontrado."}), 404

    booking = payment.booking
    if payment.provider not in ("yape", "plin") or payment.status != "awaiting_verification":
        return jsonify({"error": "Solo se pueden verificar pagos manuales pendientes."}), 409
    if not booking or booking.status != "pending_payment":
        return jsonify({"error": "La reserva ya no está pendiente de pago."}), 409
    if data.decision == "approve":
        payment.status = "paid"
        payment.paid_at = datetime.now(timezone.utc)
        payment.verified_by = g.current_user.id
        payment.status_detail = data.note or f"Verificado y aprobado por {g.current_user.full_name}."
        if booking:
            booking.status = "confirmed"
    else:
        payment.status = "rejected"
        payment.verified_by = g.current_user.id
        payment.status_detail = data.note or f"Rechazado por {g.current_user.full_name}."
        if booking and booking.status == "pending_payment":
            booking.status = "cancelled"

    db.session.add(
        AuditLog(
            actor_id=g.current_user.id,
            action=f"PAYMENT_{data.decision.upper()}",
            entity_type="payment",
            entity_id=str(payment.id),
            details=f"Booking {booking.code if booking else ''} | {payment.provider} | {data.note}",
        )
    )
    db.session.commit()
    return jsonify({"payment": payment.to_dict(), "booking": booking.to_dict() if booking else None})


