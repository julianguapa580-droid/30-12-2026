import { LayoutGrid } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { getBusLayout } from "../utils/busLayout";

export default function SeatMap({
  capacity = 60,
  seatNumbers = null,
  vipSeatCount = null,
  occupiedSeats = [],
  blockedSeats = [],
  selectedSeats = [],
  onToggleSeat,
  adminMode = false,
}) {
  const occupied = new Set(occupiedSeats);
  const blocked = new Set(blockedSeats);
  const selected = new Set(selectedSeats);
  const layout = useMemo(() => getBusLayout(capacity, seatNumbers, vipSeatCount), [capacity, seatNumbers, vipSeatCount]);
  const [floor, setFloor] = useState("upper");
  const deck = layout.getDeck(floor);

  const statusFor = (number) => {
    if (occupied.has(number)) return "occupied";
    if (blocked.has(number)) return "blocked";
    if (selected.has(number)) return "selected";
    return "available";
  };

  const labelFor = (number) => {
    const status = statusFor(number);
    const labels = {
      occupied: "Ocupado",
      blocked: "Bloqueado por administración",
      selected: "Seleccionado",
      available: "Disponible",
    };
    return `Asiento ${number}: ${labels[status]}`;
  };

  return (
    <div className="seat-map">
      <div className="seat-map-heading">
        <LayoutGrid size={18} />
        <span>Distribución de asientos</span>
      </div>
      <div className="seat-number-tabs">
        {layout.decks.map(d => (
          <button type="button" key={d.id} className={deck.id === d.id ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
            aria-pressed={deck.id === d.id} onClick={() => setFloor(d.id)}>{d.name} · {d.service}</button>
        ))}
      </div>
      <div className="seat-map-driver">Frente del autobús</div>
      <div className="seat-map-grid" role="group" aria-label={`Mapa de ${capacity} asientos`}>
        {deck.stairsAfterRow < 0 && <div className="seat-number-stairs">Escalera</div>}
        {deck.rows.map(row => (
          <Fragment key={row.row}><div className="seat-map-row"
            style={{ gridTemplateColumns: deck.type === "vip" ? "1fr 1fr .45fr 1fr" : "1fr 1fr .45fr 1fr 1fr" }}>
            {row.seats.map((seat, column) => {
              const number = seat.number;
              const status = statusFor(number);
              const disabled = !adminMode && (occupied.has(number) || blocked.has(number));
              return (
                <button
                  type="button"
                  key={number}
                  style={{ gridColumn: column >= 2 ? column + 2 : column + 1 }}
                  className={`seat-choice seat-choice-${status}`}
                  disabled={disabled}
                  aria-label={labelFor(number)}
                  aria-pressed={selected.has(number)}
                  title={labelFor(number)}
                  onClick={() => onToggleSeat?.(number)}
                >
                  {number}
                </button>
              );
            })}
          </div>{row.row === deck.stairsAfterRow && <div className="seat-number-stairs">Escalera</div>}</Fragment>
        ))}
      </div>
      <div className="seat-map-legend" aria-label="Estados de los asientos">
        <span><i className="seat-dot seat-dot-available" /> Disponible</span>
        <span><i className="seat-dot seat-dot-selected" /> Seleccionado</span>
        <span><i className="seat-dot seat-dot-occupied" /> Ocupado</span>
        <span><i className="seat-dot seat-dot-blocked" /> Bloqueado</span>
      </div>
    </div>
  );
}
