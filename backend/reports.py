import io
from datetime import datetime, timezone

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.pdfgen import canvas

from documents import document_type_short_label


def build_booking_receipt_pdf(booking) -> io.BytesIO:
    """Generates a luxury branded PDF boarding pass / receipt for a booking."""
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4

    # Header dark luxury band
    c.setFillColor(colors.HexColor("#060b1a"))
    c.rect(0, height - 4.2 * cm, width, 4.2 * cm, fill=1, stroke=0)

    c.setFillColor(colors.HexColor("#38bdf8"))
    c.rect(0, height - 4.35 * cm, width, 0.15 * cm, fill=1, stroke=0)

    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 22)
    c.drawString(2 * cm, height - 2.0 * cm, "LLAMBAYEC EXPRESS")
    c.setFont("Helvetica", 10)
    c.setFillColor(colors.HexColor("#93c5fd"))
    c.drawString(2 * cm, height - 2.75 * cm, "TRANSPORTE INTERPROVINCIAL DE LUJO • COMPROBANTE ELECTRÓNICO")

    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 12)
    c.drawRightString(width - 2 * cm, height - 2.0 * cm, f"CÓDIGO: {booking.code}")
    c.setFont("Helvetica", 9.5)
    status_label = {
        "confirmed": "CONFIRMADO / PAGADO",
        "pending_payment": "PENDIENTE DE PAGO",
        "cancelled": "CANCELADO",
        "refunded": "REEMBOLSADO",
    }.get(booking.status, booking.status.upper())
    c.setFillColor(colors.HexColor("#34d399") if booking.status == "confirmed" else colors.HexColor("#fbbf24"))
    c.drawRightString(width - 2 * cm, height - 2.75 * cm, f"ESTADO: {status_label}")

    y = height - 5.8 * cm
    schedule = booking.schedule
    route = schedule.route if schedule else None
    bus = schedule.bus if schedule else None

    # Trip summary box
    c.setFillColor(colors.HexColor("#f1f5f9"))
    c.roundRect(2 * cm, y - 3.6 * cm, width - 4 * cm, 3.8 * cm, 8, fill=1, stroke=0)
    c.setStrokeColor(colors.HexColor("#0284c7"))
    c.setLineWidth(1.2)
    c.roundRect(2 * cm, y - 3.6 * cm, width - 4 * cm, 3.8 * cm, 8, fill=0, stroke=1)

    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont("Helvetica-Bold", 13)
    route_title = f"{route.origin}  →  {route.destination}" if route else "Ruta"
    c.drawString(2.6 * cm, y - 0.65 * cm, route_title)

    c.setFont("Helvetica", 10)
    c.setFillColor(colors.HexColor("#334155"))
    c.drawString(2.6 * cm, y - 1.45 * cm, f"Fecha de viaje: {schedule.departure_date if schedule else '-'}")
    c.drawString(width / 2, y - 1.45 * cm, f"Andén: {schedule.platform if schedule else '-'}")
    c.drawString(2.6 * cm, y - 2.15 * cm, f"Salida: {schedule.departure_time if schedule else '-'}   |   Llegada est.: {schedule.arrival_time if schedule else '-'}")
    c.drawString(2.6 * cm, y - 2.85 * cm, f"Autobús: {bus.name} ({bus.plate}) • {bus.service_class}" if bus else "Autobús: -")

    # Passengers table
    y -= 5.0 * cm
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont("Helvetica-Bold", 12)
    c.drawString(2 * cm, y, "PASAJEROS Y ASIENTOS")

    y -= 0.7 * cm
    c.setFillColor(colors.HexColor("#0b1736"))
    c.rect(2 * cm, y - 0.25 * cm, width - 4 * cm, 0.75 * cm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(2.3 * cm, y, "ASIENTO")
    c.drawString(4.6 * cm, y, "PASAJERO")
    c.drawString(12.2 * cm, y, "DOCUMENTO")
    c.drawRightString(width - 2.3 * cm, y, "PRECIO")

    y -= 0.8 * cm
    c.setFont("Helvetica", 9.5)
    for idx, seat in enumerate(sorted(booking.seats, key=lambda s: s.seat_number)):
        if idx % 2 == 1:
            c.setFillColor(colors.HexColor("#f8fafc"))
            c.rect(2 * cm, y - 0.2 * cm, width - 4 * cm, 0.7 * cm, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#0f172a"))
        c.drawString(2.3 * cm, y, f"#{seat.seat_number:02d}")
        c.drawString(4.6 * cm, y, seat.passenger_name[:42])
        doc_label = document_type_short_label(getattr(seat, "passenger_doc_type", "dni"))
        c.drawString(12.2 * cm, y, f"{doc_label}: {seat.passenger_dni}"[:24])
        c.drawRightString(width - 2.3 * cm, y, f"{booking.currency} {seat.unit_price:.2f}")
        y -= 0.7 * cm

    # Total & Payment info
    y -= 0.6 * cm
    c.setStrokeColor(colors.HexColor("#cbd5e1"))
    c.line(2 * cm, y + 0.35 * cm, width - 2 * cm, y + 0.35 * cm)
    c.setFont("Helvetica-Bold", 13)
    c.setFillColor(colors.HexColor("#0284c7"))
    c.drawRightString(width - 2 * cm, y - 0.2 * cm, f"TOTAL: {booking.currency} {booking.total_amount:.2f}")

    c.setFont("Helvetica", 9.5)
    c.setFillColor(colors.HexColor("#334155"))
    c.drawString(2 * cm, y - 0.1 * cm, f"Contacto: {booking.contact_email} | Tel: {booking.contact_phone}")

    latest_pay = booking.payments[0] if booking.payments else None
    y -= 1.4 * cm
    if latest_pay:
        c.setFillColor(colors.HexColor("#0f172a"))
        c.setFont("Helvetica-Bold", 10.5)
        c.drawString(2 * cm, y, "DETALLE DE TRANSACCIÓN")
        c.setFont("Helvetica", 9)
        c.setFillColor(colors.HexColor("#475569"))
        c.drawString(2 * cm, y - 0.6 * cm, f"Método: {latest_pay.provider.upper()}   |   Estado: {latest_pay.status.upper()}   |   Ref: {latest_pay.external_reference or '-'}")
        if latest_pay.operation_code:
            c.drawString(2 * cm, y - 1.1 * cm, f"Código de operación: {latest_pay.operation_code}")
        c.drawString(2 * cm, y - 1.65 * cm, f"Clave idempotencia: {latest_pay.idempotency_key}")

    # Footer
    c.setFillColor(colors.HexColor("#64748b"))
    c.setFont("Helvetica", 8)
    gen_time = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    c.drawString(2 * cm, 1.8 * cm, "Presenta este comprobante digital o impreso 30 minutos antes de tu embarque.")
    c.drawRightString(width - 2 * cm, 1.8 * cm, f"Emitido: {gen_time}")

    c.showPage()
    c.save()
    buffer.seek(0)
    return buffer


def build_admin_report_pdf(summary: dict, bookings: list) -> io.BytesIO:
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4

    c.setFillColor(colors.HexColor("#060b1a"))
    c.rect(0, height - 3.2 * cm, width, 3.2 * cm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(1.8 * cm, height - 1.6 * cm, "LLAMBAYEC EXPRESS — REPORTE EJECUTIVO")
    c.setFillColor(colors.HexColor("#7dd3fc"))
    c.setFont("Helvetica", 9.5)
    c.drawString(1.8 * cm, height - 2.3 * cm, f"Generado: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}")

    y = height - 4.6 * cm
    kpis = [
        ("Ingresos Confirmados", f"S/ {summary['revenue_total']:.2f}"),
        ("Ingresos Hoy", f"S/ {summary['revenue_daily']:.2f}"),
        ("Ingresos 7 días", f"S/ {summary['revenue_weekly']:.2f}"),
        ("Reservas Totales", str(summary["bookings_total"])),
    ]
    box_w = (width - 3.6 * cm - 0.6 * cm) / 4
    for i, (label, val) in enumerate(kpis):
        x = 1.8 * cm + i * (box_w + 0.2 * cm)
        c.setFillColor(colors.HexColor("#f1f5f9"))
        c.roundRect(x, y - 1.4 * cm, box_w, 1.6 * cm, 6, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#64748b"))
        c.setFont("Helvetica", 8)
        c.drawString(x + 0.3 * cm, y - 0.25 * cm, label)
        c.setFillColor(colors.HexColor("#0f172a"))
        c.setFont("Helvetica-Bold", 12)
        c.drawString(x + 0.3 * cm, y - 0.95 * cm, val)

    y -= 2.6 * cm
    c.setFont("Helvetica-Bold", 11)
    c.setFillColor(colors.HexColor("#0f172a"))
    c.drawString(1.8 * cm, y, "ÚLTIMAS RESERVAS")
    y -= 0.65 * cm

    c.setFillColor(colors.HexColor("#0b1736"))
    c.rect(1.8 * cm, y - 0.2 * cm, width - 3.6 * cm, 0.65 * cm, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 8)
    c.drawString(2.0 * cm, y, "CÓDIGO")
    c.drawString(4.3 * cm, y, "RUTA")
    c.drawString(10.0 * cm, y, "FECHA")
    c.drawString(12.2 * cm, y, "ASIENTOS")
    c.drawString(14.0 * cm, y, "ESTADO")
    c.drawRightString(width - 2.0 * cm, y, "TOTAL")

    y -= 0.65 * cm
    c.setFont("Helvetica", 8)
    for b in bookings[:30]:
        if y < 2.2 * cm:
            c.showPage()
            y = height - 2.2 * cm
            c.setFont("Helvetica", 8)
        route_str = f"{b.schedule.route.origin}-{b.schedule.route.destination}" if b.schedule and b.schedule.route else "-"
        seats_str = ",".join(str(s.seat_number) for s in b.seats)
        c.setFillColor(colors.HexColor("#0f172a"))
        c.drawString(2.0 * cm, y, b.code)
        c.drawString(4.3 * cm, y, route_str[:30])
        c.drawString(10.0 * cm, y, b.schedule.departure_date if b.schedule else "-")
        c.drawString(12.2 * cm, y, seats_str[:10])
        c.drawString(14.0 * cm, y, b.status)
        c.drawRightString(width - 2.0 * cm, y, f"S/ {b.total_amount:.2f}")
        y -= 0.55 * cm

    c.showPage()
    c.save()
    buffer.seek(0)
    return buffer


def build_admin_report_excel(summary: dict, bookings: list, payments: list, buses: list) -> io.BytesIO:
    wb = Workbook()

    header_fill = PatternFill("solid", fgColor="0B1736")
    header_font = Font(color="FFFFFF", bold=True)

    # Sheet 1: Resumen
    ws_sum = wb.active
    ws_sum.title = "Resumen"
    ws_sum.append(["Métrica", "Valor"])
    for cell in ws_sum[1]:
        cell.fill = header_fill
        cell.font = header_font
    rows = [
        ("Ingresos Confirmados (Total)", summary["revenue_total"]),
        ("Ingresos Hoy", summary["revenue_daily"]),
        ("Ingresos Últimos 7 Días", summary["revenue_weekly"]),
        ("Ingresos Últimos 30 Días", summary["revenue_monthly"]),
        ("Reservas Totales", summary["bookings_total"]),
        ("Reservas Confirmadas", summary["bookings_confirmed"]),
        ("Reservas Pendientes", summary["bookings_pending"]),
        ("Usuarios Registrados", summary["users_total"]),
        ("Autobuses Activos", summary["buses_active"]),
    ]
    for k, v in rows:
        ws_sum.append([k, v])
    ws_sum.column_dimensions["A"].width = 34
    ws_sum.column_dimensions["B"].width = 20

    # Sheet 2: Reservas
    ws_book = wb.create_sheet("Reservas")
    headers = ["Código", "Estado", "Ruta", "Fecha Viaje", "Hora", "Andén", "Bus", "Asientos", "Email", "Teléfono", "Total (PEN)", "Creado"]
    ws_book.append(headers)
    for cell in ws_book[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    for b in bookings:
        sched = b.schedule
        route_str = f"{sched.route.origin} → {sched.route.destination}" if sched and sched.route else "-"
        bus_str = f"{sched.bus.name} ({sched.bus.plate})" if sched and sched.bus else "-"
        seats_str = ", ".join(str(s.seat_number) for s in sorted(b.seats, key=lambda x: x.seat_number))
        ws_book.append([
            b.code,
            b.status,
            route_str,
            sched.departure_date if sched else "",
            sched.departure_time if sched else "",
            sched.platform if sched else "",
            bus_str,
            seats_str,
            b.contact_email,
            b.contact_phone,
            round(float(b.total_amount), 2),
            b.created_at.strftime("%Y-%m-%d %H:%M") if b.created_at else "",
        ])
    for col in ws_book.columns:
        ws_book.column_dimensions[col[0].column_letter].width = 18

    # Sheet 3: Pagos
    ws_pay = wb.create_sheet("Transacciones")
    p_headers = ["ID", "Reserva", "Proveedor", "Estado", "Cód. Operación", "Ref. Externa", "Monto", "Moneda", "Detalle", "Fecha"]
    ws_pay.append(p_headers)
    for cell in ws_pay[1]:
        cell.fill = header_fill
        cell.font = header_font
    for p in payments:
        ws_pay.append([
            p.id,
            p.booking.code if p.booking else "",
            p.provider,
            p.status,
            p.operation_code or "",
            p.external_reference or "",
            round(float(p.amount), 2),
            p.currency,
            p.status_detail or "",
            p.created_at.strftime("%Y-%m-%d %H:%M") if p.created_at else "",
        ])
    for col in ws_pay.columns:
        ws_pay.column_dimensions[col[0].column_letter].width = 20

    # Sheet 4: Flota
    ws_bus = wb.create_sheet("Flota")
    b_headers = ["ID", "Nombre", "Placa", "Modelo", "Clase", "Capacidad", "Estado"]
    ws_bus.append(b_headers)
    for cell in ws_bus[1]:
        cell.fill = header_fill
        cell.font = header_font
    for bus in buses:
        ws_bus.append([bus.id, bus.name, bus.plate, bus.brand_model, bus.service_class, bus.capacity, bus.status])
    for col in ws_bus.columns:
        ws_bus.column_dimensions[col[0].column_letter].width = 18

    buffer = io.BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer
