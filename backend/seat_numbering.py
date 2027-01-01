"""Numeración de arriba hacia abajo, conservando las posiciones de las reservas."""
from models import Booking, BookingSeat, Bus, db


def upper_first_numbers(capacity, vip_count):
    upper_count = capacity - vip_count
    # El orden de almacenamiento sigue siendo piso 1 y luego piso 2.
    return list(range(upper_count + 1, capacity + 1)) + list(range(1, upper_count + 1))


def migrate_fleet_numbering(logger, bus_id=None):
    """Aplica una sola vez la distribución 48 + 12 a cada unidad anterior."""
    query = Bus.query.filter(Bus.seat_numbering_version.is_(None))
    if bus_id is not None:
        query = query.filter(Bus.id == bus_id)
    buses = query.with_for_update().all()
    for bus in buses:
        old = bus.seat_number_list()
        vip_count = bus.vip_count()
        target = upper_first_numbers(60, 12)
        mapping = dict(zip(old[:vip_count][:12], target[:12]))
        mapping.update(zip(old[vip_count:][:48], target[12:]))
        schedules = bus.schedules.all()
        schedule_ids = [s.id for s in schedules]
        seats = (BookingSeat.query.join(Booking, Booking.id == BookingSeat.booking_id)
                 .filter(Booking.schedule_id.in_(schedule_ids)).all()) if schedule_ids else []
        referenced = {seat.seat_number for seat in seats}
        for schedule in schedules:
            referenced.update(schedule.blocked_seat_list())
        if referenced - mapping.keys():
            logger.warning("Unidad %s pendiente de numeración: asientos fuera de la distribución 48 + 12: %s",
                           bus.plate, sorted(referenced - mapping.keys()))
            continue
        for seat in seats:
            seat.seat_number = mapping[seat.seat_number]
        for schedule in schedules:
            schedule.blocked_seats = ",".join(str(n) for n in sorted(
                mapping[n] for n in schedule.blocked_seat_list()
            ))
        bus.capacity = 60
        bus.vip_seat_count = 12
        bus.seat_numbers = target
        bus.seat_numbering_version = 1
    db.session.commit()
